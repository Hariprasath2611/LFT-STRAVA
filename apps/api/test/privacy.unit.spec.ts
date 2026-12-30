import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../src/database/database.service';
import type {
  PrivacySettingsRecord,
  UsersRepository,
} from '../src/database/repositories/users.repository';
import type { AppLoggerService } from '../src/logger/app-logger.service';
import {
  evaluateActivityRouteAccess,
  type RouteAccessContext,
} from '../src/modules/privacy/privacy-access.policy';
import { PrivacyService } from '../src/modules/privacy/privacy.service';
import type { RouteMaskingService } from '../src/modules/privacy/route-masking.service';

function makePrivacyRow(overrides: Partial<PrivacySettingsRecord> = {}): PrivacySettingsRecord {
  return {
    user_id: '11111111-1111-4111-8111-111111111111',
    default_visibility: 'followers_only',
    hide_route_start_end: true,
    mask_radius_m: 500,
    show_on_leaderboards: true,
    public_profile: false,
    updated_at: new Date('2026-12-30T10:00:00.000Z'),
    ...overrides,
  };
}

function makeAccessCtx(overrides: Partial<RouteAccessContext> = {}): RouteAccessContext {
  return {
    viewerId: 'viewer-id',
    ownerId: 'owner-id',
    activityVisibility: 'everyone',
    ownerHideRouteStartEnd: true,
    ownerMaskRadiusM: 500,
    isAcceptedFollower: false,
    isBlocked: false,
    ...overrides,
  };
}

describe('PrivacyService & PrivacyAccessPolicy unit tests', () => {
  const createDeps = (opts?: {
    userExists?: boolean;
    existingRow?: PrivacySettingsRecord | null;
    createdRow?: PrivacySettingsRecord;
    upsertResult?: PrivacySettingsRecord;
  }) => {
    const fakeClient = { query: jest.fn() };
    const database = {
      withTransaction: jest.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(fakeClient)),
    } as unknown as DatabaseService;

    const defaultRow = opts?.createdRow ?? makePrivacyRow();
    const usersRepo = {
      findById: jest.fn().mockResolvedValue(opts?.userExists === false ? null : { id: 'u1' }),
      getPrivacySettings: jest.fn().mockResolvedValue(opts?.existingRow ?? null),
      getOrCreateDefaultPrivacy: jest.fn().mockResolvedValue(defaultRow),
      upsertPrivacySettings: jest.fn().mockResolvedValue(opts?.upsertResult ?? defaultRow),
    } as unknown as UsersRepository;

    const routeMaskingService = {
      recomputeMaskedRoutesForUser: jest
        .fn()
        .mockResolvedValue({ updatedCount: 2, suppressedCount: 0 }),
    } as unknown as RouteMaskingService;

    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLoggerService;

    const service = new PrivacyService(database, usersRepo, routeMaskingService, logger);
    return { service, usersRepo, routeMaskingService, fakeClient };
  };

  it('returns existing privacy settings mapped to camelCase DTO', async () => {
    const { service, usersRepo } = createDeps({
      existingRow: makePrivacyRow({
        default_visibility: 'everyone',
        hide_route_start_end: false,
        mask_radius_m: 1000,
        show_on_leaderboards: false,
        public_profile: true,
      }),
    });

    const res = await service.getMyPrivacySettings('u1');
    expect(res).toEqual({
      defaultVisibility: 'everyone',
      hideRouteStartEnd: false,
      maskRadiusM: 1000,
      showOnLeaderboards: false,
      publicProfile: true,
      updatedAtUtc: '2026-12-30T10:00:00.000Z',
    });
    expect(usersRepo.getOrCreateDefaultPrivacy).not.toHaveBeenCalled();
  });

  it('initializes default privacy settings when missing on GET', async () => {
    const { service, usersRepo } = createDeps({ existingRow: null });
    const res = await service.getMyPrivacySettings('u1');
    expect(usersRepo.getOrCreateDefaultPrivacy).toHaveBeenCalledWith('u1');
    expect(res).toMatchObject({
      defaultVisibility: 'followers_only',
      hideRouteStartEnd: true,
      maskRadiusM: 500,
      showOnLeaderboards: true,
      publicProfile: false,
    });
  });

  it('throws NotFoundException when user does not exist', async () => {
    const { service } = createDeps({ userExists: false });
    await expect(service.getMyPrivacySettings('missing')).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.updateMyPrivacySettings('missing', { publicProfile: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty PATCH payload', async () => {
    const { service } = createDeps();
    await expect(service.updateMyPrivacySettings('u1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('recomputes masked routes retroactively when hideRouteStartEnd or maskRadiusM changes', async () => {
    const prev = makePrivacyRow({ hide_route_start_end: true, mask_radius_m: 500 });
    const next = makePrivacyRow({ hide_route_start_end: true, mask_radius_m: 1000 });
    const { service, routeMaskingService, fakeClient } = createDeps({
      existingRow: prev,
      upsertResult: next,
    });

    const res = await service.updateMyPrivacySettings('u1', { maskRadiusM: 1000 });
    expect(res.maskRadiusM).toBe(1000);
    expect(routeMaskingService.recomputeMaskedRoutesForUser).toHaveBeenCalledWith(
      'u1',
      { hideRouteStartEnd: true, maskRadiusM: 1000 },
      fakeClient,
    );
  });

  it('skips route masking recompute when only leaderboard/profile flags change', async () => {
    const prev = makePrivacyRow({ show_on_leaderboards: true, public_profile: false });
    const next = makePrivacyRow({ show_on_leaderboards: false, public_profile: true });
    const { service, routeMaskingService } = createDeps({
      existingRow: prev,
      upsertResult: next,
    });

    await service.updateMyPrivacySettings('u1', {
      showOnLeaderboards: false,
      publicProfile: true,
    });
    expect(routeMaskingService.recomputeMaskedRoutesForUser).not.toHaveBeenCalled();
  });

  it('propagates database errors without swallowing them', async () => {
    const { service, usersRepo } = createDeps();
    (usersRepo.upsertPrivacySettings as jest.Mock).mockRejectedValueOnce(
      new Error('DB connection lost'),
    );

    await expect(
      service.updateMyPrivacySettings('u1', { publicProfile: true }),
    ).rejects.toThrow('DB connection lost');
  });

  describe('evaluateActivityRouteAccess', () => {
    it('always grants owner full unmasked access even when blocked or only_me', () => {
      expect(
        evaluateActivityRouteAccess(
          makeAccessCtx({
            viewerId: 'owner-id',
            ownerId: 'owner-id',
            activityVisibility: 'only_me',
            ownerHideRouteStartEnd: true,
            isBlocked: true,
          }),
        ),
      ).toEqual({
        allowed: true,
        isOwner: true,
        shouldMask: false,
        maskRadiusM: null,
      });
    });

    it('denies blocked users, only_me activities, and non-followers on followers_only', () => {
      expect(evaluateActivityRouteAccess(makeAccessCtx({ isBlocked: true }))).toEqual({
        allowed: false,
        reason: 'not_found',
      });
      expect(
        evaluateActivityRouteAccess(
          makeAccessCtx({ activityVisibility: 'only_me', isAcceptedFollower: true }),
        ),
      ).toEqual({ allowed: false, reason: 'not_found' });
      expect(
        evaluateActivityRouteAccess(
          makeAccessCtx({ activityVisibility: 'followers_only', isAcceptedFollower: false }),
        ),
      ).toEqual({ allowed: false, reason: 'not_found' });
    });

    it('masks routes for accepted followers and public viewers when hideRouteStartEnd is true', () => {
      expect(
        evaluateActivityRouteAccess(
          makeAccessCtx({
            activityVisibility: 'followers_only',
            isAcceptedFollower: true,
            ownerHideRouteStartEnd: true,
            ownerMaskRadiusM: 1000,
          }),
        ),
      ).toEqual({
        allowed: true,
        isOwner: false,
        shouldMask: true,
        maskRadiusM: 1000,
      });
      expect(
        evaluateActivityRouteAccess(
          makeAccessCtx({
            activityVisibility: 'everyone',
            ownerHideRouteStartEnd: false,
          }),
        ),
      ).toEqual({
        allowed: true,
        isOwner: false,
        shouldMask: false,
        maskRadiusM: null,
      });
    });
  });
});
