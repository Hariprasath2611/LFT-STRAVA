jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock('expo-sqlite', () => ({}));

import type {
  CanonicalActivityResponse,
  DeleteActivityResponse,
  SyncActivityAckResponse,
  SyncActivityEnvelopeRequest,
  UpdateActivityRequest,
  UpdateActivityResponse,
} from '@lft-strava/shared';
import { ApiClientError } from '../src/services/api/authApi';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { ActivitySyncApi } from '../src/services/sync/activitySyncApi';
import { ActivitySyncService } from '../src/services/sync/activitySyncService';
import { SyncCoordinator } from '../src/services/sync/syncCoordinator';
import { classifySyncError } from '../src/services/sync/syncErrorClassifier';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SERVER_ID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SERVER_ID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeServerSnapshot(version = 5): CanonicalActivityResponse {
  return {
    serverId: SERVER_ID_1,
    clientActivityId: '33333333-3333-4333-8333-333333333333',
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Server Newer Title',
    notes: 'Server note',
    startedAtUtc: '2026-12-28T05:00:00.000Z',
    endedAtUtc: '2026-12-28T05:30:00.000Z',
    localTimezone: 'Asia/Kolkata',
    elapsedSeconds: 1800,
    movingSeconds: 1750,
    distanceMeters: 5000,
    elevationGainMeters: 42,
    visibility: 'only_me',
    processingStatus: 'ready',
    version,
    deletedAtUtc: null,
    updatedAtUtc: '2026-12-28T06:00:00.000Z',
  };
}

class RecordingSyncApi extends ActivitySyncApi {
  envelopeCalls: Array<{ payload: SyncActivityEnvelopeRequest; idempotencyKey?: string }> = [];
  updateCalls: Array<{ serverId: string; payload: UpdateActivityRequest; idempotencyKey: string }> = [];
  deleteCalls: Array<{ serverId: string; expectedVersion: number; idempotencyKey: string }> = [];
  onEnvelope?: (payload: SyncActivityEnvelopeRequest, key?: string) => Promise<SyncActivityAckResponse>;
  onUpdate?: (serverId: string, payload: UpdateActivityRequest, key: string) => Promise<UpdateActivityResponse>;
  onDelete?: (serverId: string, expectedVersion: number, key: string) => Promise<DeleteActivityResponse>;
  private nextVersion = 1;

  constructor() {
    super({ authenticatedRequest: async () => { throw new Error('unused'); } });
  }

  override async uploadEnvelope(
    payload: SyncActivityEnvelopeRequest,
    idempotencyKey?: string,
  ): Promise<SyncActivityAckResponse> {
    this.envelopeCalls.push({ payload, idempotencyKey });
    if (this.onEnvelope) return this.onEnvelope(payload, idempotencyKey);
    return {
      serverId: SERVER_ID_1,
      clientActivityId: payload.clientActivityId,
      sportType: payload.sportType,
      engineType: payload.engineType,
      serverVersion: 1,
      processingStatus: 'uploading',
      deduplicated: false,
      gpsSyncedPointCount: 0,
      updatedAtUtc: '2026-12-28T05:30:00.000Z',
    };
  }

  override async updateActivity(
    serverId: string,
    payload: UpdateActivityRequest,
    idempotencyKey: string,
  ): Promise<UpdateActivityResponse> {
    this.updateCalls.push({ serverId, payload, idempotencyKey });
    if (this.onUpdate) return this.onUpdate(serverId, payload, idempotencyKey);
    this.nextVersion = payload.expectedVersion + 1;
    return {
      serverId,
      clientActivityId: '33333333-3333-4333-8333-333333333333',
      title: payload.title ?? 'Morning Run',
      notes: payload.notes !== undefined ? payload.notes : 'kept',
      visibility: payload.visibility ?? 'followers_only',
      serverVersion: this.nextVersion,
      deduplicated: false,
      updatedAtUtc: '2026-12-28T06:00:00.000Z',
    };
  }

  override async deleteActivity(
    serverId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<DeleteActivityResponse> {
    this.deleteCalls.push({ serverId, expectedVersion, idempotencyKey });
    if (this.onDelete) return this.onDelete(serverId, expectedVersion, idempotencyKey);
    return {
      serverId,
      clientActivityId: '33333333-3333-4333-8333-333333333333',
      serverVersion: expectedVersion + 1,
      deletedAtUtc: '2026-12-28T07:00:00.000Z',
      deduplicated: false,
    };
  }
}

async function createCompleted(
  repo: LocalActivityRepository,
  userId: string,
  clientId: string,
  title = 'Morning Run',
) {
  const c = await repo.createActivity({
    userId,
    clientActivityId: clientId,
    sportType: 'running',
    title,
    notes: 'Original note',
    startedAtUtc: '2026-12-28T05:00:00.000Z',
    durationSeconds: 1800,
    distanceMeters: 5000,
    visibility: 'followers_only',
  });
  const s = await repo.transitionStatus(userId, c.id, 'in_progress', c.version);
  return repo.completeActivity(userId, s.id, {
    expectedVersion: s.version,
    endedAtUtc: '2026-12-28T05:30:00.000Z',
    durationSeconds: 1800,
    distanceMeters: 5000,
  });
}

describe('Phase 3B.4 ActivitySyncApi, error classification & ordered sync execution', () => {
  it('sends Idempotency-Key and If-Match headers on PATCH/DELETE and formats paginated GET queries', async () => {
    const calls: Array<{ path: string; init: RequestInit }> = [];
    const api = new ActivitySyncApi({
      async authenticatedRequest<T>(path: string, init: RequestInit): Promise<T> {
        calls.push({ path, init });
        return { ok: true } as unknown as T;
      },
    });

    await api.uploadEnvelope(
      {
        clientActivityId: '33333333-3333-4333-8333-333333333333',
        sportType: 'running',
        engineType: 'outdoor_gps',
        title: 'Run',
        startedAtUtc: '2026-12-28T05:00:00.000Z',
        endedAtUtc: '2026-12-28T05:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5000,
        clientVersion: 1,
      },
      'op-create-1',
    );
    await api.updateActivity(
      SERVER_ID_1,
      { expectedVersion: 2, notes: null, visibility: 'only_me' },
      'op-update-1',
    );
    await api.deleteActivity(SERVER_ID_1, 3, 'op-delete-1');
    await api.listActivities({
      limit: 20,
      cursor: 'abc+def',
      sportType: 'cycling',
      updatedSinceUtc: '2026-12-28T00:00:00.000Z',
      includeDeleted: true,
    });

    expect(calls[0]?.path).toBe('/activities/sync');
    expect((calls[0]?.init.headers as Record<string, string>)['Idempotency-Key']).toBe('op-create-1');

    expect(calls[1]?.path).toBe(`/activities/${SERVER_ID_1}`);
    expect(calls[1]?.init.method).toBe('PATCH');
    expect((calls[1]?.init.headers as Record<string, string>)['Idempotency-Key']).toBe('op-update-1');
    expect((calls[1]?.init.headers as Record<string, string>)['If-Match']).toBe('"2"');
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({
      expectedVersion: 2,
      notes: null,
      visibility: 'only_me',
    });

    expect(calls[2]?.path).toBe(`/activities/${SERVER_ID_1}?expectedVersion=3`);
    expect(calls[2]?.init.method).toBe('DELETE');
    expect((calls[2]?.init.headers as Record<string, string>)['Idempotency-Key']).toBe('op-delete-1');
    expect((calls[2]?.init.headers as Record<string, string>)['If-Match']).toBe('"3"');

    expect(calls[3]?.path).toBe(
      '/activities?limit=20&cursor=abc%2Bdef&sportType=cycling&updatedSinceUtc=2026-12-28T00%3A00%3A00.000Z&includeDeleted=true',
    );
  });

  it('classifies 409 VERSION_CONFLICT, 409 IDEMPOTENCY_CONFLICT, and operation-specific 410 ACTIVITY_DELETED', () => {
    const snap = makeServerSnapshot(4);
    const vConflict = classifySyncError(
      new ApiClientError(409, 'VERSION_CONFLICT', 'Stale', undefined, null, {
        currentVersion: 4,
        serverActivity: snap,
      }),
      'update',
    );
    expect(vConflict.category).toBe('version_conflict');
    expect(vConflict.isConflict).toBe(true);
    expect(vConflict.serverSnapshot).toEqual(snap);

    const idemConflict = classifySyncError(
      new ApiClientError(409, 'IDEMPOTENCY_CONFLICT', 'Payload mismatch'),
      'update',
    );
    expect(idemConflict.category).toBe('idempotency_conflict');
    expect(idemConflict.isConflict).toBe(true);

    const delTombstone = classifySyncError(
      new ApiClientError(410, 'ACTIVITY_DELETED', 'Gone', undefined, null, {
        deletedAtUtc: '2026-12-28T07:00:00.000Z',
        serverVersion: 5,
      }),
      'delete',
    );
    expect(delTombstone.category).toBe('tombstone_confirmed');
    expect(delTombstone.tombstoneConfirmed).toBe(true);
    expect(delTombstone.isConflict).toBe(false);

    const updTombstone = classifySyncError(
      new ApiClientError(410, 'ACTIVITY_DELETED', 'Gone', undefined, null, {
        deletedAtUtc: '2026-12-28T07:00:00.000Z',
        serverVersion: 5,
      }),
      'update',
    );
    expect(updTombstone.category).toBe('activity_deleted');
    expect(updTombstone.isConflict).toBe(true);
  });

  it('executes create -> update (with notes: null & timeout retry) -> delete in order with stable idempotency keys and chained versions', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    let nowMs = Date.parse('2026-12-29T05:00:00.000Z');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const gpsRepo = new LocalGpsPointRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const api = new RecordingSyncApi();
      const service = new ActivitySyncService(queueRepo, repo, gpsRepo, indoorRepo, api, {
        nowMs: () => nowMs,
        random: () => 0.5,
      });
      const coordinator = new SyncCoordinator(queueRepo, service, () => USER_A, () => nowMs);

      const act = await createCompleted(repo, USER_A, '33333333-3333-4333-8333-333333333333');
      const createJob = await queueRepo.getLatestJobForActivity(USER_A, act.id);

      // Pass 1: create succeeds (serverVersion 1)
      const r1 = await coordinator.syncNow();
      expect(r1.syncedCount).toBe(1);
      expect(api.envelopeCalls[0]?.idempotencyKey).toBe(createJob!.opUuid);

      // Queue update with explicit notes: null and visibility
      const edited = await repo.updateActivity(USER_A, act.id, {
        expectedVersion: act.version,
        title: 'Edited Run',
        notes: null,
        visibility: 'only_me',
      });
      const updateJob = await queueRepo.getLatestUpdateJobForActivity(USER_A, act.id);

      // First PATCH attempt times out; second attempt MUST reuse the exact same op_uuid!
      let patchAttempt = 0;
      api.onUpdate = async (serverId, payload) => {
        patchAttempt += 1;
        if (patchAttempt === 1) {
          throw new ApiClientError(408, 'REQUEST_TIMEOUT', 'Timed out');
        }
        return {
          serverId,
          clientActivityId: act.clientActivityId,
          title: payload.title ?? '',
          notes: payload.notes ?? null,
          visibility: payload.visibility ?? 'followers_only',
          serverVersion: 2,
          deduplicated: true,
          updatedAtUtc: '2026-12-29T05:05:00.000Z',
        };
      };

      const r2 = await coordinator.syncNow();
      expect(r2.retryWaitCount).toBe(1);
      nowMs += 60_000;
      const r3 = await coordinator.syncNow();
      expect(r3.syncedCount).toBe(1);
      expect(api.updateCalls).toHaveLength(2);
      expect(api.updateCalls[0]?.idempotencyKey).toBe(updateJob!.opUuid);
      expect(api.updateCalls[1]?.idempotencyKey).toBe(updateJob!.opUuid);
      expect(api.updateCalls[1]?.payload).toEqual({
        expectedVersion: 1,
        title: 'Edited Run',
        notes: null,
        visibility: 'only_me',
      });

      // Delete after update uses advanced serverVersion = 2!
      await repo.softDeleteActivity(USER_A, act.id, edited.version);
      const deleteJob = await queueRepo.getLatestJobForActivity(USER_A, act.id);
      const r4 = await coordinator.syncNow();
      expect(r4.syncedCount).toBe(1);
      expect(api.deleteCalls[0]).toEqual({
        serverId: SERVER_ID_1,
        expectedVersion: 2,
        idempotencyKey: deleteJob!.opUuid,
      });
    } finally {
      await db.closeAsync();
    }
  });

  it('persists serverActivity snapshot on 409 VERSION_CONFLICT, confirms 410 on delete, and stops on account switch', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);
      const gpsRepo = new LocalGpsPointRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const api = new RecordingSyncApi();

      let activeUser: string | null = USER_A;
      const service = new ActivitySyncService(queueRepo, repo, gpsRepo, indoorRepo, api);
      const coordinator = new SyncCoordinator(queueRepo, service, () => activeUser);

      // Act 1 hits 409 VERSION_CONFLICT on update; Act 2 still syncs independently!
      const act1 = await createCompleted(repo, USER_A, '44444444-4444-4444-8444-444444444444');
      const act2 = await createCompleted(repo, USER_A, '55555555-5555-4555-8555-555555555555', 'Other Run');
      const c1 = await queueRepo.getLatestJobForActivity(USER_A, act1.id);
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: c1!.opUuid,
        activityId: act1.id,
        serverId: SERVER_ID_1,
        serverVersion: 1,
      });
      await repo.updateActivity(USER_A, act1.id, {
        expectedVersion: act1.version,
        title: 'Conflicting Local Title',
      });
      const upd1 = await queueRepo.getLatestUpdateJobForActivity(USER_A, act1.id);

      const snapshot = makeServerSnapshot(5);
      api.onEnvelope = async (payload) => ({
        serverId: SERVER_ID_2,
        clientActivityId: payload.clientActivityId,
        sportType: payload.sportType,
        engineType: payload.engineType,
        serverVersion: 1,
        processingStatus: 'ready',
        deduplicated: false,
        gpsSyncedPointCount: 0,
        updatedAtUtc: '2026-12-29T05:10:00.000Z',
      });
      api.onUpdate = async () => {
        throw new ApiClientError(409, 'VERSION_CONFLICT', 'Modified elsewhere', undefined, null, {
          currentVersion: 5,
          serverActivity: snapshot,
        });
      };

      const pass = await coordinator.syncNow();
      expect(pass.conflictCount).toBe(1);
      expect(pass.syncedCount).toBe(1);

      const conflictedJob = await queueRepo.getJobByOpUuid(USER_A, upd1!.opUuid);
      expect(conflictedJob?.state).toBe('conflict');
      expect(conflictedJob?.serverSnapshot).toEqual(snapshot);
      // Local edit preserved untouched!
      expect((await repo.getActivityById(USER_A, act1.id))?.title).toBe('Conflicting Local Title');
      expect((await repo.getActivityById(USER_A, act2.id))?.syncStatus).toBe('synced');

      // Delete hitting 410 ACTIVITY_DELETED confirms tombstone as synced
      const act3 = await createCompleted(repo, USER_A, '66666666-6666-4666-8666-666666666666');
      const c3 = await queueRepo.getLatestJobForActivity(USER_A, act3.id);
      await queueRepo.markSynced({
        userId: USER_A,
        opUuid: c3!.opUuid,
        activityId: act3.id,
        serverId: SERVER_ID_2,
        serverVersion: 2,
      });
      await repo.softDeleteActivity(USER_A, act3.id, act3.version);
      const del3 = await queueRepo.getLatestJobForActivity(USER_A, act3.id);
      api.onDelete = async () => {
        throw new ApiClientError(410, 'ACTIVITY_DELETED', 'Already deleted', undefined, null, {
          deletedAtUtc: '2026-12-29T05:20:00.000Z',
          serverVersion: 3,
        });
      };
      const delPass = await coordinator.syncNow();
      expect(delPass.syncedCount).toBe(1);
      expect((await queueRepo.getJobByOpUuid(USER_A, del3!.opUuid))?.state).toBe('synced');

      // Account switch mid-flight stops processing User A's jobs
      const act4 = await createCompleted(repo, USER_A, '77777777-7777-4777-8777-777777777777');
      const envCountBefore = api.envelopeCalls.length;
      activeUser = USER_B;
      const switchPass = await coordinator.syncNow();
      expect(switchPass.outcomes).toHaveLength(0);
      expect(api.envelopeCalls.length).toBe(envCountBefore);
      expect((await repo.getActivityById(USER_A, act4.id))?.syncStatus).toBe('pending');
    } finally {
      await db.closeAsync();
    }
  });
});
