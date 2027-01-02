jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock('expo-sqlite', () => ({}));

import type { CanonicalActivityResponse } from '@lft-strava/shared';
import {
  ApiClientError,
  AuthApiClient,
  extractActivityDeletedData,
  extractVersionConflictData,
} from '../src/services/api/authApi';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import {
  getSqliteMigrationVersion,
  runSqliteMigrations,
} from '../src/services/storage/sqlite';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { resolveSyncDisplayInfo } from '../src/services/sync/syncStatusManager';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const OP_CREATE = '22222222-2222-4222-8222-222222222222';
const OP_UPDATE = '33333333-3333-4333-8333-333333333333';
const SERVER_ID = '44444444-4444-4444-8444-444444444444';

function makeServerActivity(overrides: Partial<CanonicalActivityResponse> = {}): CanonicalActivityResponse {
  return {
    serverId: SERVER_ID,
    clientActivityId: '55555555-5555-4555-8555-555555555555',
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Server Canonical Title',
    notes: 'Updated on web',
    startedAtUtc: '2026-12-28T05:00:00.000Z',
    endedAtUtc: '2026-12-28T05:30:00.000Z',
    localTimezone: 'Asia/Kolkata',
    elapsedSeconds: 1800,
    movingSeconds: 1750,
    distanceMeters: 5000,
    elevationGainMeters: 40,
    visibility: 'only_me',
    processingStatus: 'ready',
    version: 3,
    deletedAtUtc: null,
    updatedAtUtc: '2026-12-28T06:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 3B.2 SQLite migration v6, SyncQueueRepository foundation & ApiClientError metadata', () => {
  it('upgrades an existing v5 database to v6 preserving all activities, queue rows, op_uuids, and foreign keys', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      const v1ToV5 = ACTIVITY_SQLITE_MIGRATIONS.filter((m) => m.version <= 5);
      expect(await runSqliteMigrations(db, v1ToV5)).toEqual([1, 2, 3, 4, 5]);
      expect(await getSqliteMigrationVersion(db)).toBe(5);

      const activityRepo = new LocalActivityRepository(db);
      const activity = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '66666666-6666-4666-8666-666666666666',
        sportType: 'running',
        title: 'Pre-v6 Run',
        startedAtUtc: '2026-12-28T05:00:00.000Z',
      });

      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, sync_phase, gps_cursor_seq, attempt_count, max_attempts,
           created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'create', ?, 'retry_wait', 'details', 120, 2, 8, ?, ?)`,
        [
          OP_CREATE,
          USER_A,
          activity.id,
          activity.clientActivityId,
          JSON.stringify({ title: 'Pre-v6 Run' }),
          '2026-12-28T05:30:00.000Z',
          '2026-12-28T05:35:00.000Z',
        ],
      );

      // Apply v6, v7, v8, and v9 on top of existing v5 database
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([6, 7, 8, 9]);
      expect(await getSqliteMigrationVersion(db)).toBe(9);

      // Re-running migrations is a no-op
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([]);

      // Existing activity intact
      const savedActivity = await activityRepo.getActivityById(USER_A, activity.id);
      expect(savedActivity?.title).toBe('Pre-v6 Run');

      // Existing queue row, op_uuid, payload, cursor, and attempt count intact
      const queueRepo = new SyncQueueRepository(db);
      const job = await queueRepo.getJobByOpUuid(USER_A, OP_CREATE);
      expect(job).not.toBeNull();
      expect(job?.opUuid).toBe(OP_CREATE);
      expect(job?.state).toBe('retry_wait');
      expect(job?.syncPhase).toBe('details');
      expect(job?.gpsCursorSeq).toBe(120);
      expect(job?.attemptCount).toBe(2);
      expect(job?.payload).toEqual({ title: 'Pre-v6 Run' });
      expect(job?.expectedServerVersion).toBeNull();
      expect(job?.serverSnapshot).toBeNull();

      // Foreign key integrity check passes cleanly
      const fkIssues = await db.getAllAsync<Record<string, unknown>>('PRAGMA foreign_key_check');
      expect(fkIssues).toHaveLength(0);
    } finally {
      await db.closeAsync();
    }
  });

  it('persists expectedServerVersion, serverSnapshot, cancelled state, and enforces summary exclusion', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const queueRepo = new SyncQueueRepository(db);

      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, attempt_count, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'update', ?, 'pending', 0, ?, ?)`,
        [
          OP_UPDATE,
          USER_A,
          '77777777-7777-4777-8777-777777777777',
          '55555555-5555-4555-8555-555555555555',
          JSON.stringify({ title: 'Local Edit' }),
          '2026-12-28T05:30:00.000Z',
          '2026-12-28T05:30:00.000Z',
        ],
      );

      expect(await queueRepo.setExpectedServerVersion(USER_A, OP_UPDATE, 2)).toBe(true);
      const snapshot = makeServerActivity();
      expect(await queueRepo.saveServerSnapshot(USER_A, OP_UPDATE, snapshot)).toBe(true);

      const loaded = await queueRepo.getJobByOpUuid(USER_A, OP_UPDATE);
      expect(loaded?.expectedServerVersion).toBe(2);
      expect(loaded?.serverSnapshot).toEqual(snapshot);

      // Cancel excludes job from totalUnsynced and blocks manual retry
      expect(await queueRepo.markCancelled(USER_A, OP_UPDATE)).toBe(true);
      const cancelled = await queueRepo.getJobByOpUuid(USER_A, OP_UPDATE);
      expect(cancelled?.state).toBe('cancelled');
      expect((await queueRepo.getSummary(USER_A)).totalUnsynced).toBe(0);
      expect(await queueRepo.resetJobForManualRetry(USER_A, OP_UPDATE)).toBe(false);
      expect(resolveSyncDisplayInfo({ activitySyncStatus: 'local_only', queueState: 'cancelled' }).state).toBe('cancelled');
    } finally {
      await db.closeAsync();
    }
  });

  it('allows coalescing ONLY when attempt_count === 0 && state === pending, preserving op_uuid, notes: null, and visibility', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const queueRepo = new SyncQueueRepository(db);

      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, attempt_count, expected_server_version, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'update', ?, 'pending', 0, 1, ?, ?)`,
        [
          OP_UPDATE,
          USER_A,
          '77777777-7777-4777-8777-777777777777',
          '55555555-5555-4555-8555-555555555555',
          JSON.stringify({ title: 'First Edit', notes: 'Initial note', visibility: 'followers_only' }),
          '2026-12-28T05:30:00.000Z',
          '2026-12-28T05:30:00.000Z',
        ],
      );

      // Coalesce while unattempted & pending: preserves op_uuid, explicit notes: null, visibility
      const merged = await queueRepo.coalescePendingUpdateJob(USER_A, OP_UPDATE, {
        notes: null,
        visibility: 'only_me',
        expectedServerVersion: 2,
      });
      expect(merged.coalesced).toBe(true);
      expect(merged.job?.opUuid).toBe(OP_UPDATE);
      expect(merged.job?.expectedServerVersion).toBe(2);
      expect(merged.job?.payload).toEqual({
        title: 'First Edit',
        notes: null,
        visibility: 'only_me',
      });
      expect(Object.prototype.hasOwnProperty.call(merged.job?.payload, 'notes')).toBe(true);

      // Simulate attempt (timeout / retry): op_uuid and payload become strictly IMMUTABLE
      await db.runAsync(
        `UPDATE sync_queue SET state = 'retry_wait', attempt_count = 1 WHERE user_id = ? AND op_uuid = ?`,
        [USER_A, OP_UPDATE],
      );
      const blockedAfterAttempt = await queueRepo.coalescePendingUpdateJob(USER_A, OP_UPDATE, {
        title: 'Should Be Rejected',
      });
      expect(blockedAfterAttempt.coalesced).toBe(false);
      expect(blockedAfterAttempt.job?.opUuid).toBe(OP_UPDATE);
      expect(blockedAfterAttempt.job?.payload.title).toBe('First Edit');

      // Even if state is reset back to 'pending' after an attempt, attempt_count > 0 STILL blocks mutation
      await db.runAsync(
        `UPDATE sync_queue SET state = 'pending' WHERE user_id = ? AND op_uuid = ?`,
        [USER_A, OP_UPDATE],
      );
      const blockedPendingWithAttempt = await queueRepo.coalescePendingUpdateJob(USER_A, OP_UPDATE, {
        title: 'Still Immutable',
      });
      expect(blockedPendingWithAttempt.coalesced).toBe(false);
      expect(blockedPendingWithAttempt.job?.payload.title).toBe('First Edit');
      expect(await queueRepo.setExpectedServerVersion(USER_A, OP_UPDATE, 9)).toBe(false);
      expect(await queueRepo.resetInterruptedUploads(USER_A)).toBe(0);
    } finally {
      await db.closeAsync();
    }
  });

  it('retains validated body.error.data on ApiClientError for 409 VERSION_CONFLICT and 410 ACTIVITY_DELETED', async () => {
    const serverActivity = makeServerActivity();
    const fetchConflict = jest.fn(async () => ({
      ok: false,
      status: 409,
      headers: { get: () => null },
      json: async () => ({
        error: {
          code: 'VERSION_CONFLICT',
          message: 'Activity has been modified on another device.',
          data: { currentVersion: 3, serverActivity },
          requestId: 'req-1',
          timestamp: '2026-12-28T06:00:00.000Z',
        },
      }),
    })) as unknown as typeof fetch;

    const clientConflict = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: { getIdToken: async () => 'test-id-token' },
      fetchImpl: fetchConflict,
    });

    let caughtConflict: unknown;
    try {
      await clientConflict.authenticatedRequest('/activities/test', { method: 'GET' });
    } catch (err) {
      caughtConflict = err;
    }
    expect(caughtConflict).toBeInstanceOf(ApiClientError);
    expect(extractVersionConflictData(caughtConflict)).toEqual({
      currentVersion: 3,
      serverActivity,
    });

    const fetchDeleted = jest.fn(async () => ({
      ok: false,
      status: 410,
      headers: { get: () => null },
      json: async () => ({
        error: {
          code: 'ACTIVITY_DELETED',
          message: 'Activity already deleted.',
          data: { deletedAtUtc: '2026-12-28T07:00:00.000Z', serverVersion: 4 },
          requestId: 'req-2',
          timestamp: '2026-12-28T07:00:01.000Z',
        },
      }),
    })) as unknown as typeof fetch;

    const clientDeleted = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: { getIdToken: async () => 'test-id-token' },
      fetchImpl: fetchDeleted,
    });

    let caughtDeleted: unknown;
    try {
      await clientDeleted.authenticatedRequest('/activities/test', { method: 'GET' });
    } catch (err) {
      caughtDeleted = err;
    }
    expect(extractActivityDeletedData(caughtDeleted)).toEqual({
      deletedAtUtc: '2026-12-28T07:00:00.000Z',
      serverVersion: 4,
    });

    // Malformed / array error.data is safely ignored
    expect(
      extractVersionConflictData(new ApiClientError(409, 'VERSION_CONFLICT', 'Bad', undefined, null, { currentVersion: 0 })),
    ).toBeNull();
    expect(
      extractActivityDeletedData(new ApiClientError(410, 'ACTIVITY_DELETED', 'Bad', undefined, null, { deletedAtUtc: 'not-a-date' })),
    ).toBeNull();
  });
});
