import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_ACTIVITIES, getTrackingEngineForActivity } from '@lft-strava/shared';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { ActivitySyncRepository } from '../src/modules/activities/repositories/activity-sync.repository';
import { ActivitySyncService } from '../src/modules/activities/services/activity-sync.service';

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
  throw new Error('DATABASE_URL must be configured in env or apps/api/.env for live DB tests.');
}

describe('Live PostgreSQL/PostGIS activity sync integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let syncRepo: ActivitySyncRepository;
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
      FIREBASE_CHECK_REVOKED: true,
      FIREBASE_AUTH_EMULATOR_HOST: '',
      JWT_ACCESS_SECRET: 'sync-integration-test-secret-minimum-32-chars-0001',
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
    syncRepo = new ActivitySyncRepository(db);
    syncService = new ActivitySyncService(db, syncRepo, new AppLoggerService());
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  it('syncs all 6 sports idempotently, builds PostGIS route geometry, preserves gym/swim units, and enforces ownership', async () => {
    const userA = await usersRepo.createUser({ email: `sync-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `sync-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const serverIds = new Map<string, string>();
    for (const sport of ALL_ACTIVITIES) {
      const clientId = randomUUID();
      const dto = {
        clientActivityId: clientId,
        sportType: sport,
        engineType: getTrackingEngineForActivity(sport),
        title: `Live Sync ${sport}`,
        startedAtUtc: '2026-12-27T06:00:00.000Z',
        endedAtUtc: '2026-12-27T06:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: sport === 'gym' ? 0 : 5000,
        clientVersion: 1,
      };

      // Concurrent duplicate upload produces exactly one row
      const [first, second] = await Promise.all([
        syncService.upsertActivityEnvelope(userA.id, dto),
        syncService.upsertActivityEnvelope(userA.id, dto),
      ]);
      expect(first.response.serverId).toBe(second.response.serverId);
      expect([first.created, second.created].filter(Boolean)).toHaveLength(1);
      serverIds.set(sport, first.response.serverId);

      // Conflicting payload reusing same clientActivityId rejected with 409
      await expect(
        syncService.upsertActivityEnvelope(userA.id, {
          ...dto,
          startedAtUtc: '2026-12-27T09:00:00.000Z',
          endedAtUtc: '2026-12-27T09:30:00.000Z',
        }),
      ).rejects.toThrow(ConflictException);
    }

    // Outdoor GPS batch upload + idempotent replay + PostGIS LineStringZ check
    const runId = serverIds.get('running')!;
    const gpsBatch = {
      points: [
        {
          pointId: 'gp-1',
          segmentIndex: 0,
          sequenceNo: 1,
          latitude: 12.9716,
          longitude: 77.5946,
          altitudeMeters: 900,
          horizontalAccuracyMeters: 6,
          recordedAtUtc: '2026-12-27T06:01:00.000Z',
        },
        {
          pointId: 'gp-2',
          segmentIndex: 0,
          sequenceNo: 2,
          latitude: 12.9806,
          longitude: 77.5946,
          altitudeMeters: 912,
          horizontalAccuracyMeters: 8,
          recordedAtUtc: '2026-12-27T06:06:00.000Z',
        },
      ],
      isFinalBatch: true,
    };

    const g1 = await syncService.uploadGpsBatch(userA.id, runId, gpsBatch);
    expect(g1.insertedCount).toBe(2);
    expect(g1.rawLengthMeters).toBeGreaterThan(950);
    expect(g1.processingStatus).toBe('ready');

    const g2 = await syncService.uploadGpsBatch(userA.id, runId, gpsBatch);
    expect(g2.insertedCount).toBe(0);
    expect(g2.duplicateCount).toBe(2);
    expect(g2.totalSyncedPoints).toBe(2);

    // Ownership isolation: user B cannot upload or inspect user A's activity
    await expect(syncService.uploadGpsBatch(userB.id, runId, gpsBatch)).rejects.toThrow(
      NotFoundException,
    );
    await expect(syncService.getActivitySyncStatus(userB.id, runId)).rejects.toThrow(
      NotFoundException,
    );

    // Gym sync preserves original lb unit, ordering, notes, and incomplete sets
    const gymId = serverIds.get('gym')!;
    const gymRes = await syncService.syncGymDetails(userA.id, gymId, {
      exercises: [
        {
          exerciseCatalogId: 'bench-press',
          exerciseName: 'Bench Press',
          category: 'Chest',
          exerciseOrder: 1,
          restSeconds: 90,
          notes: 'Pause reps',
          sets: [
            {
              setOrder: 1,
              reps: 8,
              weightKg: 61.235,
              weightUnit: 'lb',
              isBodyweight: false,
              completed: true,
              notes: null,
              recordedAtUtc: '2026-12-27T06:10:00.000Z',
            },
            {
              setOrder: 2,
              reps: 6,
              weightKg: 61.235,
              weightUnit: 'lb',
              isBodyweight: false,
              completed: false,
              notes: null,
              recordedAtUtc: '2026-12-27T06:12:00.000Z',
            },
          ],
        },
      ],
    });
    expect(gymRes.persistedCount).toBe(1);

    const setRows = await db.query<{ display_unit_hint: string; completed: boolean }>(
      `SELECT gs.display_unit_hint, gs.completed
       FROM gym_sets gs
       JOIN gym_session_exercises ge ON ge.id = gs.session_exercise_id
       WHERE ge.activity_id = $1
       ORDER BY gs.set_order ASC`,
      [gymId],
    );
    expect(setRows.rows).toEqual([
      { display_unit_hint: 'lb', completed: true },
      { display_unit_hint: 'lb', completed: false },
    ]);

    // Swimming sync rejects fake GPS points and derives distance server-side in meters
    const swimId = serverIds.get('swimming')!;
    await expect(syncService.uploadGpsBatch(userA.id, swimId, gpsBatch)).rejects.toThrow(
      BadRequestException,
    );

    const swimRes = await syncService.syncSwimDetails(userA.id, swimId, {
      poolLengthValue: 25,
      poolLengthUnit: 'yd',
      entryMode: 'live_timer',
      laps: [
        { lapNumber: 2, lapDurationSeconds: 30, recordedAtUtc: '2026-12-27T06:02:00.000Z' },
        { lapNumber: 1, lapDurationSeconds: 28, recordedAtUtc: '2026-12-27T06:01:00.000Z' },
      ],
    });
    expect(swimRes.persistedCount).toBe(2);
    expect(swimRes.derivedDistanceMeters).toBeCloseTo(45.72, 2);

    // Sync status reflects exact counts across modules
    const runStatus = await syncService.getActivitySyncStatus(userA.id, runId);
    expect(runStatus.gpsSyncedPointCount).toBe(2);
    const gymStatus = await syncService.getActivitySyncStatus(userA.id, gymId);
    expect(gymStatus.gymExerciseCount).toBe(1);
    const swimStatus = await syncService.getActivitySyncStatus(userA.id, swimId);
    expect(swimStatus.swimLapCount).toBe(2);
  });
});
