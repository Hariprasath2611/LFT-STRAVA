import type {
  ActivityDetailsResponse,
  CanonicalActivityResponse,
  ListActivitiesResponse,
} from '@lft-strava/shared';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock('expo-sqlite', () => ({}));

import { ApiClientError } from '../src/services/api/authApi';
import { ConflictNotFoundError, ConflictRepository } from '../src/services/storage/conflictRepository';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { SyncMetadataRepository } from '../src/services/storage/syncMetadataRepository';
import { ActivityDetailHydrationService } from '../src/services/sync/activityDetailHydrationService';
import { ActivityPullSyncService } from '../src/services/sync/activityPullSyncService';
import type { ActivitySyncApi } from '../src/services/sync/activitySyncApi';
import { ActivitySyncService } from '../src/services/sync/activitySyncService';
import { ConflictResolutionService } from '../src/services/sync/conflictResolutionService';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SERVER_ID_1 = '33333333-3333-4333-8333-333333333333';
const CLIENT_ID_1 = '44444444-4444-4444-8444-444444444444';

function makeServerItem(
  overrides: Partial<CanonicalActivityResponse> = {},
): CanonicalActivityResponse {
  return {
    serverId: SERVER_ID_1,
    clientActivityId: CLIENT_ID_1,
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Morning Run',
    notes: 'Base note',
    startedAtUtc: '2026-12-29T05:00:00.000Z',
    endedAtUtc: '2026-12-29T05:30:00.000Z',
    localTimezone: 'Asia/Kolkata',
    elapsedSeconds: 1800,
    movingSeconds: 1750,
    distanceMeters: 5000,
    elevationGainMeters: 45,
    visibility: 'followers_only',
    processingStatus: 'ready',
    version: 2,
    deletedAtUtc: null,
    updatedAtUtc: '2026-12-29T06:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 4.3: Delta Pull Reconciliation, Conflict Resolution Engine & Detail Hydration', () => {
  it('fixes BUG-01: confirms delete tombstone on 410 even when serverId came from queue payload', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const gpsRepo = new LocalGpsPointRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);
      const conflictRepo = new ConflictRepository(db);

      const act = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: CLIENT_ID_1,
        sportType: 'running',
        title: 'Deleted Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'completed',
      });
      // Simulate activity row missing server_id while queued delete payload carries it
      const opUuid = '55555555-5555-4555-8555-555555555555';
      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, expected_server_version, attempt_count, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'delete', ?, 'pending', 2, 0, ?, ?)`,
        [
          opUuid,
          USER_A,
          act.id,
          act.clientActivityId,
          JSON.stringify({ serverId: SERVER_ID_1, expectedServerVersion: 2 }),
          '2026-12-29T06:00:00.000Z',
          '2026-12-29T06:00:00.000Z',
        ],
      );

      const api = {
        deleteActivity: jest.fn(async () => {
          throw new ApiClientError(410, 'ACTIVITY_DELETED', 'Already deleted', undefined, null, {
            serverId: SERVER_ID_1,
            clientActivityId: CLIENT_ID_1,
            deletedAtUtc: '2026-12-29T06:05:00.000Z',
            serverVersion: 3,
          });
        }),
      } as unknown as ActivitySyncApi;

      const service = new ActivitySyncService(queueRepo, activityRepo, gpsRepo, indoorRepo, api, {
        conflictRepo,
      });
      const job = (await queueRepo.getJobByOpUuid(USER_A, opUuid))!;
      const outcome = await service.processJob(USER_A, job);

      expect(outcome.outcome).toBe('synced');
      const updatedJob = await queueRepo.getJobByOpUuid(USER_A, opUuid);
      expect(updatedJob?.state).toBe('synced');
      const updatedAct = await activityRepo.getActivityById(USER_A, act.id, { includeDeleted: true });
      expect(updatedAct?.deletedSource).toBe('remote');
      expect(updatedAct?.serverVersion).toBe(3);
    } finally {
      await db.closeAsync();
    }
  });

  it('reconciles delta pull: imports new, updates clean, auto-merges disjoint, and opens conflicts on overlap/delete', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const conflictRepo = new ConflictRepository(db);
      const metaRepo = new SyncMetadataRepository(db);

      // 1. Clean local activity -> remote update applies cleanly
      const cleanAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        sportType: 'running',
        title: 'Old Title',
        notes: 'Old note',
        startedAtUtc: '2026-12-29T04:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, cleanAct.id, {
        snapshot: {
          serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
          clientActivityId: cleanAct.clientActivityId,
          sportType: 'running',
          engineType: 'outdoor_gps',
          title: 'Old Title',
          notes: 'Old note',
          visibility: 'followers_only',
          version: 1,
          updatedAtUtc: '2026-12-29T04:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
        syncedAtUtc: '2026-12-29T04:30:00.000Z',
      });
      await db.runAsync(`UPDATE local_activities SET sync_status = 'synced' WHERE id = ?`, [cleanAct.id]);

      // 2. Dirty local activity with disjoint edits (local cleared notes -> null, server changed title)
      const disjointAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        sportType: 'cycling',
        title: 'Original Ride',
        notes: 'Original note',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, disjointAct.id, {
        snapshot: {
          serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
          clientActivityId: disjointAct.clientActivityId,
          sportType: 'cycling',
          engineType: 'outdoor_gps',
          title: 'Original Ride',
          notes: 'Original note',
          visibility: 'followers_only',
          version: 1,
          updatedAtUtc: '2026-12-29T05:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
        syncedAtUtc: '2026-12-29T05:30:00.000Z',
      });
      await db.runAsync(`UPDATE local_activities SET sync_status = 'synced' WHERE id = ?`, [disjointAct.id]);
      await activityRepo.updateActivity(USER_A, disjointAct.id, {
        expectedVersion: disjointAct.version,
        notes: null,
      });

      // 3. Dirty local activity with overlapping title edit -> must open conflict
      const overlapAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
        sportType: 'walking',
        title: 'Base Walk',
        notes: 'Base note',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, overlapAct.id, {
        snapshot: {
          serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
          clientActivityId: overlapAct.clientActivityId,
          sportType: 'walking',
          engineType: 'outdoor_gps',
          title: 'Base Walk',
          notes: 'Base note',
          visibility: 'followers_only',
          version: 1,
          updatedAtUtc: '2026-12-29T06:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
        syncedAtUtc: '2026-12-29T06:30:00.000Z',
      });
      await db.runAsync(`UPDATE local_activities SET sync_status = 'synced' WHERE id = ?`, [overlapAct.id]);
      await activityRepo.updateActivity(USER_A, overlapAct.id, {
        expectedVersion: overlapAct.version,
        title: 'Local Walk Title',
      });

      // 4. Dirty local activity deleted on server -> remote_deletion_with_local_changes
      const deletedAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
        sportType: 'hiking',
        title: 'Local Hike Edit',
        startedAtUtc: '2026-12-29T07:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, deletedAct.id, {
        snapshot: {
          serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4',
          clientActivityId: deletedAct.clientActivityId,
          sportType: 'hiking',
          engineType: 'outdoor_gps',
          title: 'Original Hike',
          notes: null,
          visibility: 'followers_only',
          version: 1,
          updatedAtUtc: '2026-12-29T07:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
      });
      await db.runAsync(`UPDATE local_activities SET sync_status = 'synced' WHERE id = ?`, [deletedAct.id]);
      await activityRepo.updateActivity(USER_A, deletedAct.id, {
        expectedVersion: deletedAct.version,
        title: 'Local Hike Edit Saved',
      });

      const response: ListActivitiesResponse = {
        items: [
          makeServerItem({
            serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9',
            clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9',
            title: 'Brand New Remote Run',
            version: 1,
            updatedAtUtc: '2026-12-29T08:00:00.000Z',
          }),
          makeServerItem({
            serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
            clientActivityId: cleanAct.clientActivityId,
            title: 'Remote Updated Title',
            notes: 'Remote note',
            version: 2,
            updatedAtUtc: '2026-12-29T08:01:00.000Z',
          }),
          makeServerItem({
            serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
            clientActivityId: disjointAct.clientActivityId,
            sportType: 'cycling',
            title: 'Server Ride Title',
            notes: 'Original note',
            version: 2,
            updatedAtUtc: '2026-12-29T08:02:00.000Z',
          }),
          makeServerItem({
            serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
            clientActivityId: overlapAct.clientActivityId,
            sportType: 'walking',
            title: 'Server Walk Title',
            notes: 'Base note',
            version: 2,
            updatedAtUtc: '2026-12-29T08:03:00.000Z',
          }),
          makeServerItem({
            serverId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4',
            clientActivityId: deletedAct.clientActivityId,
            sportType: 'hiking',
            title: 'Original Hike',
            version: 2,
            deletedAtUtc: '2026-12-29T08:04:00.000Z',
            updatedAtUtc: '2026-12-29T08:04:00.000Z',
          }),
        ],
        nextCursor: null,
        hasMore: false,
        serverTimeUtc: '2026-12-29T08:05:00.000Z',
      };

      const api = { listActivities: jest.fn(async () => response) } as unknown as ActivitySyncApi;
      const pullService = new ActivityPullSyncService(db, api);
      const report = await pullService.pullDeltas(USER_A, () => USER_A);

      expect(report.importedCount).toBe(1);
      expect(report.updatedCount).toBe(1);
      expect(report.autoMergedCount).toBe(1);
      expect(report.conflictsOpened).toBe(2);
      expect(await metaRepo.getActivitiesDeltaWatermark(USER_A)).toBe('2026-12-29T08:04:00.000Z');

      // Check clean update
      const postClean = await activityRepo.getActivityById(USER_A, cleanAct.id);
      expect(postClean?.title).toBe('Remote Updated Title');
      expect(postClean?.serverVersion).toBe(2);

      // Check disjoint auto-merge (keeps local notes=null AND takes server title!)
      const postDisjoint = await activityRepo.getActivityById(USER_A, disjointAct.id);
      expect(postDisjoint?.title).toBe('Server Ride Title');
      expect(postDisjoint?.notes).toBeNull();
      expect(postDisjoint?.serverVersion).toBe(2);
      const mergedQueueJob = await queueRepo.getLatestUpdateJobForActivity(USER_A, disjointAct.id);
      expect(mergedQueueJob?.expectedServerVersion).toBe(2);
      expect(mergedQueueJob?.payload).toEqual({ expectedServerVersion: 2, notes: null });

      // Check overlapping conflict preserved local title
      const postOverlap = await activityRepo.getActivityById(USER_A, overlapAct.id);
      expect(postOverlap?.title).toBe('Local Walk Title');
      expect(postOverlap?.syncStatus).toBe('conflict');
      const overlapConflict = await conflictRepo.getOpenConflictForActivity(USER_A, overlapAct.id);
      expect(overlapConflict?.conflictType).toBe('concurrent_update');
      expect(overlapConflict?.conflictingFields).toEqual(['title']);

      // Check remote delete conflict preserved local title
      const postDel = await activityRepo.getActivityById(USER_A, deletedAct.id);
      expect(postDel?.title).toBe('Local Hike Edit Saved');
      const delConflict = await conflictRepo.getOpenConflictForActivity(USER_A, deletedAct.id);
      expect(delConflict?.conflictType).toBe('remote_deletion_with_local_changes');
    } finally {
      await db.closeAsync();
    }
  });

  it('executes ConflictResolutionService actions preserving child GPS/Gym/Swim rows and cross-user isolation', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);
      const conflictRepo = new ConflictRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const resolver = new ConflictResolutionService(db);

      // Gym activity with sets + remote deletion conflict -> save_as_new must clone exercises & sets!
      const gymAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
        sportType: 'gym',
        title: 'Heavy Push Day',
        notes: 'New PR',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
        status: 'completed',
      });
      await indoorRepo.replaceGymWorkout('sess-gym-src', gymAct.id, [
        {
          id: 'ex-src',
          exerciseCatalogId: 'bench_press',
          exerciseName: 'Bench Press',
          category: 'Chest',
          exerciseOrder: 1,
          restSeconds: 90,
          notes: null,
          sets: [
            {
              id: 'set-src',
              setOrder: 1,
              reps: 5,
              weightKg: 100,
              weightUnit: 'kg',
              isBodyweight: false,
              completed: true,
              notes: 'Clean rep',
              recordedAtUtc: '2026-12-29T06:05:00.000Z',
            },
          ],
        },
      ]);

      const delConflict = await conflictRepo.createConflict({
        userId: USER_A,
        activityId: gymAct.id,
        conflictType: 'remote_deletion_with_local_changes',
        localSnapshot: {
          serverId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
          clientActivityId: gymAct.clientActivityId,
          sportType: 'gym',
          engineType: 'indoor_manual',
          title: gymAct.title,
          notes: gymAct.notes,
          visibility: gymAct.visibility,
          version: 1,
          updatedAtUtc: gymAct.updatedAtUtc,
          deleted: false,
          deletedAtUtc: null,
        },
        serverSnapshot: {
          serverId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
          clientActivityId: gymAct.clientActivityId,
          sportType: 'gym',
          engineType: 'indoor_manual',
          title: gymAct.title,
          notes: gymAct.notes,
          visibility: gymAct.visibility,
          version: 2,
          updatedAtUtc: '2026-12-29T07:00:00.000Z',
          deleted: true,
          deletedAtUtc: '2026-12-29T07:00:00.000Z',
        },
      });

      // Cross-user isolation: USER_B cannot resolve USER_A's conflict
      await expect(
        resolver.resolveConflict({
          activeUserId: USER_B,
          conflictId: delConflict.id,
          action: 'save_as_new',
        }),
      ).rejects.toThrow(ConflictNotFoundError);

      // save_as_new clones Gym workout + sets, queues fresh create, tombstones old row
      const savedNew = await resolver.resolveConflict({
        activeUserId: USER_A,
        conflictId: delConflict.id,
        action: 'save_as_new',
      });
      expect(savedNew.clonedActivityId).toBeDefined();
      expect(savedNew.queuedOpUuid).toBeDefined();
      expect(savedNew.conflict.status).toBe('resolved');

      const clonedExercises = await indoorRepo.loadGymWorkoutByActivity(savedNew.clonedActivityId!);
      expect(clonedExercises).toHaveLength(1);
      expect(clonedExercises[0]?.sets[0]?.weightKg).toBe(100);

      const oldGym = await activityRepo.getActivityById(USER_A, gymAct.id, { includeDeleted: true });
      expect(oldGym?.deletedSource).toBe('remote');

      const clonedJob = await queueRepo.getJobByOpUuid(USER_A, savedNew.queuedOpUuid!);
      expect(clonedJob?.opType).toBe('create');
      expect(clonedJob?.entityId).toBe(savedNew.clonedActivityId);
    } finally {
      await db.closeAsync();
    }
  });

  it('lazily hydrates second-device GPS details without overwriting existing local data', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const gpsRepo = new LocalGpsPointRepository(db);

      const remoteRun = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: CLIENT_ID_1,
        sportType: 'running',
        title: 'Remote Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, remoteRun.id, {
        snapshot: {
          serverId: SERVER_ID_1,
          clientActivityId: CLIENT_ID_1,
          sportType: 'running',
          engineType: 'outdoor_gps',
          title: 'Remote Run',
          notes: null,
          visibility: 'followers_only',
          version: 1,
          updatedAtUtc: '2026-12-29T05:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
      });

      const detailsPayload: ActivityDetailsResponse = {
        activityId: SERVER_ID_1,
        clientActivityId: CLIENT_ID_1,
        sportType: 'running',
        engineType: 'outdoor_gps',
        serverVersion: 1,
        gpsPoints: [
          {
            pointId: 'hyd-1',
            segmentIndex: 0,
            sequenceNo: 1,
            latitude: 12.9716,
            longitude: 77.5946,
            recordedAtUtc: '2026-12-29T05:00:05.000Z',
          },
          {
            pointId: 'hyd-2',
            segmentIndex: 0,
            sequenceNo: 2,
            latitude: 12.972,
            longitude: 77.595,
            recordedAtUtc: '2026-12-29T05:00:10.000Z',
          },
        ],
        updatedAtUtc: '2026-12-29T05:30:00.000Z',
      };
      const getDetailsMock = jest.fn(async () => detailsPayload);
      const api = { getActivityDetails: getDetailsMock } as unknown as ActivitySyncApi;
      const hydrator = new ActivityDetailHydrationService(db, api);

      // First call fetches and persists 2 GPS points
      const first = await hydrator.hydrateIfMissing(USER_A, remoteRun.id);
      expect(first).toEqual({ hydrated: true, source: 'fetched', persistedCount: 2 });
      expect(await gpsRepo.listByActivity(remoteRun.id)).toHaveLength(2);

      // Second call skips network fetch because local data is already present
      const second = await hydrator.hydrateIfMissing(USER_A, remoteRun.id);
      expect(second).toEqual({ hydrated: false, source: 'already_present', persistedCount: 2 });
      expect(getDetailsMock).toHaveBeenCalledTimes(1);
    } finally {
      await db.closeAsync();
    }
  });
});
