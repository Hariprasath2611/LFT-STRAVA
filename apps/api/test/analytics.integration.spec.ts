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
import { ActivitySyncRepository } from '../src/modules/activities/repositories/activity-sync.repository';
import { SyncIdempotencyRepository } from '../src/modules/activities/repositories/sync-idempotency.repository';
import { ActivitySyncService } from '../src/modules/activities/services/activity-sync.service';
import { AnalyticsService } from '../src/modules/analytics/analytics.service';
import { RouteMaskingService } from '../src/modules/privacy/route-masking.service';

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

describe('Live PostgreSQL Analytics rollups & History search integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let activitiesRepo: ActivitiesRepository;
  let analyticsService: AnalyticsService;
  let syncService: ActivitySyncService;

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
      JWT_ACCESS_SECRET: 'analytics-integration-test-secret-minimum-32-chars',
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
    activitiesRepo = new ActivitiesRepository(db);
    analyticsService = new AnalyticsService(db, usersRepo, activitiesRepo);
    syncService = new ActivitySyncService(
      db,
      new ActivitySyncRepository(db),
      new AppLoggerService(),
      activitiesRepo,
      new SyncIdempotencyRepository(db),
      usersRepo,
      new RouteMaskingService(db, new AppLoggerService()),
    );
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  it('aggregates weekly distance (excluding gym) and moving_seconds accurately with boundary, deletion, and user isolation', async () => {
    const userA = await usersRepo.createUser({ email: `anly-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `anly-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const weekStartUtc = '2026-12-28T00:00:00.000Z';
    const weekEndUtc = '2027-01-04T00:00:00.000Z';

    // Empty week first
    const empty = await analyticsService.getHomeSummary(userA.id, { weekStartUtc, weekEndUtc });
    expect(empty.weeklyDistanceMeters).toBe(0);
    expect(empty.weeklyActiveSeconds).toBe(0);
    expect(empty.weeklyWorkoutCount).toBe(0);
    expect(empty.latestWorkout).toBeNull();

    const add = (
      userId: string,
      sportType: 'running' | 'walking' | 'cycling' | 'hiking' | 'gym' | 'swimming',
      title: string,
      startedAtUtc: string,
      movingSeconds: number,
      elapsedSeconds: number,
      distanceMeters: number,
    ) =>
      activitiesRepo.createActivity({
        userId,
        clientActivityId: randomUUID(),
        sportType,
        engineType: sportType === 'gym' || sportType === 'swimming' ? 'indoor_manual' : 'outdoor_gps',
        title,
        startedAtUtc,
        endedAtUtc: new Date(Date.parse(startedAtUtc) + elapsedSeconds * 1000).toISOString(),
        movingSeconds,
        elapsedSeconds,
        distanceMeters,
      });

    // Previous week boundary (Sunday 23:59:59Z) -> excluded from week total
    await add(userA.id, 'running', 'Prev Sunday', '2026-12-27T23:59:59.000Z', 1000, 1200, 4000);
    // Exactly at Monday 00:00:00Z -> included
    await add(userA.id, 'running', 'Monday Run', '2026-12-28T00:00:00.000Z', 1500, 1800, 5000);
    await add(userA.id, 'walking', 'Lunch Walk', '2026-12-29T12:00:00.000Z', 900, 1100, 1500);
    await add(userA.id, 'cycling', 'City Ride', '2026-12-30T07:00:00.000Z', 2000, 2500, 12000);
    await add(userA.id, 'hiking', 'Ridge Hike', '2026-12-31T08:00:00.000Z', 3600, 4200, 6000);
    // Gym: elapsed 3600, moving 2400 -> activeSeconds MUST use 2400; distance MUST be 0
    await add(userA.id, 'gym', 'Leg Day', '2027-01-01T09:00:00.000Z', 2400, 3600, 999);
    const latestValid = await add(
      userA.id,
      'swimming',
      'Pool 1km',
      '2027-01-02T09:00:00.000Z',
      1200,
      1500,
      1000,
    );

    // Next week start boundary -> excluded from current week total, but active as latest workout
    const nextWeekRun = await add(
      userA.id,
      'running',
      'Next Monday',
      '2027-01-04T00:00:00.000Z',
      500,
      600,
      2000,
    );

    // Deleted newer activity -> excluded from totals AND latestWorkout
    const deleted = await add(
      userA.id,
      'running',
      'Deleted Run',
      '2027-01-05T10:00:00.000Z',
      9999,
      9999,
      99999,
    );
    await db.query('UPDATE activities SET deleted_at_utc = NOW() WHERE id = $1', [deleted.id]);

    // Soft-flagged activity -> excluded
    const flagged = await add(
      userA.id,
      'cycling',
      'Flagged Ride',
      '2027-01-05T09:00:00.000Z',
      8888,
      8888,
      88888,
    );
    await db.query(`UPDATE activities SET processing_status = 'soft_flagged' WHERE id = $1`, [
      flagged.id,
    ]);

    // User B activity -> isolated
    await add(userB.id, 'running', 'User B Run', '2026-12-30T06:00:00.000Z', 1800, 1800, 10000);

    const summaryA = await analyticsService.getHomeSummary(userA.id, { weekStartUtc, weekEndUtc });
    expect(summaryA.weeklyWorkoutCount).toBe(6);
    expect(summaryA.weeklyDistanceMeters).toBe(5000 + 1500 + 12000 + 6000 + 1000);
    // Uses moving_seconds strictly, NOT elapsed_seconds!
    expect(summaryA.weeklyActiveSeconds).toBe(1500 + 900 + 2000 + 3600 + 2400 + 1200);
    expect(summaryA.latestWorkout?.id).toBe(nextWeekRun.id);
    expect(summaryA.latestWorkout?.id).not.toBe(deleted.id);
    expect(latestValid.id).not.toBe(deleted.id);
  });

  it('supports Activity History search, wildcard escaping, date filtering, sorting, pagination, and user isolation', async () => {
    const userA = await usersRepo.createUser({ email: `hist-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `hist-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const mk = (
      userId: string,
      sportType: 'running' | 'gym',
      title: string,
      startedAtUtc: string,
      notes?: string,
    ) =>
      activitiesRepo.createActivity({
        userId,
        clientActivityId: randomUUID(),
        sportType,
        engineType: sportType === 'gym' ? 'indoor_manual' : 'outdoor_gps',
        title,
        startedAtUtc,
        endedAtUtc: new Date(Date.parse(startedAtUtc) + 1800_000).toISOString(),
        movingSeconds: 1800,
        elapsedSeconds: 1800,
        distanceMeters: sportType === 'gym' ? 0 : 5000,
      }).then(async (row) => {
        if (notes) {
          await db.query('UPDATE activities SET notes = $2 WHERE id = $1', [row.id, notes]);
        }
        return row;
      });

    await mk(userA.id, 'running', 'Tempo 100% effort', '2026-12-01T06:00:00.000Z', 'Fast track day');
    await mk(userA.id, 'running', 'Easy morning jog', '2026-12-05T06:00:00.000Z', 'Park loop');
    await mk(userA.id, 'gym', 'Heavy squats', '2026-12-10T06:00:00.000Z', 'PR tempo reps');
    await mk(userB.id, 'running', 'Tempo secret B', '2026-12-02T06:00:00.000Z');

    // Escaped literal % search matches ONLY "Tempo 100% effort"
    const pct = await syncService.listActivities(userA.id, { search: '100%' });
    expect(pct.items.map((i) => i.title)).toEqual(['Tempo 100% effort']);

    // Search matches both title & notes case-insensitively, excludes User B
    const tempo = await syncService.listActivities(userA.id, { search: 'TEMPO' });
    expect(tempo.items.map((i) => i.title)).toEqual(['Heavy squats', 'Tempo 100% effort']);

    // Sport + date filter
    const decRuns = await syncService.listActivities(userA.id, {
      sportType: 'running',
      fromDateUtc: '2026-12-03T00:00:00.000Z',
      toDateUtc: '2026-12-08T00:00:00.000Z',
    });
    expect(decRuns.items.map((i) => i.title)).toEqual(['Easy morning jog']);

    // Ascending pagination with cursor
    const page1 = await syncService.listActivities(userA.id, { limit: 2, sortOrder: 'asc' });
    expect(page1.items.map((i) => i.title)).toEqual(['Tempo 100% effort', 'Easy morning jog']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await syncService.listActivities(userA.id, {
      limit: 2,
      sortOrder: 'asc',
      cursor: page1.nextCursor!,
    });
    expect(page2.items.map((i) => i.title)).toEqual(['Heavy squats']);
    expect(page2.hasMore).toBe(false);
  });
});
