import { DatabaseSync } from 'node:sqlite';
import {
  STANDARD_EXERCISE_CATALOG,
  type ExerciseCatalogItem,
} from '@lft-strava/shared';
import { buildActivityDetailViewModel } from '../src/features/activity/activityDetailsDomain';
import {
  filterStarterExercises,
  mergeExerciseCatalog,
} from '../src/features/indoor/exerciseCatalog';
import { IndoorManualEngine } from '../src/features/indoor/indoorManualEngine';
import { validateManualSwimInput } from '../src/features/indoor/swimmingDomain';
import { purgeUserLocalData } from '../src/services/storage/localAccountCleanup';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalCustomExerciseRepository } from '../src/services/storage/localCustomExerciseRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import {
  runSqliteMigrations,
  type SqliteExecutor,
} from '../src/services/storage/sqlite';
import { syncCustomExercises } from '../src/services/sync/customExerciseSync';
import { buildSwimDetailsPayload } from '../src/services/sync/syncPayloadBuilder';

jest.mock('expo-sqlite', () => ({}));

function createNodeSqliteExecutor(): SqliteExecutor {
  const native = new DatabaseSync(':memory:');
  native.exec('PRAGMA foreign_keys = ON;');

  const exec: SqliteExecutor = {
    async execAsync(sql: string) {
      native.exec(sql);
    },
    async runAsync(sql: string, params: readonly unknown[] = []) {
      const stmt = native.prepare(sql);
      const info = stmt.run(...(params as never[]));
      return {
        changes: Number(info.changes),
        lastInsertRowId: Number(info.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(sql: string, params: readonly unknown[] = []) {
      const stmt = native.prepare(sql);
      const row = stmt.get(...(params as never[]));
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: readonly unknown[] = []) {
      const stmt = native.prepare(sql);
      return stmt.all(...(params as never[])) as T[];
    },
    async withTransactionAsync<T>(fn: (tx: SqliteExecutor) => Promise<T>) {
      native.exec('BEGIN');
      try {
        const result = await fn(exec);
        native.exec('COMMIT');
        return result;
      } catch (err) {
        native.exec('ROLLBACK');
        throw err;
      }
    },
    async closeAsync() {
      native.close();
    },
  };
  return exec;
}

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EX_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EX_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SWIM_SESSION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('Phase 12.2 — Manual swim validation & engine', () => {
  it('validates laps and distance manual swim modes and rejects invalid inputs', () => {
    const byLaps = validateManualSwimInput({
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      distanceSource: 'laps',
      lapsInput: '40',
      minutesInput: '20',
      secondsInput: '0',
      title: 'Pool endurance',
    });
    expect(byLaps.lapCount).toBe(40);
    expect(byLaps.totalDistanceMeters).toBe(1000);
    expect(byLaps.durationSeconds).toBe(1200);
    expect(byLaps.averagePaceSecPer100m).toBe(120);

    const byDistYd = validateManualSwimInput({
      poolLengthValue: 25,
      poolLengthUnit: 'yd',
      distanceSource: 'distance',
      distanceInput: '1000',
      minutesInput: '18',
      secondsInput: '30',
    });
    expect(byDistYd.lapCount).toBe(0);
    expect(byDistYd.totalDistanceMeters).toBeCloseTo(914.4, 2);
    expect(byDistYd.durationSeconds).toBe(1110);

    // Invalid inputs rejected
    expect(() =>
      validateManualSwimInput({
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        distanceSource: 'laps',
        lapsInput: '-5',
        minutesInput: '20',
      }),
    ).toThrow();
    expect(() =>
      validateManualSwimInput({
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        distanceSource: 'distance',
        distanceInput: '0',
        minutesInput: '20',
      }),
    ).toThrow();
    expect(() =>
      validateManualSwimInput({
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        distanceSource: 'laps',
        lapsInput: '10',
        minutesInput: '75',
      }),
    ).toThrow();
    expect(() =>
      validateManualSwimInput({
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        distanceSource: 'laps',
        lapsInput: '10',
        secondsInput: '5',
      }),
    ).toThrow();
  });

  it('saves manual swim with entry_mode=manual, zero fabricated laps, idempotent retry, and honest sync/detail models', async () => {
    const db = createNodeSqliteExecutor();
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);

    const activityRepo = new LocalActivityRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    const engine = new IndoorManualEngine({
      userId: USER_A,
      activityRepo,
      indoorRepo,
    });

    const first = await engine.saveManualSwimSession(SWIM_SESSION_ID, {
      poolLengthValue: 50,
      poolLengthUnit: 'm',
      distanceSource: 'laps',
      lapsInput: '20',
      minutesInput: '22',
      secondsInput: '30',
      title: 'Manual 1km',
    });

    // Retry with same sessionUuid must NOT create a duplicate activity
    const retry = await engine.saveManualSwimSession(SWIM_SESSION_ID, {
      poolLengthValue: 50,
      poolLengthUnit: 'm',
      distanceSource: 'laps',
      lapsInput: '20',
      minutesInput: '22',
      secondsInput: '30',
      title: 'Manual 1km',
    });
    expect(retry.activityId).toBe(first.activityId);

    const allActivities = await activityRepo.listActivities(USER_A);
    expect(allActivities).toHaveLength(1);
    const saved = allActivities[0]!;
    expect(saved.status).toBe('completed');
    expect(saved.distanceMeters).toBe(1000);
    expect(saved.durationSeconds).toBe(1350);
    expect(saved.metadata.swimEntryMode).toBe('manual');
    expect(saved.metadata.lapCount).toBe(20);

    const session = await indoorRepo.loadSwimSessionByActivity(saved.id);
    expect(session?.entryMode).toBe('manual');
    expect(session?.laps).toHaveLength(0);

    const syncPayload = buildSwimDetailsPayload(saved, session);
    expect(syncPayload?.entryMode).toBe('manual');
    expect(syncPayload?.laps).toHaveLength(0);
    expect(syncPayload?.manualLapCount).toBe(20);
    expect(syncPayload?.manualDistanceMeters).toBe(1000);

    const detail = buildActivityDetailViewModel({
      activity: saved,
      swimSession: session,
    });
    expect(detail.kind).toBe('swimming');
    if (detail.kind === 'swimming') {
      expect(detail.entryMode).toBe('manual');
      expect(detail.recordedLapCount).toBe(20);
      expect(detail.laps).toHaveLength(0);
      expect(detail.summary?.totalDistanceMeters).toBe(1000);
    }

    await db.closeAsync();
  });
});

describe('Phase 12.2 — SQLite v9 custom exercises & offline sync', () => {
  it('upgrades cleanly from v8 to v9, enforces duplicates/isolation, and purges strictly per user', async () => {
    const db = createNodeSqliteExecutor();
    const v1To8 = ACTIVITY_SQLITE_MIGRATIONS.filter((m) => m.version <= 8);
    await runSqliteMigrations(db, v1To8);
    const appliedV9 = await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    expect(appliedV9).toEqual([9]);

    const repo = new LocalCustomExerciseRepository(db);
    const created = await repo.createLocal({
      id: EX_A,
      userId: USER_A,
      name: '  Bulgarian   Split Squat  ',
      category: 'Legs',
      equipmentType: 'dumbbell',
    });
    expect(created.name).toBe('Bulgarian Split Squat');
    expect(created.dirty).toBe(true);
    expect(created.syncStatus).toBe('pending');

    // Duplicate & standard collisions rejected
    await expect(
      repo.createLocal({
        id: EX_B,
        userId: USER_A,
        name: 'bulgarian split squat',
        category: 'Legs',
        equipmentType: 'barbell',
      }),
    ).rejects.toThrow();
    await expect(
      repo.createLocal({
        id: EX_B,
        userId: USER_A,
        name: 'Bench Press',
        category: 'Chest',
        equipmentType: 'barbell',
      }),
    ).rejects.toThrow();

    // User isolation
    expect(await repo.listByUser(USER_B)).toHaveLength(0);

    // Merged catalog retains all 16 standard exercises + custom exercise
    const merged = mergeExerciseCatalog(await repo.listByUser(USER_A));
    expect(merged.length).toBe(STANDARD_EXERCISE_CATALOG.length + 1);
    const filtered = filterStarterExercises('Legs', 'bulgarian', merged);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.isCustom).toBe(true);

    // Cleanup removes strictly USER_A rows
    const cleanup = await purgeUserLocalData(db, USER_A);
    expect(cleanup.customExercisesDeleted).toBe(1);
    expect(await repo.listByUser(USER_A)).toHaveLength(0);

    await db.closeAsync();
  });

  it('preserves failed offline exercises, retries idempotently on reconnect, and pulls remote rows', async () => {
    const db = createNodeSqliteExecutor();
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const repo = new LocalCustomExerciseRepository(db);

    await repo.createLocal({
      id: EX_A,
      userId: USER_A,
      name: 'Cable Face Pull',
      category: 'Shoulders',
      equipmentType: 'cable',
    });

    // Offline pass marks failed without deleting local record
    const offlineResult = await syncCustomExercises({
      userId: USER_A,
      repo,
      api: {
        create: async () => {
          throw new Error('Network request failed');
        },
        list: async () => ({ items: [], standardCount: 0, customCount: 0 }),
      },
    });
    expect(offlineResult.offline).toBe(true);
    expect(offlineResult.failedCount).toBe(1);

    const afterFail = await repo.findById(USER_A, EX_A);
    expect(afterFail?.syncStatus).toBe('failed');
    expect(afterFail?.dirty).toBe(true);

    // Reconnect pass pushes EX_A with identical UUID v4 and pulls EX_B
    const remoteItems: ExerciseCatalogItem[] = [
      {
        id: EX_B,
        name: 'Preacher Curl',
        category: 'Arms',
        equipmentType: 'machine',
        defaultBodyweight: false,
        isCustom: true,
        createdAtUtc: '2027-01-02T00:00:00.000Z',
      },
    ];
    const pushedIds: string[] = [];
    const onlineResult = await syncCustomExercises({
      userId: USER_A,
      repo,
      api: {
        create: async (payload) => {
          pushedIds.push(payload.id!);
          return {
            id: payload.id!,
            name: payload.name,
            category: payload.category,
            equipmentType: payload.equipmentType,
            defaultBodyweight: Boolean(payload.defaultBodyweight),
            isCustom: true,
            createdAtUtc: '2027-01-02T00:00:00.000Z',
          };
        },
        list: async () => ({ items: remoteItems, standardCount: 0, customCount: 1 }),
      },
    });
    expect(onlineResult.offline).toBe(false);
    expect(onlineResult.pushedCount).toBe(1);
    expect(onlineResult.pulledCount).toBe(1);
    expect(pushedIds).toEqual([EX_A]);

    const syncedA = await repo.findById(USER_A, EX_A);
    expect(syncedA?.syncStatus).toBe('synced');
    expect(syncedA?.dirty).toBe(false);

    const pulledB = await repo.findById(USER_A, EX_B);
    expect(pulledB?.name).toBe('Preacher Curl');
    expect(pulledB?.syncStatus).toBe('synced');

    await db.closeAsync();
  });
});
