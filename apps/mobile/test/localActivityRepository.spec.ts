import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ALL_ACTIVITIES, InvalidActivityTransitionError } from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import {
  ActivityVersionConflictError,
  DuplicateClientActivityError,
  InvalidSyncConfirmationError,
  LocalActivityRepository,
} from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { getSqliteMigrationVersion, runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('Real SQLite activity migrations, repository, sync queue & restart recovery', () => {
  it('runs versioned migrations idempotently and enforces SQLite CHECK constraints', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      expect(await getSqliteMigrationVersion(db)).toBe(0);
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await getSqliteMigrationVersion(db)).toBe(9);
      // Re-running is a no-op
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([]);

      // Raw SQL CHECK constraint rejects mismatched sport <-> engine (e.g. gym on outdoor_gps)
      await expect(
        db.runAsync(
          `INSERT INTO local_activities (
             id, user_id, client_activity_id, sport_type, engine_type, status,
             title, started_at_utc, local_date, created_at_utc, updated_at_utc
           ) VALUES ('a1', 'u1', 'c1', 'gym', 'outdoor_gps', 'created', 'Bad Gym', '2026-12-26T00:00:00Z', '2026-12-26', '2026-12-26T00:00:00Z', '2026-12-26T00:00:00Z')`,
        ),
      ).rejects.toThrow(/CHECK constraint failed/);
    } finally {
      await db.closeAsync();
    }
  });

  it('supports CRUD and history filtering across all six Hybrid MVP activity types with ownership isolation', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const repo = new LocalActivityRepository(db);

    try {
      let day = 20;
      for (const sport of ALL_ACTIVITIES) {
        const startIso = `2026-12-${String(day).padStart(2, '0')}T06:00:00.000Z`;
        await repo.createActivity({
          userId: 'user-a',
          clientActivityId: `client-${sport}`,
          sportType: sport,
          title: `Session ${sport}`,
          startedAtUtc: startIso,
          durationSeconds: 1800,
          distanceMeters: sport === 'gym' ? 0 : 5000,
        });
        day += 1;
      }

      // User A sees all 6
      expect(await repo.listActivities('user-a')).toHaveLength(6);
      // User B sees 0 (strict ownership isolation)
      expect(await repo.listActivities('user-b')).toHaveLength(0);
      expect(await repo.getActivityByClientId('user-b', 'client-running')).toBeNull();

      // Filter by sport, engine, and date range
      const outdoor = await repo.listActivities('user-a', { engineType: 'outdoor_gps' });
      expect(outdoor).toHaveLength(4);
      const indoor = await repo.listActivities('user-a', { engineType: 'indoor_manual' });
      expect(indoor).toHaveLength(2);
      const swimOnly = await repo.listActivities('user-a', { sportType: 'swimming' });
      expect(swimOnly).toHaveLength(1);
      const dateFiltered = await repo.listActivities('user-a', {
        dateFrom: '2026-12-22',
        dateTo: '2026-12-24',
      });
      expect(dateFiltered).toHaveLength(3);
    } finally {
      await db.closeAsync();
    }
  });

  it('rejects duplicate client_activity_id, invalid transitions, version conflicts, and unconfirmed synced status', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const repo = new LocalActivityRepository(db);

    try {
      const created = await repo.createActivity({
        userId: 'user-1',
        clientActivityId: 'dup-uuid-1',
        sportType: 'running',
        title: 'Morning run',
        startedAtUtc: '2026-12-26T06:00:00.000Z',
      });

      // Duplicate clientActivityId rejected
      await expect(
        repo.createActivity({
          userId: 'user-1',
          clientActivityId: 'dup-uuid-1',
          sportType: 'running',
          title: 'Duplicate run',
          startedAtUtc: '2026-12-26T06:05:00.000Z',
        }),
      ).rejects.toThrow(DuplicateClientActivityError);

      // Invalid direct jump created -> completed rejected
      await expect(
        repo.completeActivity('user-1', created.id, {
          expectedVersion: created.version,
          endedAtUtc: '2026-12-26T06:30:00.000Z',
          durationSeconds: 1800,
        }),
      ).rejects.toThrow(InvalidActivityTransitionError);

      // Transition created -> in_progress -> paused (verify paused !== completed)
      const running = await repo.transitionStatus('user-1', created.id, 'in_progress', 1);
      expect(running.status).toBe('in_progress');
      expect(running.version).toBe(2);

      // Optimistic concurrency conflict with stale version
      await expect(
        repo.updateActivity('user-1', created.id, { expectedVersion: 1, title: 'Stale' }),
      ).rejects.toThrow(ActivityVersionConflictError);

      const paused = await repo.transitionStatus('user-1', created.id, 'paused', 2);
      expect(paused.status).toBe('paused');
      expect((await repo.getSyncQueueSummary('user-1')).totalUnsynced).toBe(0);

      // Completing moves to pending & enqueues sync_queue create op atomically
      const completed = await repo.completeActivity('user-1', created.id, {
        expectedVersion: paused.version,
        endedAtUtc: '2026-12-26T06:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5200,
      });
      expect(completed.status).toBe('completed');
      expect(completed.syncStatus).toBe('pending');
      expect((await repo.getSyncQueueSummary('user-1')).pending).toBe(1);

      // Cannot mark synced without server confirmation
      await expect(repo.markSyncState('user-1', created.id, 'synced')).rejects.toThrow(
        InvalidSyncConfirmationError,
      );

      // Confirmed sync succeeds
      const synced = await repo.markSyncState('user-1', created.id, 'synced', {
        serverId: 'srv-123',
        serverVersion: 1,
      });
      expect(synced.syncStatus).toBe('synced');
      expect(synced.serverId).toBe('srv-123');

      // Soft-delete creates tombstone, hides from default list, and queues delete op
      await repo.softDeleteActivity('user-1', created.id, synced.version);
      expect(await repo.listActivities('user-1')).toHaveLength(0);
      const deletedRow = await repo.getActivityById('user-1', created.id, { includeDeleted: true });
      expect(deletedRow?.deletedAtUtc).not.toBeNull();
      const ops = await repo.listPendingSyncOps('user-1');
      expect(ops.some((op) => op.opType === 'delete')).toBe(true);
    } finally {
      await db.closeAsync();
    }
  });

  it('persists activities and recovers interrupted sessions/uploads across disk close & reopen', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'lft-strava-sqlite-'));
    const dbPath = path.join(tempDir, 'restart.db');

    try {
      // Session 1: write activity, mark upload in-flight, leave active session uncommitted
      const db1 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db1, ACTIVITY_SQLITE_MIGRATIONS);
      const repo1 = new LocalActivityRepository(db1);

      const act = await repo1.createActivity({
        userId: 'user-r',
        clientActivityId: 'restart-c1',
        sportType: 'hiking',
        title: 'Hill trek',
        startedAtUtc: '2026-12-26T05:00:00.000Z',
      });
      const started = await repo1.transitionStatus('user-r', act.id, 'in_progress', 1);
      const done = await repo1.completeActivity('user-r', act.id, {
        expectedVersion: started.version,
        endedAtUtc: '2026-12-26T06:00:00.000Z',
        durationSeconds: 3600,
        distanceMeters: 6400,
      });
      const ops = await repo1.listPendingSyncOps('user-r');
      await repo1.markSyncOpState('user-r', ops[0]!.opUuid, 'uploading');
      await repo1.markSyncState('user-r', done.id, 'uploading');

      await repo1.saveActiveSession({
        sessionUuid: 'sess-crash-1',
        userId: 'user-r',
        clientActivityId: 'active-c2',
        activityId: null,
        sportType: 'cycling',
        engineType: 'outdoor_gps',
        status: 'paused',
        startedAtUtc: '2026-12-26T07:00:00.000Z',
        localTimezone: 'UTC',
        elapsedSeconds: 900,
        pausedSeconds: 45,
        lastHeartbeatUtc: '2026-12-26T07:15:45.000Z',
        draft: {},
      });
      await db1.closeAsync();

      // Session 2: reopen SQLite file from disk (simulates cold app restart after kill)
      const db2 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db2, ACTIVITY_SQLITE_MIGRATIONS);
      const repo2 = new LocalActivityRepository(db2);

      const recovery = await repo2.recoverInterruptedState('user-r');
      expect(recovery.resetUploadCount).toBe(1);
      expect(recovery.interruptedSession?.sessionUuid).toBe('sess-crash-1');
      expect(recovery.interruptedSession?.status).toBe('paused');

      const reloaded = await repo2.getActivityById('user-r', act.id);
      expect(reloaded?.status).toBe('completed');
      expect(reloaded?.syncStatus).toBe('pending');
      expect(reloaded?.distanceMeters).toBe(6400);

      await db2.closeAsync();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
