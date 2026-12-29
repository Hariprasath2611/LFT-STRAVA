jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock('expo-sqlite', () => ({}));

import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SERVER_ID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function createCompletedActivity(
  repo: LocalActivityRepository,
  userId: string,
  clientActivityId: string,
  title = 'Morning Run',
) {
  const created = await repo.createActivity({
    userId,
    clientActivityId,
    sportType: 'running',
    title,
    notes: 'Original note',
    startedAtUtc: '2026-12-28T05:00:00.000Z',
    durationSeconds: 1800,
    distanceMeters: 5000,
    visibility: 'followers_only',
  });
  const started = await repo.transitionStatus(userId, created.id, 'in_progress', created.version);
  return repo.completeActivity(userId, started.id, {
    expectedVersion: started.version,
    endedAtUtc: '2026-12-28T05:30:00.000Z',
    durationSeconds: 1800,
    distanceMeters: 5000,
  });
}

describe('Phase 3B.3 local activity repository & queue integration', () => {
  it('enqueues full update payload, coalesces unattempted updates keeping op_uuid/notes:null/visibility, and creates a new job after attempt', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const completed = await createCompletedActivity(
        repo,
        USER_A,
        '33333333-3333-4333-8333-333333333333',
      );
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: createJob!.opUuid,
        activityId: completed.id,
        serverId: SERVER_ID_A,
        serverVersion: 2,
      });

      // Local version is now 3, serverVersion is 2!
      const edit1 = await repo.updateActivity(USER_A, completed.id, {
        expectedVersion: completed.version,
        title: 'Tempo Run',
      });
      const firstUpdateJob = await queueRepo.getLatestUpdateJobForActivity(USER_A, completed.id);
      expect(firstUpdateJob).not.toBeNull();
      expect(firstUpdateJob?.expectedServerVersion).toBe(2);
      expect(firstUpdateJob?.payload).toEqual({
        title: 'Tempo Run',
        expectedServerVersion: 2,
      });

      // Second unattempted edit coalesces into the SAME op_uuid, preserving explicit notes: null & visibility
      const edit2 = await repo.updateActivity(USER_A, completed.id, {
        expectedVersion: edit1.version,
        notes: null,
        visibility: 'only_me',
      });
      const afterCoalesce = await queueRepo.getLatestUpdateJobForActivity(USER_A, completed.id);
      expect(afterCoalesce?.opUuid).toBe(firstUpdateJob?.opUuid);
      expect(afterCoalesce?.expectedServerVersion).toBe(2);
      expect(afterCoalesce?.payload).toEqual({
        title: 'Tempo Run',
        notes: null,
        visibility: 'only_me',
        expectedServerVersion: 2,
      });
      expect(Object.prototype.hasOwnProperty.call(afterCoalesce?.payload, 'notes')).toBe(true);
      expect(await queueRepo.listJobsForUser(USER_A)).toHaveLength(2); // 1 synced create + 1 coalesced update

      // Mark update job as attempted (retry_wait, attempt_count = 1) -> strictly IMMUTABLE
      await db.runAsync(
        `UPDATE sync_queue SET state = 'retry_wait', attempt_count = 1 WHERE op_uuid = ?`,
        [firstUpdateJob!.opUuid],
      );

      // Third edit MUST create a NEW update job with a fresh UUID v4 op_uuid
      await repo.updateActivity(USER_A, completed.id, {
        expectedVersion: edit2.version,
        title: 'Tempo Run v3',
      });
      const newestUpdateJob = await queueRepo.getLatestUpdateJobForActivity(USER_A, completed.id);
      expect(newestUpdateJob?.opUuid).not.toBe(firstUpdateJob?.opUuid);
      expect(newestUpdateJob?.payload).toEqual({
        title: 'Tempo Run v3',
        expectedServerVersion: 2,
      });
      expect(await queueRepo.listJobsForUser(USER_A)).toHaveLength(3);

      // Prior attempted update stayed untouched
      const immutableCheck = await queueRepo.getJobByOpUuid(USER_A, firstUpdateJob!.opUuid);
      expect(immutableCheck?.payload.title).toBe('Tempo Run');
      expect(immutableCheck?.attemptCount).toBe(1);
    } finally {
      await db.closeAsync();
    }
  });

  it('cancels pending create and dependent jobs when deleting an unsynced local-only activity without enqueueing delete', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const completed = await createCompletedActivity(
        repo,
        USER_A,
        '44444444-4444-4444-8444-444444444444',
        'Offline Draft Run',
      );
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      expect(createJob?.opType).toBe('create');

      // Add a dependent pending update job to simulate multi-job unsynced state
      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, attempt_count, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'update', ?, 'pending', 0, ?, ?)`,
        [
          '55555555-5555-4555-8555-555555555555',
          USER_A,
          completed.id,
          completed.clientActivityId,
          JSON.stringify({ title: 'Edited Offline' }),
          '2026-12-28T05:31:00.000Z',
          '2026-12-28T05:31:00.000Z',
        ],
      );

      // Local-only delete cancels BOTH create and update, enqueues ZERO delete jobs, keeps audit rows
      const deleted = await repo.softDeleteActivity(USER_A, completed.id, completed.version);
      expect(deleted.deletedAtUtc).not.toBeNull();
      expect(deleted.syncStatus).toBe('local_only');

      const allJobs = await queueRepo.listJobsForUser(USER_A);
      expect(allJobs).toHaveLength(2);
      expect(allJobs.every((j) => j.state === 'cancelled')).toBe(true);
      expect(allJobs.some((j) => j.opType === 'delete')).toBe(false);
      expect((await queueRepo.getSummary(USER_A)).totalUnsynced).toBe(0);
      expect((await repo.getSyncQueueSummary(USER_A)).totalUnsynced).toBe(0);
      expect(await queueRepo.listEligibleOrderedJobs(USER_A)).toHaveLength(0);
    } finally {
      await db.closeAsync();
    }
  });

  it('queues delete using serverVersion (not local version), cancels unattempted updates, and avoids duplicate deletes', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const completed = await createCompletedActivity(
        repo,
        USER_A,
        '66666666-6666-4666-8666-666666666666',
      );
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: createJob!.opUuid,
        activityId: completed.id,
        serverId: SERVER_ID_A,
        serverVersion: 1,
      });

      // Two local edits bump local version significantly ahead of serverVersion (1)
      const edit1 = await repo.updateActivity(USER_A, completed.id, {
        expectedVersion: completed.version,
        title: 'Local Edit 1',
      });
      const pendingUpdate = await queueRepo.getLatestUpdateJobForActivity(USER_A, completed.id);

      const deleted = await repo.softDeleteActivity(USER_A, completed.id, edit1.version);
      expect(deleted.deletedAtUtc).not.toBeNull();
      expect(deleted.syncStatus).toBe('pending');
      expect(deleted.version).toBeGreaterThan(2);

      // Unattempted pending update was cancelled
      const cancelledUpdate = await queueRepo.getJobByOpUuid(USER_A, pendingUpdate!.opUuid);
      expect(cancelledUpdate?.state).toBe('cancelled');

      // Delete job carries canonical serverVersion (1), NOT local version!
      const deleteJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      expect(deleteJob?.opType).toBe('delete');
      expect(deleteJob?.expectedServerVersion).toBe(1);
      expect(deleteJob?.payload).toEqual({
        serverId: SERVER_ID_A,
        expectedServerVersion: 1,
      });
      expect(await queueRepo.hasActiveDeleteJob(USER_A, completed.id)).toBe(true);

      // Re-deleting an already-deleted activity does not create a duplicate job
      await expect(
        repo.softDeleteActivity(USER_A, completed.id, deleted.version),
      ).rejects.toThrow();
      const deleteJobs = (await queueRepo.listJobsForUser(USER_A)).filter(
        (j) => j.opType === 'delete',
      );
      expect(deleteJobs).toHaveLength(1);
    } finally {
      await db.closeAsync();
    }
  });

  it('cancels a permanently validation-rejected (400/422) create job locally on delete without enqueueing a stuck delete job', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const completed = await createCompletedActivity(
        repo,
        USER_A,
        '66666666-6666-4666-8666-666666666666',
        'Invalid Legacy Workout',
      );
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      expect(createJob?.opType).toBe('create');

      await db.runAsync(
        `UPDATE sync_queue
         SET state = 'failed',
             attempt_count = 1,
             last_http_status = 400,
             error_category = 'permanent_validation',
             last_error_code = 'BAD_REQUEST'
         WHERE op_uuid = ?`,
        [createJob!.opUuid],
      );

      const deleted = await repo.softDeleteActivity(USER_A, completed.id, completed.version);
      expect(deleted.deletedAtUtc).not.toBeNull();
      expect(deleted.deletedSource).toBe('local');
      expect(deleted.syncStatus).toBe('local_only');

      const jobs = await queueRepo.listJobsForUser(USER_A);
      expect(jobs.find((j) => j.opUuid === createJob!.opUuid)?.state).toBe('cancelled');
      expect(jobs.filter((j) => j.opType === 'delete')).toHaveLength(0);
    } finally {
      await db.closeAsync();
    }
  });

  it('enforces per-activity dependency ordering without blocking independent activities or leaking across accounts', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const actA = await createCompletedActivity(
        repo,
        USER_A,
        '77777777-7777-4777-8777-777777777777',
        'Activity A',
      );
      const actB = await createCompletedActivity(
        repo,
        USER_A,
        '88888888-8888-4888-8888-888888888888',
        'Activity B',
      );
      const actOtherUser = await createCompletedActivity(
        repo,
        USER_B,
        '99999999-9999-4999-8999-999999999999',
        'User B Activity',
      );

      const createA = await queueRepo.getLatestJobForActivity(USER_A, actA.id);
      const createB = await queueRepo.getLatestJobForActivity(USER_A, actB.id);

      // Manually insert a dependent update for Activity A while createA is retrying
      await db.runAsync(
        `UPDATE sync_queue SET state = 'retry_wait', next_retry_at_utc = '2099-01-01T00:00:00.000Z', attempt_count = 1 WHERE op_uuid = ?`,
        [createA!.opUuid],
      );
      const updateAOp = 'abababab-abab-4aba-8aba-abababababab';
      const afterCreateIso = new Date(Date.parse(createA!.createdAtUtc) + 1000).toISOString();
      const queryNowIso = new Date(Date.parse(createA!.createdAtUtc) + 5000).toISOString();
      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, attempt_count, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'update', ?, 'pending', 0, ?, ?)`,
        [
          updateAOp,
          USER_A,
          actA.id,
          actA.clientActivityId,
          JSON.stringify({ title: 'Waiting Update' }),
          afterCreateIso,
          afterCreateIso,
        ],
      );

      // Activity A's update is blocked by createA; Activity B remains independently eligible!
      const eligibleA = await queueRepo.listEligibleOrderedJobs(USER_A, queryNowIso);
      expect(eligibleA.map((j) => j.opUuid)).toEqual([createB!.opUuid]);
      expect(await queueRepo.claimJob(USER_A, updateAOp)).toBeNull();

      // User B sees ONLY User B's activity
      const eligibleB = await queueRepo.listEligibleOrderedJobs(USER_B, queryNowIso);
      expect(eligibleB.map((j) => j.entityId)).toEqual([actOtherUser.id]);

      // Once createA is synced (or cancelled), Activity A's update becomes eligible immediately
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: createA!.opUuid,
        activityId: actA.id,
        serverId: SERVER_ID_A,
        serverVersion: 1,
      });
      const unblocked = await queueRepo.listEligibleOrderedJobs(USER_A, queryNowIso);
      expect(unblocked.map((j) => j.opUuid)).toEqual([createB!.opUuid, updateAOp]);
      expect(await queueRepo.claimJob(USER_A, updateAOp)).not.toBeNull();
    } finally {
      await db.closeAsync();
    }
  });

  it('rolls back both local activity edits and queue mutations on failed update validation', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      const completed = await createCompletedActivity(
        repo,
        USER_A,
        'cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd',
        'Stable Title',
      );
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, completed.id);
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: createJob!.opUuid,
        activityId: completed.id,
        serverId: SERVER_ID_A,
        serverVersion: 1,
      });

      // Empty title throws inside transaction -> zero local changes, zero queued update jobs
      await expect(
        repo.updateActivity(USER_A, completed.id, {
          expectedVersion: completed.version,
          title: '   ',
        }),
      ).rejects.toThrow();

      const reloaded = await repo.getActivityById(USER_A, completed.id);
      expect(reloaded?.title).toBe('Stable Title');
      expect(reloaded?.version).toBe(completed.version);
      expect(await queueRepo.getLatestUpdateJobForActivity(USER_A, completed.id)).toBeNull();
    } finally {
      await db.closeAsync();
    }
  });
});
