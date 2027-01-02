import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

jest.mock('expo-sqlite', () => ({}));

import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { getSqliteMigrationVersion, runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const OP_CREATE = '22222222-2222-4222-8222-222222222222';
const SESSION_GPS = '33333333-3333-4333-8333-333333333333';
const SESSION_GYM = '44444444-4444-4444-8444-444444444444';
const SESSION_SWIM = '55555555-5555-4555-8555-555555555555';

describe('SQLite migration v7 (conflict resolution & sync metadata storage)', () => {
  it('upgrades a populated v6 database preserving activities, queue, GPS, Gym, and Swimming records', async () => {
    const tmpDir = mkdtempSync(path.join(tmpdir(), 'lft-strava-v7-'));
    const dbFile = path.join(tmpDir, 'test.db');
    let db = openNodeSqliteAdapter(dbFile);

    try {
      const v1ToV6 = ACTIVITY_SQLITE_MIGRATIONS.filter((m) => m.version <= 6);
      expect(await runSqliteMigrations(db, v1ToV6)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(await getSqliteMigrationVersion(db)).toBe(6);

      const activityRepo = new LocalActivityRepository(db);
      const indoorRepo = new LocalIndoorRepository(db);

      const run = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '66666666-6666-4666-8666-666666666666',
        sportType: 'running',
        title: 'Pre-v7 Run',
        startedAtUtc: '2026-12-28T05:00:00.000Z',
        status: 'completed',
      });
      const gym = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '77777777-7777-4777-8777-777777777777',
        sportType: 'gym',
        title: 'Pre-v7 Gym',
        startedAtUtc: '2026-12-28T06:00:00.000Z',
        status: 'completed',
      });
      const swim = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '88888888-8888-4888-8888-888888888888',
        sportType: 'swimming',
        title: 'Pre-v7 Swim',
        startedAtUtc: '2026-12-28T07:00:00.000Z',
        status: 'completed',
      });

      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, attempt_count, created_at_utc, updated_at_utc
         ) VALUES (?, ?, 'activity', ?, ?, 'create', ?, 'pending', 0, ?, ?)`,
        [
          OP_CREATE,
          USER_A,
          run.id,
          run.clientActivityId,
          JSON.stringify({ title: 'Pre-v7 Run' }),
          '2026-12-28T05:30:00.000Z',
          '2026-12-28T05:30:00.000Z',
        ],
      );

      await db.runAsync(
        `INSERT INTO local_gps_points (
           point_id, session_uuid, activity_id, segment_index, seq_no, lat, lng,
           recorded_at_utc, accepted
         ) VALUES (?, ?, ?, 0, 1, 12.9716, 77.5946, ?, 1)`,
        ['pt-1', SESSION_GPS, run.id, '2026-12-28T05:00:05.000Z'],
      );

      await indoorRepo.replaceGymWorkout(SESSION_GYM, gym.id, [
        {
          id: 'ex-1',
          exerciseCatalogId: 'bench_press',
          exerciseName: 'Bench Press',
          category: 'Chest',
          exerciseOrder: 1,
          restSeconds: 90,
          notes: null,
          sets: [
            {
              id: 'set-1',
              setOrder: 1,
              reps: 8,
              weightKg: 60,
              weightUnit: 'kg',
              isBodyweight: false,
              completed: true,
              notes: null,
              recordedAtUtc: '2026-12-28T06:05:00.000Z',
            },
          ],
        },
      ]);

      await indoorRepo.upsertSwimSession(SESSION_SWIM, swim.id, 25, 'm', 'live_timer');
      await indoorRepo.appendSwimLap(SESSION_SWIM, swim.id, {
        id: 'lap-1',
        lapNumber: 1,
        lapDurationSeconds: 28,
        recordedAtUtc: '2026-12-28T07:00:28.000Z',
      });

      // Upgrade to v7, v8, and v9 and reopen database file to confirm durability & idempotency
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([7, 8, 9]);
      expect(await getSqliteMigrationVersion(db)).toBe(9);
      await db.closeAsync();

      db = openNodeSqliteAdapter(dbFile);
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([]);
      expect(await getSqliteMigrationVersion(db)).toBe(9);

      const postActivities = await db.getAllAsync<{
        id: string;
        base_server_snapshot_json: string | null;
        last_synced_at_utc: string | null;
        deleted_source: string | null;
      }>(`SELECT id, base_server_snapshot_json, last_synced_at_utc, deleted_source FROM local_activities WHERE user_id = ?`, [USER_A]);
      expect(postActivities).toHaveLength(3);
      for (const row of postActivities) {
        expect(row.base_server_snapshot_json).toBeNull();
        expect(row.last_synced_at_utc).toBeNull();
        expect(row.deleted_source).toBeNull();
      }

      const queueRow = await db.getFirstAsync<{ op_uuid: string }>(
        `SELECT op_uuid FROM sync_queue WHERE user_id = ? AND op_uuid = ?`,
        [USER_A, OP_CREATE],
      );
      expect(queueRow?.op_uuid).toBe(OP_CREATE);

      const gpsCount = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_gps_points WHERE activity_id = ?`,
        [run.id],
      );
      expect(Number(gpsCount?.cnt)).toBe(1);

      const gymCount = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_gym_sets WHERE activity_id = ?`,
        [gym.id],
      );
      expect(Number(gymCount?.cnt)).toBe(1);

      const swimCount = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_swim_laps WHERE activity_id = ?`,
        [swim.id],
      );
      expect(Number(swimCount?.cnt)).toBe(1);

      const fkIssues = await db.getAllAsync<Record<string, unknown>>('PRAGMA foreign_key_check');
      expect(fkIssues).toHaveLength(0);
    } finally {
      await db.closeAsync();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces CHECK constraints, partial unique open/resolving conflict index, and FK restrict behavior', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const run = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '99999999-9999-4999-8999-999999999999',
        sportType: 'running',
        title: 'Constraint Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });

      // Invalid deleted_source rejected
      await expect(
        db.runAsync(`UPDATE local_activities SET deleted_source = 'unknown' WHERE id = ?`, [run.id]),
      ).rejects.toThrow(/CHECK constraint failed/);

      // sync_metadata composite PK enforced
      await db.runAsync(
        `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc) VALUES (?, 'cursor', 'c1', '2026-12-29T05:00:00.000Z')`,
        [USER_A],
      );
      await expect(
        db.runAsync(
          `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc) VALUES (?, 'cursor', 'c2', '2026-12-29T05:01:00.000Z')`,
          [USER_A],
        ),
      ).rejects.toThrow(/UNIQUE constraint failed|PRIMARY KEY constraint failed/);

      // First open conflict succeeds
      await db.runAsync(
        `INSERT INTO activity_conflicts (
           id, user_id, activity_id, conflict_type, status, local_snapshot_json,
           created_at_utc, updated_at_utc
         ) VALUES ('c1', ?, ?, 'version_conflict', 'open', '{}', '2026-12-29T05:00:00.000Z', '2026-12-29T05:00:00.000Z')`,
        [USER_A, run.id],
      );

      // Second open OR resolving conflict for same (user_id, activity_id) rejected
      await expect(
        db.runAsync(
          `INSERT INTO activity_conflicts (
             id, user_id, activity_id, conflict_type, status, local_snapshot_json,
             created_at_utc, updated_at_utc
           ) VALUES ('c2', ?, ?, 'concurrent_update', 'resolving', '{}', '2026-12-29T05:01:00.000Z', '2026-12-29T05:01:00.000Z')`,
          [USER_A, run.id],
        ),
      ).rejects.toThrow(/UNIQUE constraint failed/);

      // Deleting parent activity with an open conflict is RESTRICTED (never silently drops conflict/tombstone)
      await expect(
        db.runAsync(`DELETE FROM local_activities WHERE id = ?`, [run.id]),
      ).rejects.toThrow(/FOREIGN KEY constraint failed/);

      // Once resolved, another conflict row may be inserted cleanly
      await db.runAsync(
        `UPDATE activity_conflicts SET status = 'resolved', resolved_at_utc = '2026-12-29T05:02:00.000Z' WHERE id = 'c1'`,
      );
      await db.runAsync(
        `INSERT INTO activity_conflicts (
           id, user_id, activity_id, conflict_type, status, local_snapshot_json,
           created_at_utc, updated_at_utc
         ) VALUES ('c3', ?, ?, 'activity_deleted', 'open', '{}', '2026-12-29T05:03:00.000Z', '2026-12-29T05:03:00.000Z')`,
        [USER_A, run.id],
      );
    } finally {
      await db.closeAsync();
    }
  });
});
