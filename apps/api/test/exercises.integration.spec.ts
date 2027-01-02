import { ConflictException, NotFoundException } from '@nestjs/common';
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
import { RouteMaskingService } from '../src/modules/privacy/route-masking.service';
import { ExercisesRepository } from '../src/modules/workouts/exercises.repository';
import { ExercisesService } from '../src/modules/workouts/exercises.service';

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

describe('Exercises catalog & manual swim persistence (PostgreSQL integration)', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let exercisesService: ExercisesService;
  let syncService: ActivitySyncService;
  let userAId: string;
  let userBId: string;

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
      JWT_ACCESS_SECRET: 'exercises-integration-test-secret-minimum-32-chars',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      PASSWORD_PEPPER: 'test-pepper-at-least-16-chars',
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

    const logger = new AppLoggerService();
    db = new DatabaseService(config, logger);
    await runMigrationsUp(db.getPool(), migrationsDir);

    const exercisesRepo = new ExercisesRepository(db);
    exercisesService = new ExercisesService(exercisesRepo);
    syncService = new ActivitySyncService(
      db,
      new ActivitySyncRepository(db),
      logger,
      new ActivitiesRepository(db),
      new SyncIdempotencyRepository(db),
      new UsersRepository(db),
      new RouteMaskingService(db, logger),
    );

    const suffix = randomUUID().slice(0, 8);
    const uA = await db.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified_at)
       VALUES ($1, 'hash', NOW()) RETURNING id`,
      [`ex-a-${suffix}@example.test`],
    );
    const uB = await db.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified_at)
       VALUES ($1, 'hash', NOW()) RETURNING id`,
      [`ex-b-${suffix}@example.test`],
    );
    userAId = uA.rows[0]!.id;
    userBId = uB.rows[0]!.id;
    createdUserIds.push(userAId, userBId);
  });

  afterAll(async () => {
    if (db) {
      if (createdUserIds.length > 0) {
        await db.query(`DELETE FROM users WHERE id = ANY($1::UUID[])`, [createdUserIds]);
      }
      await db.close();
    }
  });

  it('persists custom exercises idempotently, isolates owners, escapes ILIKE, and prevents deleting in-use items', async () => {
    const customId = randomUUID();
    const created = await exercisesService.createCustomExercise(userAId, {
      id: customId,
      name: 'Tempo 50% Squat',
      category: 'Legs',
      equipmentType: 'barbell',
    });
    expect(created.created).toBe(true);

    // Retry with same UUID v4 is idempotent
    const retry = await exercisesService.createCustomExercise(userAId, {
      id: customId,
      name: 'Tempo 50% Squat',
      category: 'Legs',
      equipmentType: 'barbell',
    });
    expect(retry.created).toBe(false);
    expect(retry.item.id).toBe(customId);

    // Cross-user isolation
    await expect(exercisesService.getExerciseById(userBId, customId)).rejects.toThrow(
      NotFoundException,
    );
    const listB = await exercisesService.listExercises(userBId, { scope: 'custom' });
    expect(listB.customCount).toBe(0);

    // Escaped wildcard search
    const pctMatch = await exercisesService.listExercises(userAId, {
      scope: 'custom',
      q: '50%',
    });
    expect(pctMatch.items.map((i) => i.id)).toEqual([customId]);

    const pctMiss = await exercisesService.listExercises(userAId, {
      scope: 'custom',
      q: 'Tempo%NoMatch',
    });
    expect(pctMiss.customCount).toBe(0);

    // Associate with a real Gym workout and ensure delete is blocked
    const gymClientId = randomUUID();
    const env = await syncService.upsertActivityEnvelope(userAId, {
      clientActivityId: gymClientId,
      sportType: 'gym',
      engineType: 'indoor_manual',
      title: 'Leg day',
      startedAtUtc: '2027-01-02T01:00:00.000Z',
      endedAtUtc: '2027-01-02T01:45:00.000Z',
      durationSeconds: 2700,
      distanceMeters: 0,
      clientVersion: 1,
    });

    await syncService.syncGymDetails(userAId, env.response.serverId, {
      exercises: [
        {
          exerciseCatalogId: customId,
          exerciseName: 'Tempo 50% Squat',
          category: 'Legs',
          exerciseOrder: 1,
          sets: [
            {
              setOrder: 1,
              reps: 8,
              weightKg: 80,
              weightUnit: 'kg',
              isBodyweight: false,
              completed: true,
              recordedAtUtc: '2027-01-02T01:10:00.000Z',
            },
          ],
        },
      ],
    });

    await expect(exercisesService.deleteCustomExercise(userAId, customId)).rejects.toThrow(
      ConflictException,
    );
  });

  it('persists a manual swim with zero fabricated swim_laps rows and preserves exact manual distance and lap count', async () => {
    const swimClientId = randomUUID();
    const env = await syncService.upsertActivityEnvelope(userAId, {
      clientActivityId: swimClientId,
      sportType: 'swimming',
      engineType: 'indoor_manual',
      title: 'Manual 1km swim',
      startedAtUtc: '2027-01-02T02:00:00.000Z',
      endedAtUtc: '2027-01-02T02:20:00.000Z',
      durationSeconds: 1200,
      distanceMeters: 1000,
      clientVersion: 1,
    });

    const ack = await syncService.syncSwimDetails(userAId, env.response.serverId, {
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      entryMode: 'manual',
      manualLapCount: 40,
      manualDistanceMeters: 1000,
      laps: [],
    });

    expect(ack.persistedCount).toBe(0);
    expect(ack.derivedDistanceMeters).toBe(1000);
    expect(ack.derivedAvgPaceSecPer100m).toBe(120);

    const dbSwim = await db.query<{
      entry_mode: string;
      lap_count: number;
      distance_meters: number;
      lap_rows: string;
    }>(
      `SELECT
         s.entry_mode,
         s.lap_count,
         a.distance_meters,
         (SELECT COUNT(*) FROM swim_laps l WHERE l.activity_id = a.id)::TEXT AS lap_rows
       FROM activities a
       JOIN swim_sessions s ON s.activity_id = a.id
       WHERE a.id = $1`,
      [env.response.serverId],
    );

    expect(dbSwim.rows[0]).toEqual({
      entry_mode: 'manual',
      lap_count: 40,
      distance_meters: 1000,
      lap_rows: '0',
    });
  });
});
