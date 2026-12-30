import {
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_ACTIVITIES, getTrackingEngineForActivity } from '@lft-strava/shared';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { getMigrationStatus, runMigrationsDown, runMigrationsUp } from '../src/database/migrator';
import { ActivitiesRepository } from '../src/database/repositories/activities.repository';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { ActivitySyncRepository } from '../src/modules/activities/repositories/activity-sync.repository';
import { SyncIdempotencyRepository } from '../src/modules/activities/repositories/sync-idempotency.repository';
import { ActivitySyncService } from '../src/modules/activities/services/activity-sync.service';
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
  throw new Error('DATABASE_URL must be configured in env or apps/api/.env for live DB tests.');
}

describe('Live PostgreSQL/PostGIS activity sync integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let activitiesRepo: ActivitiesRepository;
  let idempotencyRepo: SyncIdempotencyRepository;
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
    activitiesRepo = new ActivitiesRepository(db);
    idempotencyRepo = new SyncIdempotencyRepository(db);
    syncRepo = new ActivitySyncRepository(db);
    syncService = new ActivitySyncService(
      db,
      syncRepo,
      new AppLoggerService(),
      activitiesRepo,
      idempotencyRepo,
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

  it('supports GET cursor pagination (with tied timestamps), delta sync, PATCH/DELETE concurrency, tombstones, and migration 007 rollback', async () => {
    const userA = await usersRepo.createUser({ email: `m10-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `m10-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const beforeCreateUtc = new Date(Date.now() - 5000).toISOString();
    const tiedStart = '2026-12-28T05:00:00.000Z';
    const createdIds: string[] = [];

    for (let i = 0; i < 3; i += 1) {
      const sport = i === 2 ? 'cycling' : 'running';
      const created = await syncService.upsertActivityEnvelope(userA.id, {
        clientActivityId: randomUUID(),
        sportType: sport,
        engineType: 'outdoor_gps',
        title: `Tied Run ${i}`,
        notes: `Initial note ${i}`,
        startedAtUtc: tiedStart,
        endedAtUtc: '2026-12-28T05:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5000 + i * 100,
        clientVersion: 1,
      });
      createdIds.push(created.response.serverId);
    }

    // Create an activity for userB to verify strict isolation
    const userBActivity = await syncService.upsertActivityEnvelope(userB.id, {
      clientActivityId: randomUUID(),
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'User B Run',
      startedAtUtc: tiedStart,
      endedAtUtc: '2026-12-28T05:30:00.000Z',
      durationSeconds: 1800,
      distanceMeters: 4000,
      clientVersion: 1,
    });

    // Cursor pagination across identical timestamps yields all 3 rows with zero duplicates
    const p1 = await syncService.listActivities(userA.id, { limit: 2 });
    expect(p1.items).toHaveLength(2);
    expect(p1.hasMore).toBe(true);
    expect(p1.nextCursor).not.toBeNull();

    const p2 = await syncService.listActivities(userA.id, { limit: 2, cursor: p1.nextCursor! });
    expect(p2.items).toHaveLength(1);
    expect(p2.hasMore).toBe(false);
    expect(p2.nextCursor).toBeNull();

    const seen = new Set([...p1.items, ...p2.items].map((item) => item.serverId));
    expect(seen.size).toBe(3);
    expect(seen.has(userBActivity.response.serverId)).toBe(false);

    // Passing userA's cursor to userB still never leaks userA's activities
    const userBList = await syncService.listActivities(userB.id, {
      limit: 10,
      cursor: p1.nextCursor!,
    });
    for (const item of userBList.items) {
      expect(seen.has(item.serverId)).toBe(false);
    }

    // Sport filtering
    const cyclingOnly = await syncService.listActivities(userA.id, { sportType: 'cycling' });
    expect(cyclingOnly.items).toHaveLength(1);
    expect(cyclingOnly.items[0]!.sportType).toBe('cycling');

    // Concurrent duplicate PATCH executes mutation exactly once
    const targetId = createdIds[0]!;
    const sharedPatchKey = randomUUID();
    const [patchA, patchB] = await Promise.all([
      syncService.updateActivity(userA.id, targetId, sharedPatchKey, '"1"', {
        expectedVersion: 1,
        title: 'Updated Once',
        notes: 'Cleared next',
        visibility: 'only_me',
      }),
      syncService.updateActivity(userA.id, targetId, sharedPatchKey, '"1"', {
        expectedVersion: 1,
        title: 'Updated Once',
        notes: 'Cleared next',
        visibility: 'only_me',
      }),
    ]);
    expect(patchA.serverVersion).toBe(2);
    expect(patchB.serverVersion).toBe(2);
    expect([patchA.deduplicated, patchB.deduplicated].filter(Boolean)).toHaveLength(1);

    // Same key with different payload throws 409
    await expect(
      syncService.updateActivity(userA.id, targetId, sharedPatchKey, undefined, {
        expectedVersion: 1,
        title: 'Tampered Payload',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Different user reusing the exact same idempotency key succeeds independently
    const userBPatch = await syncService.updateActivity(
      userB.id,
      userBActivity.response.serverId,
      sharedPatchKey,
      undefined,
      { expectedVersion: 1, title: 'User B Independent Update' },
    );
    expect(userBPatch.deduplicated).toBe(false);
    expect(userBPatch.serverVersion).toBe(2);

    // Explicit notes clearing (null) increments version to 3
    const cleared = await syncService.updateActivity(userA.id, targetId, randomUUID(), undefined, {
      expectedVersion: 2,
      notes: null,
    });
    expect(cleared.notes).toBeNull();
    expect(cleared.serverVersion).toBe(3);

    // Replay of original patch key STILL returns stored v2 response even though row is now v3
    const replayOld = await syncService.updateActivity(userA.id, targetId, sharedPatchKey, undefined, {
      expectedVersion: 1,
      title: 'Updated Once',
      notes: 'Cleared next',
      visibility: 'only_me',
    });
    expect(replayOld.deduplicated).toBe(true);
    expect(replayOld.serverVersion).toBe(2);

    // Stale version fails with 409 Conflict and rolls back idempotency reservation cleanly
    const staleKey = randomUUID();
    await expect(
      syncService.updateActivity(userA.id, targetId, staleKey, undefined, {
        expectedVersion: 1,
        title: 'Stale',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const leakedRows = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM sync_idempotency_keys
       WHERE user_id = $1 AND idempotency_key = $2`,
      [userA.id, staleKey],
    );
    expect(Number(leakedRows.rows[0]?.cnt ?? -1)).toBe(0);

    // Unauthorized PATCH by userB returns 404
    await expect(
      syncService.updateActivity(userB.id, targetId, randomUUID(), undefined, {
        expectedVersion: 3,
        title: 'Intruder',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Concurrent duplicate DELETE executes tombstone exactly once
    const deleteKey = randomUUID();
    const [delA, delB] = await Promise.all([
      syncService.deleteActivity(userA.id, targetId, deleteKey, '"3"'),
      syncService.deleteActivity(userA.id, targetId, deleteKey, '"3"'),
    ]);
    expect(delA.serverVersion).toBe(4);
    expect(delB.serverVersion).toBe(4);
    expect([delA.deduplicated, delB.deduplicated].filter(Boolean)).toHaveLength(1);

    // Deleting/updating tombstoned activity with a NEW key returns 410 Gone
    await expect(
      syncService.deleteActivity(userA.id, targetId, randomUUID(), '"3"'),
    ).rejects.toBeInstanceOf(GoneException);
    await expect(
      syncService.updateActivity(userA.id, targetId, randomUUID(), undefined, {
        expectedVersion: 4,
        title: 'Resurrect',
      }),
    ).rejects.toBeInstanceOf(GoneException);

    // Default listing hides tombstone; delta sync with includeDeleted=true returns it
    const activeList = await syncService.listActivities(userA.id, { limit: 10 });
    expect(activeList.items.some((i) => i.serverId === targetId)).toBe(false);

    const deltaList = await syncService.listActivities(userA.id, {
      updatedSinceUtc: beforeCreateUtc,
      includeDeleted: true,
      limit: 10,
    });
    const tombstoneItem = deltaList.items.find((i) => i.serverId === targetId);
    expect(tombstoneItem).toBeDefined();
    expect(tombstoneItem!.deletedAtUtc).not.toBeNull();

    // Verify rollback & re-apply of migration 007 leaves migrations 001-006 untouched
    const rolledBack = await runMigrationsDown(db.getPool(), 1, migrationsDir);
    expect(rolledBack).toEqual(['007_sync_idempotency_keys']);
    const afterDown = await getMigrationStatus(db.getPool(), migrationsDir);
    expect(afterDown.applied.map((m) => m.version)).toEqual(['001', '002', '003', '004', '005', '006']);
    expect(afterDown.pending).toEqual(['007_sync_idempotency_keys']);

    const reApplied = await runMigrationsUp(db.getPool(), migrationsDir);
    expect(reApplied).toEqual(['007_sync_idempotency_keys']);
  });

  it('purges 90-day deleted child content and expired idempotency keys while preserving minimal tombstones', async () => {
    const user = await usersRepo.createUser({ email: `retention-${randomUUID()}@lft.test` });
    createdUserIds.push(user.id);

    // 1. Create a swim activity with a lap and soft-delete it 95 days ago.
    const oldSwim = await syncService.upsertActivityEnvelope(user.id, {
      clientActivityId: randomUUID(),
      sportType: 'swimming',
      engineType: 'indoor_manual',
      title: 'Old Swim To Purge',
      notes: 'Private old note',
      startedAtUtc: '2026-09-01T06:00:00.000Z',
      endedAtUtc: '2026-09-01T06:30:00.000Z',
      localTimezone: 'UTC',
      durationSeconds: 1800,
      distanceMeters: 500,
      visibility: 'followers_only',
      clientVersion: 1,
    });
    const oldSwimId = oldSwim.response.serverId;
    await syncService.syncSwimDetails(user.id, oldSwimId, {
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      entryMode: 'live_timer',
      laps: [
        {
          lapNumber: 1,
          lapDurationSeconds: 60,
          recordedAtUtc: '2026-09-01T06:01:00.000Z',
        },
      ],
    });
    await db.query(
      `UPDATE activities SET deleted_at_utc = NOW() - INTERVAL '95 days' WHERE id = $1`,
      [oldSwimId],
    );

    // 2. Create a recent soft-deleted swim activity (10 days ago) — must NOT be purged.
    const recentSwim = await syncService.upsertActivityEnvelope(user.id, {
      clientActivityId: randomUUID(),
      sportType: 'swimming',
      engineType: 'indoor_manual',
      title: 'Recent Deleted Swim',
      notes: 'Keep within 90 days',
      startedAtUtc: '2026-12-10T06:00:00.000Z',
      endedAtUtc: '2026-12-10T06:20:00.000Z',
      localTimezone: 'UTC',
      durationSeconds: 1200,
      distanceMeters: 250,
      visibility: 'only_me',
      clientVersion: 1,
    });
    const recentSwimId = recentSwim.response.serverId;
    await syncService.syncSwimDetails(user.id, recentSwimId, {
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      entryMode: 'live_timer',
      laps: [
        {
          lapNumber: 1,
          lapDurationSeconds: 55,
          recordedAtUtc: '2026-12-10T06:01:00.000Z',
        },
      ],
    });
    await db.query(
      `UPDATE activities SET deleted_at_utc = NOW() - INTERVAL '10 days' WHERE id = $1`,
      [recentSwimId],
    );

    // 3. Insert an expired idempotency key.
    const expiredKey = randomUUID();
    await db.query(
      `INSERT INTO sync_idempotency_keys (
         user_id, idempotency_key, operation_type, entity_id, request_hash,
         status, response_status, response_body, expires_at
       )
       VALUES ($1, $2, 'update', $3, 'abc123', 'completed', 200, '{}'::jsonb, NOW() - INTERVAL '2 days')`,
      [user.id, expiredKey, oldSwimId],
    );

    const purged = await activitiesRepo.purgeDeletedActivityContentOlderThan(90);
    const prunedKeys = await idempotencyRepo.pruneExpired();

    expect(purged.deletedSwimLaps).toBeGreaterThanOrEqual(1);
    expect(purged.deletedSwimSessions).toBeGreaterThanOrEqual(1);
    expect(purged.scrubbedTombstones).toBeGreaterThanOrEqual(1);
    expect(prunedKeys).toBeGreaterThanOrEqual(1);

    // Old tombstone row preserved with scrubbed metadata and zero child rows
    const oldRow = await activitiesRepo.findByIdForUser(user.id, oldSwimId, true);
    expect(oldRow).not.toBeNull();
    expect(oldRow?.title).toBe('Deleted activity');
    expect(oldRow?.notes).toBeNull();
    expect(oldRow?.deleted_at_utc).not.toBeNull();

    const oldLapCount = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM swim_laps WHERE activity_id = $1`,
      [oldSwimId],
    );
    expect(Number(oldLapCount.rows[0]?.cnt)).toBe(0);

    // Recent tombstone (< 90 days) completely untouched
    const recentRow = await activitiesRepo.findByIdForUser(user.id, recentSwimId, true);
    expect(recentRow?.title).toBe('Recent Deleted Swim');
    expect(recentRow?.notes).toBe('Keep within 90 days');

    const recentLapCount = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM swim_laps WHERE activity_id = $1`,
      [recentSwimId],
    );
    expect(Number(recentLapCount.rows[0]?.cnt)).toBe(1);

    // Expired key removed
    const keyRow = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM sync_idempotency_keys WHERE user_id = $1 AND idempotency_key = $2`,
      [user.id, expiredKey],
    );
    expect(Number(keyRow.rows[0]?.cnt)).toBe(0);

    // Second run is a clean no-op for the already-scrubbed row
    const secondRun = await activitiesRepo.purgeDeletedActivityContentOlderThan(90);
    expect(secondRun.deletedSwimLaps).toBe(0);
    expect(secondRun.scrubbedTombstones).toBe(0);
  });
});
