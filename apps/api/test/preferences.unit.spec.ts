import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../src/database/database.service';
import type {
  UserPreferencesRecord,
  UsersRepository,
} from '../src/database/repositories/users.repository';
import type { AppLoggerService } from '../src/logger/app-logger.service';
import type { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ProfilesService } from '../src/modules/profiles/profiles.service';

function makePrefsRow(overrides: Partial<UserPreferencesRecord> = {}): UserPreferencesRecord {
  return {
    user_id: '11111111-1111-4111-8111-111111111111',
    distance_unit: 'km',
    elevation_unit: 'm',
    gym_mass_unit: 'kg',
    reduce_motion: false,
    notifications_enabled: true,
    timezone: 'UTC',
    updated_at: new Date('2026-12-30T08:00:00.000Z'),
    ...overrides,
  };
}

describe('ProfilesService preferences unit tests', () => {
  const createDeps = (opts?: {
    userExists?: boolean;
    prefsRow?: UserPreferencesRecord | null;
    createdRow?: UserPreferencesRecord;
  }) => {
    const fakeClient = { query: jest.fn() };
    const database = {
      withTransaction: jest.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(fakeClient)),
    } as unknown as DatabaseService;

    const defaultRow = opts?.createdRow ?? makePrefsRow();
    const usersRepo = {
      findById: jest.fn().mockResolvedValue(opts?.userExists === false ? null : { id: 'u1' }),
      getPreferences: jest.fn().mockResolvedValue(opts?.prefsRow ?? null),
      getOrCreateDefaultPreferences: jest.fn().mockResolvedValue(defaultRow),
      upsertPreferences: jest.fn().mockResolvedValue(defaultRow),
    } as unknown as UsersRepository;

    const authRepo = {} as unknown as AuthRepository;
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLoggerService;

    const service = new ProfilesService(database, usersRepo, authRepo, logger);
    return { service, usersRepo, fakeClient };
  };

  it('returns existing preferences mapped to camelCase DTO', async () => {
    const { service, usersRepo } = createDeps({
      prefsRow: makePrefsRow({
        distance_unit: 'mi',
        elevation_unit: 'ft',
        gym_mass_unit: 'lb',
        reduce_motion: true,
        notifications_enabled: false,
        timezone: 'America/New_York',
      }),
    });

    const res = await service.getMyPreferences('u1');
    expect(res).toEqual({
      distanceUnit: 'mi',
      elevationUnit: 'ft',
      gymMassUnit: 'lb',
      reduceMotion: true,
      notificationsEnabled: false,
      timezone: 'America/New_York',
      updatedAtUtc: '2026-12-30T08:00:00.000Z',
    });
    expect(usersRepo.getOrCreateDefaultPreferences).not.toHaveBeenCalled();
  });

  it('initializes default preferences when missing on GET', async () => {
    const { service, usersRepo } = createDeps({ prefsRow: null });
    const res = await service.getMyPreferences('u1');
    expect(usersRepo.getOrCreateDefaultPreferences).toHaveBeenCalledWith('u1');
    expect(res.distanceUnit).toBe('km');
    expect(res.gymMassUnit).toBe('kg');
    expect(res.notificationsEnabled).toBe(true);
  });

  it('throws NotFoundException when user does not exist', async () => {
    const { service } = createDeps({ userExists: false });
    await expect(service.getMyPreferences('missing')).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.updateMyPreferences('missing', { distanceUnit: 'mi' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty patch and blank timezone', async () => {
    const { service } = createDeps();
    await expect(service.updateMyPreferences('u1', {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateMyPreferences('u1', { timezone: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('forwards partial update cleanly including reduceMotion, notificationsEnabled, and gymMassUnit', async () => {
    const updatedRow = makePrefsRow({
      gym_mass_unit: 'lb',
      reduce_motion: true,
      notifications_enabled: false,
    });
    const { service, usersRepo, fakeClient } = createDeps({ createdRow: updatedRow });

    const res = await service.updateMyPreferences('u1', {
      gymMassUnit: 'lb',
      reduceMotion: true,
      notificationsEnabled: false,
    });

    expect(usersRepo.upsertPreferences).toHaveBeenCalledWith(
      {
        userId: 'u1',
        distanceUnit: undefined,
        elevationUnit: undefined,
        gymMassUnit: 'lb',
        reduceMotion: true,
        notificationsEnabled: false,
        timezone: undefined,
      },
      fakeClient,
    );
    expect(res.gymMassUnit).toBe('lb');
    expect(res.reduceMotion).toBe(true);
    expect(res.notificationsEnabled).toBe(false);
  });
});
