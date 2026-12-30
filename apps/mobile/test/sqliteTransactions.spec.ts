import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const mockOpenDatabaseAsync = jest.fn();
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: (...args: unknown[]) => mockOpenDatabaseAsync(...args),
}));

import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { openLocalDatabase, runSqliteMigrations } from '../src/services/storage/sqlite';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('SQLite serialized transactions & nested-transaction regression tests', () => {
  it('reproduces the exact raw expo-sqlite error when unserialized concurrent transactions collide', async () => {
    const rawDb = openNodeSqliteAdapter(':memory:', { rawUnserializedTransactions: true });
    try {
      await rawDb.execAsync('CREATE TABLE items (id TEXT PRIMARY KEY);');

      await expect(
        Promise.all([
          rawDb.withTransactionAsync(async (tx) => {
            await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['a']);
            // Yield across a microtask just like async expo-sqlite bridge calls do.
            await Promise.resolve();
            await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['b']);
          }),
          rawDb.withTransactionAsync(async (tx) => {
            await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['c']);
          }),
        ]),
      ).rejects.toThrow(/cannot start a transaction within a transaction/i);
    } finally {
      await rawDb.closeAsync();
    }
  });

  it('serializes concurrent top-level transactions and isolates rollbacks between callers', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await db.execAsync('CREATE TABLE items (id TEXT PRIMARY KEY);');

      const results = await Promise.allSettled([
        db.withTransactionAsync(async (tx) => {
          await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['ok-1']);
          await new Promise((r) => setTimeout(r, 15));
          await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['ok-2']);
          return 'first-committed';
        }),
        db.withTransactionAsync(async (tx) => {
          await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['fail-row']);
          throw new Error('simulated failure');
        }),
        db.withTransactionAsync(async (tx) => {
          await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['ok-3']);
          return 'third-committed';
        }),
      ]);

      expect(results[0]).toEqual({ status: 'fulfilled', value: 'first-committed' });
      expect(results[1]?.status).toBe('rejected');
      expect(results[2]).toEqual({ status: 'fulfilled', value: 'third-committed' });

      const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM items ORDER BY id ASC');
      // Failing caller rolled back ONLY its own row; concurrent callers both committed cleanly!
      expect(rows.map((r) => r.id)).toEqual(['ok-1', 'ok-2', 'ok-3']);
    } finally {
      await db.closeAsync();
    }
  });

  it('supports nested transactions via SAVEPOINT on scoped tx without breaking outer commit', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await db.execAsync('CREATE TABLE items (id TEXT PRIMARY KEY);');

      await db.withTransactionAsync(async (tx) => {
        await tx.runAsync('INSERT INTO items (id) VALUES (?)', ['outer-1']);

        // Inner savepoint fails and rolls back only itself
        await expect(
          tx.withTransactionAsync(async (innerTx) => {
            await innerTx.runAsync('INSERT INTO items (id) VALUES (?)', ['inner-rollback']);
            throw new Error('inner abort');
          }),
        ).rejects.toThrow('inner abort');

        // Second inner savepoint succeeds
        await tx.withTransactionAsync(async (innerTx) => {
          await innerTx.runAsync('INSERT INTO items (id) VALUES (?)', ['inner-commit']);
        });
      });

      const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM items ORDER BY id ASC');
      expect(rows.map((r) => r.id)).toEqual(['inner-commit', 'outer-1']);
    } finally {
      await db.closeAsync();
    }
  });

  it('handles simultaneous recovery, queue claims, GPS batch writes, and indoor writes safely', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lft-strava-tx-'));
    const dbFile = path.join(dir, 'tx.db');

    const db = openNodeSqliteAdapter(dbFile);
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);

    const activityRepo = new LocalActivityRepository(db);
    const gpsRepo = new LocalGpsPointRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    const queueRepo = new SyncQueueRepository(db);

    try {
      // Seed outdoor GPS, gym, and swimming activities
      const run = await activityRepo.createActivity({
        userId: 'tx-user',
        clientActivityId: 'tx-cli-run',
        sportType: 'running',
        title: 'Concurrent Run',
        startedAtUtc: '2026-12-27T05:00:00.000Z',
      });
      await activityRepo.transitionStatus('tx-user', run.id, 'in_progress', run.version);
      await activityRepo.completeActivity('tx-user', run.id, {
        expectedVersion: run.version + 1,
        endedAtUtc: '2026-12-27T05:20:00.000Z',
        durationSeconds: 1200,
        distanceMeters: 4000,
      });

      const gym = await activityRepo.createActivity({
        userId: 'tx-user',
        clientActivityId: 'tx-cli-gym',
        sportType: 'gym',
        title: 'Concurrent Gym',
        startedAtUtc: '2026-12-27T06:00:00.000Z',
      });
      await activityRepo.transitionStatus('tx-user', gym.id, 'in_progress', gym.version);
      await activityRepo.completeActivity('tx-user', gym.id, {
        expectedVersion: gym.version + 1,
        endedAtUtc: '2026-12-27T06:40:00.000Z',
        durationSeconds: 2400,
        distanceMeters: 0,
      });

      const swim = await activityRepo.createActivity({
        userId: 'tx-user',
        clientActivityId: 'tx-cli-swim',
        sportType: 'swimming',
        title: 'Concurrent Swim',
        startedAtUtc: '2026-12-27T07:00:00.000Z',
      });
      await activityRepo.transitionStatus('tx-user', swim.id, 'in_progress', swim.version);
      await activityRepo.completeActivity('tx-user', swim.id, {
        expectedVersion: swim.version + 1,
        endedAtUtc: '2026-12-27T07:15:00.000Z',
        durationSeconds: 900,
        distanceMeters: 500,
        metadata: { poolLengthValue: 25, poolLengthUnit: 'm', lapCount: 1 },
      });

      // Simulate overlapping startup recovery + sync queue writes + GPS batch + Gym + Swim writes
      await Promise.all([
        activityRepo.recoverInterruptedState('tx-user'),
        queueRepo.resetInterruptedUploads('tx-user'),
        queueRepo.resetInterruptedUploads('tx-user'),
        gpsRepo.insertBatch([
          {
            pointId: 'tx-gp-1',
            sessionUuid: 'tx-s-run',
            activityId: run.id,
            segmentIndex: 0,
            sequenceNo: 1,
            latitude: 12.9716,
            longitude: 77.5946,
            altitudeMeters: 900,
            horizontalAccuracyMeters: 5,
            verticalAccuracyMeters: null,
            speedMps: 3.3,
            headingDeg: 0,
            recordedAtUtc: '2026-12-27T05:01:00.000Z',
            isMocked: false,
            gapAfter: false,
            accepted: true,
            rejectionReason: null,
          },
        ]),
        indoorRepo.replaceGymWorkout('tx-s-gym', gym.id, [
          {
            id: 'tx-ex-1',
            exerciseCatalogId: 'squats',
            exerciseName: 'Squats',
            category: 'Legs',
            exerciseOrder: 1,
            restSeconds: 90,
            notes: null,
            sets: [
              {
                id: 'tx-set-1',
                setOrder: 1,
                reps: 10,
                weightKg: 80,
                weightUnit: 'kg',
                isBodyweight: false,
                completed: true,
                notes: null,
                recordedAtUtc: '2026-12-27T06:10:00.000Z',
              },
            ],
          },
        ]),
        indoorRepo.upsertSwimSession('tx-s-swim', swim.id, 25, 'm'),
      ]);

      // Simulate repeated recovery pass after completion
      const runJob = await queueRepo.getLatestJobForActivity('tx-user', run.id);
      expect(runJob?.state).toBe('pending');
      const claimed = await queueRepo.claimJob('tx-user', runJob!.opUuid);
      expect(claimed?.state).toBe('uploading');

      // Second overlapping claim returns null instead of crashing or double-claiming
      expect(await queueRepo.claimJob('tx-user', runJob!.opUuid)).toBeNull();

      // Recovery after crash restores stuck uploading row back to pending
      await queueRepo.resetInterruptedUploads('tx-user');
      expect((await queueRepo.getLatestJobForActivity('tx-user', run.id))?.state).toBe('pending');

      await db.closeAsync();

      // Reopen on disk and confirm all activities, GPS, Gym, Swim & pending queue survived
      const reopened = openNodeSqliteAdapter(dbFile);
      try {
        const acts = await new LocalActivityRepository(reopened).listActivities('tx-user');
        expect(acts).toHaveLength(3);
        expect(acts.every((a) => a.syncStatus === 'pending')).toBe(true);
        expect(await new LocalGpsPointRepository(reopened).listByActivity(run.id)).toHaveLength(1);
        expect(
          await new LocalIndoorRepository(reopened).loadGymWorkoutByActivity(gym.id),
        ).toHaveLength(1);
        expect(
          (await new LocalIndoorRepository(reopened).loadSwimSessionByActivity(swim.id))
            ?.poolLengthValue,
        ).toBe(25);
        expect((await new SyncQueueRepository(reopened).getSummary('tx-user')).pending).toBe(3);
      } finally {
        await reopened.closeAsync();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reuses a single-flight serialized adapter across concurrent openLocalDatabase() calls', async () => {
    const raw = openNodeSqliteAdapter(':memory:', { rawUnserializedTransactions: true });
    mockOpenDatabaseAsync.mockReset();
    mockOpenDatabaseAsync.mockImplementation(async () => {
      // Simulate async native bridge open delay where PreferencesProvider and ActivityDataProvider race.
      await new Promise((r) => setTimeout(r, 10));
      return {
        execAsync: (sql: string) => raw.execAsync(sql),
        runAsync: (sql: string, params: readonly unknown[] = []) =>
          raw.runAsync(sql, params as never[]),
        getFirstAsync: (sql: string, params: readonly unknown[] = []) =>
          raw.getFirstAsync(sql, params as never[]),
        getAllAsync: (sql: string, params: readonly unknown[] = []) =>
          raw.getAllAsync(sql, params as never[]),
        closeAsync: () => raw.closeAsync(),
      };
    });

    const [a, b, c] = await Promise.all([
      openLocalDatabase('singleton_test.db'),
      openLocalDatabase('singleton_test.db'),
      openLocalDatabase('singleton_test.db'),
    ]);

    try {
      expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
      expect(a).toBe(b);
      expect(b).toBe(c);

      // Simultaneous transactions through all returned handles MUST serialize without nested BEGIN error.
      await Promise.all([
        a.withTransactionAsync(async (tx) => {
          await tx.runAsync(
            `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc)
             VALUES ('u1', 'k1', 'v1', '2026-12-30T00:00:00.000Z')`,
          );
          await new Promise((r) => setTimeout(r, 10));
        }),
        b.withTransactionAsync(async (tx) => {
          await tx.runAsync(
            `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc)
             VALUES ('u1', 'k2', 'v2', '2026-12-30T00:00:00.000Z')`,
          );
        }),
      ]);

      const rows = await c.getAllAsync<{ meta_key: string }>(
        'SELECT meta_key FROM sync_metadata ORDER BY meta_key ASC',
      );
      expect(rows.map((r) => r.meta_key)).toEqual(['k1', 'k2']);
    } finally {
      await a.closeAsync();
    }
  });
});
