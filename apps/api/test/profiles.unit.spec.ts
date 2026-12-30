import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ProfileLifetimeStats } from '@lft-strava/shared';
import { DatabaseError } from '../src/database/database.errors';
import type { DatabaseService } from '../src/database/database.service';
import type {
  UserProfileMeRow,
  UsersRepository,
} from '../src/database/repositories/users.repository';
import type { AppLoggerService } from '../src/logger/app-logger.service';
import type { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ProfilesService } from '../src/modules/profiles/profiles.service';

const EMPTY_STATS: ProfileLifetimeStats = {
  totalActivities: 0,
  totalActiveSeconds: 0,
  totalDistanceMeters: 0,
  runningDistanceMeters: 0,
  walkingDistanceMeters: 0,
  cyclingDistanceMeters: 0,
  hikingDistanceMeters: 0,
  gymSessions: 0,
  swimmingDistanceMeters: 0,
};

function makeRow(overrides: Partial<UserProfileMeRow> = {}): UserProfileMeRow {
  return {
    user_id: '11111111-1111-4111-8111-111111111111',
    email: 'runner@lft.test',
    email_verified_at: new Date('2026-12-01T00:00:00.000Z'),
    status: 'active',
    display_name: 'Maya Runner',
    username: 'maya_runner',
    experience_level: 'mid',
    preferred_sports: ['running', 'gym'],
    bio: 'Chasing consistency.',
    avatar_url: null,
    public_profile: false,
    profile_updated_at: new Date('2026-12-20T10:00:00.000Z'),
    ...overrides,
  };
}

describe('ProfilesService unit tests', () => {
  const createDeps = (row: UserProfileMeRow | null = makeRow(), stats = EMPTY_STATS) => {
    const fakeClient = { query: jest.fn() };
    const database = {
      withTransaction: jest.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(fakeClient)),
    } as unknown as DatabaseService;

    const usersRepo = {
      getProfileMeRow: jest.fn().mockResolvedValue(row),
      getLifetimeActivityStats: jest.fn().mockResolvedValue(stats),
      upsertProfile: jest.fn().mockResolvedValue({}),
      getOrCreateDefaultPrivacy: jest.fn().mockResolvedValue({}),
    } as unknown as UsersRepository;

    const authRepo = {
      isUsernameTaken: jest.fn().mockResolvedValue(false),
    } as unknown as AuthRepository;

    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLoggerService;

    const service = new ProfilesService(database, usersRepo, authRepo, logger);
    return { service, database, usersRepo, authRepo, logger, fakeClient };
  };

  it('returns authenticated user profile with lifetime stats and zero sensitive internal fields', async () => {
    const stats: ProfileLifetimeStats = {
      totalActivities: 4,
      totalActiveSeconds: 5400,
      totalDistanceMeters: 15200,
      runningDistanceMeters: 10000,
      walkingDistanceMeters: 2000,
      cyclingDistanceMeters: 0,
      hikingDistanceMeters: 3000,
      gymSessions: 1,
      swimmingDistanceMeters: 200,
    };
    const { service } = createDeps(makeRow(), stats);

    const res = await service.getMyProfile('11111111-1111-4111-8111-111111111111');
    expect(res).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'runner@lft.test',
      emailVerified: true,
      displayName: 'Maya Runner',
      username: 'maya_runner',
      bio: 'Chasing consistency.',
      avatarUrl: null,
      experienceLevel: 'mid',
      preferredSports: ['running', 'gym'],
      publicProfile: false,
      lifetimeStats: stats,
      updatedAtUtc: '2026-12-20T10:00:00.000Z',
    });
    expect('password_hash' in res).toBe(false);
    expect('firebase_uid' in res).toBe(false);
  });

  it('safely initializes missing profile and privacy rows on GET /profiles/me', async () => {
    const { service, usersRepo } = createDeps();
    (usersRepo.getProfileMeRow as jest.Mock)
      .mockResolvedValueOnce(makeRow({ display_name: null, username: null, bio: null }))
      .mockResolvedValueOnce(makeRow({ display_name: 'runner', username: 'athlete_111111111111', bio: null }));

    const res = await service.getMyProfile('11111111-1111-4111-8111-111111111111');
    expect(usersRepo.upsertProfile).toHaveBeenCalledTimes(1);
    expect(usersRepo.getOrCreateDefaultPrivacy).toHaveBeenCalledTimes(1);
    expect(res.username).toBe('athlete_111111111111');
  });

  it('throws NotFoundException when user account does not exist', async () => {
    const { service } = createDeps(null);
    await expect(service.getMyProfile('missing-user')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty patch, blank display name, and invalid username format', async () => {
    const { service } = createDeps();
    await expect(service.updateMyProfile('u1', {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateMyProfile('u1', { displayName: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.updateMyProfile('u1', { username: 'a!' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('preserves existing username without conflict and clears bio when explicit null passed', async () => {
    const { service, usersRepo, authRepo, fakeClient } = createDeps();
    (usersRepo.getProfileMeRow as jest.Mock)
      .mockResolvedValueOnce(makeRow())
      .mockResolvedValueOnce(makeRow({ bio: null, display_name: 'Maya Updated' }));

    const res = await service.updateMyProfile('11111111-1111-4111-8111-111111111111', {
      displayName: '  Maya Updated  ',
      username: 'MAYA_RUNNER',
      bio: null,
    });

    expect(authRepo.isUsernameTaken).not.toHaveBeenCalled();
    expect(usersRepo.upsertProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: 'Maya Updated',
        username: 'maya_runner',
        bio: null,
      }),
      fakeClient,
    );
    expect(res.bio).toBeNull();
    expect(res.displayName).toBe('Maya Updated');
  });

  it('checks excludeUserId and rejects duplicate username with 409 ConflictException', async () => {
    const { service, authRepo, fakeClient } = createDeps();
    (authRepo.isUsernameTaken as jest.Mock).mockResolvedValueOnce(true);

    await expect(
      service.updateMyProfile('11111111-1111-4111-8111-111111111111', {
        username: 'taken_user',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(authRepo.isUsernameTaken).toHaveBeenCalledWith(
      'taken_user',
      fakeClient,
      '11111111-1111-4111-8111-111111111111',
    );
  });

  it('maps concurrent UNIQUE_VIOLATION on username index to 409 ConflictException', async () => {
    const { service, usersRepo } = createDeps();
    (usersRepo.upsertProfile as jest.Mock).mockRejectedValueOnce(
      new DatabaseError(
        'UNIQUE_VIOLATION',
        'duplicate key',
        '23505',
        'ux_user_profiles_username_lower',
      ),
    );

    await expect(
      service.updateMyProfile('11111111-1111-4111-8111-111111111111', {
        username: 'race_user',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reports username availability truthfully across invalid, taken, and free names', async () => {
    const { service, authRepo } = createDeps();

    expect(await service.checkUsernameAvailability('u1', 'x!')).toEqual({
      username: 'x!',
      available: false,
      reason: 'invalid_format',
    });

    (authRepo.isUsernameTaken as jest.Mock).mockResolvedValueOnce(true);
    expect(await service.checkUsernameAvailability('u1', 'TakenName')).toEqual({
      username: 'takenname',
      available: false,
      reason: 'taken',
    });
    expect(authRepo.isUsernameTaken).toHaveBeenCalledWith('takenname', undefined, 'u1');

    (authRepo.isUsernameTaken as jest.Mock).mockResolvedValueOnce(false);
    expect(await service.checkUsernameAvailability('u1', 'Free_Name')).toEqual({
      username: 'free_name',
      available: true,
    });
  });
});
