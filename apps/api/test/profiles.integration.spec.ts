import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { ActivitiesRepository } from '../src/database/repositories/activities.repository';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ProfilesService } from '../src/modules/profiles/profiles.service';

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(__dirname, '../.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('DATABASE_URL=')) {
        return trimmed.slice('DATABASE_URL='.length).trim();
      }
    }
  }
  throw new Error('DATABASE_URL must be configured for live PostgreSQL integration tests.');
}

describe('Live PostgreSQL Profiles integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let authRepo: AuthRepository;
  let activitiesRepo: ActivitiesRepository;
  let profilesService: ProfilesService;

  beforeAll(async () => {
    const config = new ConfigService<ApiEnvConfig, true>({
      NODE_ENV: 'test',
      API_PORT: 3000,
      LOG_LEVEL: 'error',
      CORS_ORIGINS: 'http://localhost:3000',
      RATE_LIMIT_TTL_MS: 60000,
      RATE_LIMIT_LIMIT: 100,
      DATABASE_URL: loadDatabaseUrl(),
      DATABASE_POOL_MIN: 1,
      DATABASE_POOL_MAX: 6,
      DATABASE_IDLE_TIMEOUT_MS: 10000,
      DATABASE_CONNECT_TIMEOUT_MS: 5000,
      DATABASE_STATEMENT_TIMEOUT_MS: 10000,
      DATABASE_SSL: false,
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: 6379,
      FIREBASE_PROJECT_ID: 'demo-lft-strava',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
      FIREBASE_CHECK_REVOKED: true,
      FIREBASE_AUTH_EMULATOR_HOST: '',
      JWT_ACCESS_SECRET: 'profiles-integration-test-secret-minimum-32-chars',
      JWT_ISSUER: 'lft-strava-api',
      JWT_AUDIENCE: 'lft-strava-mobile',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      EMAIL_VERIFY_TTL_HOURS: 24,
      PASSWORD_RESET_TTL_MINUTES: 30,
      EMAIL_PROVIDER: 'noop',
      GOOGLE_OAUTH_CLIENT_IDS: '',
      GOOGLE_OAUTH_CLIENT_SECRET: '',
      APPLE_OAUTH_CLIENT_IDS: '',
      APPLE_OAUTH_TEAM_ID: '',
      APPLE_OAUTH_KEY_ID: '',
      APPLE_OAUTH_PRIVATE_KEY: '',
    });

    db = new DatabaseService(config, new AppLoggerService());
    await runMigrationsUp(db.getPool(), migrationsDir);

    usersRepo = new UsersRepository(db);
    authRepo = new AuthRepository(db);
    activitiesRepo = new ActivitiesRepository(db);
    profilesService = new ProfilesService(db, usersRepo, authRepo, new AppLoggerService());
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  it('retrieves, backfills, updates profiles, and enforces case-insensitive username uniqueness incl. concurrent updates', async () => {
    const userA = await usersRepo.createUser({ email: `prof-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `prof-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    // Backfills missing profile safely
    const fetchedA = await profilesService.getMyProfile(userA.id);
    expect(fetchedA.lifetimeStats.totalActivities).toBe(0);
    expect(fetchedA.publicProfile).toBe(false);

    const uniqueHandle = `runner_${randomUUID().slice(0, 8)}`;
    const updatedA = await profilesService.updateMyProfile(userA.id, {
      displayName: 'Alex Trail',
      username: uniqueHandle.toUpperCase(),
      bio: 'Mountain runner',
      experienceLevel: 'pro',
      preferredSports: ['running', 'hiking'],
    });
    expect(updatedA.username).toBe(uniqueHandle);
    expect(updatedA.displayName).toBe('Alex Trail');
    expect(updatedA.bio).toBe('Mountain runner');
    expect(updatedA.experienceLevel).toBe('pro');
    expect(updatedA.preferredSports).toEqual(['running', 'hiking']);

    // Saving own unchanged username succeeds (case-insensitive)
    const selfSave = await profilesService.updateMyProfile(userA.id, {
      username: uniqueHandle.toUpperCase(),
      bio: null,
    });
    expect(selfSave.username).toBe(uniqueHandle);
    expect(selfSave.bio).toBeNull();

    // User B cannot take User A's username
    expect(await profilesService.checkUsernameAvailability(userB.id, uniqueHandle.toUpperCase())).toEqual({
      username: uniqueHandle,
      available: false,
      reason: 'taken',
    });
    await expect(
      profilesService.updateMyProfile(userB.id, { username: uniqueHandle }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Concurrent race for the same username: strictly one succeeds, one gets 409
    const raceHandle = `race_${randomUUID().slice(0, 8)}`;
    const results = await Promise.allSettled([
      profilesService.updateMyProfile(userA.id, { username: raceHandle }),
      profilesService.updateMyProfile(userB.id, { username: raceHandle.toUpperCase() }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
  });

  it('aggregates lifetime activity stats across all 6 sports, excludes deleted/soft-flagged rows, and enforces user isolation', async () => {
    const userA = await usersRepo.createUser({ email: `stats-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `stats-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const createAct = async (
      userId: string,
      sportType: 'running' | 'walking' | 'cycling' | 'hiking' | 'gym' | 'swimming',
      distanceMeters: number,
      movingSeconds: number,
      title: string,
    ) =>
      activitiesRepo.createActivity({
        userId,
        clientActivityId: randomUUID(),
        sportType,
        engineType: sportType === 'gym' || sportType === 'swimming' ? 'indoor_manual' : 'outdoor_gps',
        title,
        startedAtUtc: '2026-12-01T06:00:00.000Z',
        endedAtUtc: '2026-12-01T07:00:00.000Z',
        elapsedSeconds: movingSeconds,
        movingSeconds,
        distanceMeters,
      });

    await createAct(userA.id, 'running', 5000, 1500, 'Run 5k');
    await createAct(userA.id, 'walking', 2000, 1200, 'Walk 2k');
    await createAct(userA.id, 'cycling', 10000, 1800, 'Ride 10k');
    await createAct(userA.id, 'hiking', 4000, 3600, 'Hike 4k');
    await createAct(userA.id, 'gym', 0, 2700, 'Gym 45m');
    await createAct(userA.id, 'swimming', 750, 900, 'Swim 750m');

    // Deleted row -> excluded
    const deleted = await createAct(userA.id, 'running', 99999, 9999, 'Deleted run');
    await db.query(`UPDATE activities SET deleted_at_utc = NOW() WHERE id = $1`, [deleted.id]);

    // Soft-flagged row -> excluded
    const flagged = await createAct(userA.id, 'cycling', 88888, 8888, 'Flagged ride');
    await db.query(`UPDATE activities SET processing_status = 'soft_flagged' WHERE id = $1`, [
      flagged.id,
    ]);

    // Other user's row -> isolated
    await createAct(userB.id, 'running', 50000, 10000, 'Other user run');

    const profileA = await profilesService.getMyProfile(userA.id);
    expect(profileA.lifetimeStats).toEqual({
      totalActivities: 6,
      totalActiveSeconds: 1500 + 1200 + 1800 + 3600 + 2700 + 900,
      totalDistanceMeters: 5000 + 2000 + 10000 + 4000 + 750,
      runningDistanceMeters: 5000,
      walkingDistanceMeters: 2000,
      cyclingDistanceMeters: 10000,
      hikingDistanceMeters: 4000,
      gymSessions: 1,
      swimmingDistanceMeters: 750,
    });

    const profileB = await profilesService.getMyProfile(userB.id);
    expect(profileB.lifetimeStats.totalActivities).toBe(1);
    expect(profileB.lifetimeStats.runningDistanceMeters).toBe(50000);
  });
});
