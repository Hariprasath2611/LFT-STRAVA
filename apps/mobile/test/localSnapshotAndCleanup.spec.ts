import {
  InvalidConflictSnapshotError,
  type ConflictServerSnapshot,
} from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import { ConflictRepository } from '../src/services/storage/conflictRepository';
import { purgeUserLocalData } from '../src/services/storage/localAccountCleanup';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SERVER_ID_A = '33333333-3333-4333-8333-333333333333';

function makeServerSnapshot(
  clientActivityId: string,
  overrides: Partial<ConflictServerSnapshot> = {},
): ConflictServerSnapshot {
  return {
    serverId: SERVER_ID_A,
    clientActivityId,
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Server Title',
    notes: 'Server note',
    visibility: 'followers_only',
    version: 2,
    updatedAtUtc: '2026-12-29T06:00:00.000Z',
    deleted: false,
    deletedAtUtc: null,
    ...overrides,
  };
}

describe('LocalActivityRepository snapshot support & account-scoped cleanup', () => {
  it('persists base_server_snapshot_json and last_synced_at_utc without overwriting pending local edits', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);

      const created = await repo.createActivity({
        userId: USER_A,
        clientActivityId: '44444444-4444-4444-8444-444444444444',
        sportType: 'running',
        title: 'Local Draft Edit',
        notes: 'Keep my local note',
        visibility: 'only_me',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });

      const ackSnapshot = makeServerSnapshot(created.clientActivityId, {
        title: 'Server Canonical Title',
        notes: 'Older server note',
        visibility: 'everyone',
        version: 3,
      });

      const updated = await repo.recordServerSyncAcknowledgement(USER_A, created.id, {
        snapshot: ackSnapshot,
        syncedAtUtc: '2026-12-29T06:01:00.000Z',
      });

      // Local editable metadata stays untouched while base snapshot & timestamp persist
      expect(updated.title).toBe('Local Draft Edit');
      expect(updated.notes).toBe('Keep my local note');
      expect(updated.visibility).toBe('only_me');
      expect(updated.serverId).toBe(SERVER_ID_A);
      expect(updated.serverVersion).toBe(3);
      expect(updated.lastSyncedAtUtc).toBe('2026-12-29T06:01:00.000Z');
      expect(updated.baseServerSnapshot).toEqual(ackSnapshot);

      // Invalid snapshot rejected
      await expect(
        repo.recordServerSyncAcknowledgement(USER_A, created.id, {
          snapshot: makeServerSnapshot(created.clientActivityId, { serverId: null }),
        }),
      ).rejects.toThrow(InvalidConflictSnapshotError);
    } finally {
      await db.closeAsync();
    }
  });

  it('tracks local vs remote deletion source accurately', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);

      const localDelAct = await repo.createActivity({
        userId: USER_A,
        clientActivityId: '55555555-5555-4555-8555-555555555555',
        sportType: 'walking',
        title: 'Local Delete Walk',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });
      const deletedLocal = await repo.softDeleteActivity(
        USER_A,
        localDelAct.id,
        localDelAct.version,
      );
      expect(deletedLocal.deletedSource).toBe('local');
      expect(deletedLocal.deletedAtUtc).not.toBeNull();

      const remoteDelAct = await repo.createActivity({
        userId: USER_A,
        clientActivityId: '66666666-6666-4666-8666-666666666666',
        sportType: 'cycling',
        title: 'Remote Delete Ride',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
      });
      const deletedRemote = await repo.markRemoteDeleted(USER_A, remoteDelAct.id, {
        deletedAtUtc: '2026-12-29T07:00:00.000Z',
        serverVersion: 4,
        syncedAtUtc: '2026-12-29T07:01:00.000Z',
      });
      expect(deletedRemote.deletedSource).toBe('remote');
      expect(deletedRemote.deletedAtUtc).toBe('2026-12-29T07:00:00.000Z');
      expect(deletedRemote.serverVersion).toBe(4);
      expect(deletedRemote.lastSyncedAtUtc).toBe('2026-12-29T07:01:00.000Z');
      expect(deletedRemote.syncStatus).toBe('synced');
    } finally {
      await db.closeAsync();
    }
  });

  it('purges every local table strictly for the deleted user without touching another user', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);
      const conflictRepo = new ConflictRepository(db);

      // Populate USER_A: completed run + GPS, gym + sets, swim + laps, active session + draft,
      // sync_queue, sync_metadata, and an OPEN activity_conflict (FK RESTRICT).
      const runA = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        sportType: 'running',
        title: 'User A Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'in_progress',
      });
      await db.runAsync(
        `INSERT INTO local_gps_points (point_id, session_uuid, activity_id, segment_index, seq_no, lat, lng, recorded_at_utc, accepted)
         VALUES ('pt-a', 'sess-gps-a', ?, 0, 1, 12.97, 77.59, '2026-12-29T05:00:05.000Z', 1)`,
        [runA.id],
      );
      await activityRepo.completeActivity(USER_A, runA.id, {
        expectedVersion: runA.version,
        endedAtUtc: '2026-12-29T05:30:00.000Z',
        durationSeconds: 1800,
      });

      const gymA = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        sportType: 'gym',
        title: 'User A Gym',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
        status: 'completed',
      });
      await indoorRepo.replaceGymWorkout('sess-gym-a', gymA.id, [
        {
          id: 'ex-a',
          exerciseCatalogId: 'squat',
          exerciseName: 'Squat',
          category: 'Legs',
          exerciseOrder: 1,
          restSeconds: 120,
          notes: null,
          sets: [
            {
              id: 'set-a',
              setOrder: 1,
              reps: 5,
              weightKg: 100,
              weightUnit: 'kg',
              isBodyweight: false,
              completed: true,
              notes: null,
              recordedAtUtc: '2026-12-29T06:05:00.000Z',
            },
          ],
        },
      ]);

      const swimA = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
        sportType: 'swimming',
        title: 'User A Swim',
        startedAtUtc: '2026-12-29T07:00:00.000Z',
        status: 'completed',
      });
      await indoorRepo.upsertSwimSession('sess-swim-a', swimA.id, 25, 'm', 'live_timer');
      await indoorRepo.appendSwimLap('sess-swim-a', swimA.id, {
        id: 'lap-a',
        lapNumber: 1,
        lapDurationSeconds: 30,
        recordedAtUtc: '2026-12-29T07:00:30.000Z',
      });

      await activityRepo.saveActiveSession({
        sessionUuid: 'sess-active-a',
        userId: USER_A,
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
        activityId: null,
        sportType: 'gym',
        engineType: 'indoor_manual',
        status: 'paused',
        startedAtUtc: '2026-12-29T08:00:00.000Z',
        localTimezone: 'UTC',
        elapsedSeconds: 300,
        pausedSeconds: 20,
        lastHeartbeatUtc: '2026-12-29T08:05:00.000Z',
        draft: {},
      });
      await indoorRepo.saveDraftPayload('sess-active-a', 'gym', { draft: true });

      await db.runAsync(
        `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc)
         VALUES (?, 'delta_cursor', 'cursor-a', '2026-12-29T08:05:00.000Z')`,
        [USER_A],
      );

      await conflictRepo.createConflict({
        userId: USER_A,
        activityId: runA.id,
        conflictType: 'version_conflict',
        localSnapshot: makeServerSnapshot(runA.clientActivityId, { title: 'User A Run' }),
      });

      // Populate USER_B records that MUST remain completely intact
      const runB = await activityRepo.createActivity({
        userId: USER_B,
        clientActivityId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        sportType: 'running',
        title: 'User B Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'completed',
      });
      await db.runAsync(
        `INSERT INTO local_gps_points (point_id, session_uuid, activity_id, segment_index, seq_no, lat, lng, recorded_at_utc, accepted)
         VALUES ('pt-b', 'sess-gps-b', ?, 0, 1, 13.0, 77.6, '2026-12-29T05:00:05.000Z', 1)`,
        [runB.id],
      );
      await db.runAsync(
        `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc)
         VALUES (?, 'delta_cursor', 'cursor-b', '2026-12-29T08:05:00.000Z')`,
        [USER_B],
      );
      await conflictRepo.createConflict({
        userId: USER_B,
        activityId: runB.id,
        conflictType: 'version_conflict',
        localSnapshot: makeServerSnapshot(runB.clientActivityId, { title: 'User B Run' }),
      });

      const report = await purgeUserLocalData(db, USER_A);
      expect(report.activitiesDeleted).toBe(3);
      expect(report.activityConflictsDeleted).toBe(1);
      expect(report.syncMetadataDeleted).toBe(1);
      expect(report.indoorDraftsDeleted).toBe(1);
      expect(report.gpsPointsDeleted).toBe(1);
      expect(report.gymExercisesDeleted).toBe(1);
      expect(report.gymSetsDeleted).toBe(1);
      expect(report.swimSessionsDeleted).toBe(1);
      expect(report.swimLapsDeleted).toBe(1);
      expect(report.activeSessionsDeleted).toBe(1);

      // USER_A completely empty
      expect(await activityRepo.listActivities(USER_A, { includeDeleted: true })).toHaveLength(0);
      expect(await conflictRepo.listConflicts(USER_A)).toHaveLength(0);

      // USER_B completely untouched
      expect(await activityRepo.listActivities(USER_B)).toHaveLength(1);
      expect(await conflictRepo.listConflicts(USER_B)).toHaveLength(1);
      const bGps = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_gps_points WHERE activity_id = ?`,
        [runB.id],
      );
      expect(Number(bGps?.cnt)).toBe(1);
      const bMeta = await db.getFirstAsync<{ meta_value: string }>(
        `SELECT meta_value FROM sync_metadata WHERE user_id = ? AND meta_key = 'delta_cursor'`,
        [USER_B],
      );
      expect(bMeta?.meta_value).toBe('cursor-b');
    } finally {
      await db.closeAsync();
    }
  });
});
