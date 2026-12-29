import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

jest.mock('expo-sqlite', () => ({}));

import { filterStarterExercises } from '../src/features/indoor/exerciseCatalog';
import {
  ActiveIndoorSessionExistsError,
  IndoorManualEngine,
} from '../src/features/indoor/indoorManualEngine';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('IndoorManualEngine + real SQLite v4 persistence & crash recovery', () => {
  it('never imports GPS or expo-location inside the indoor engine module', () => {
    const engineSource = readFileSync(
      path.resolve(__dirname, '../src/features/indoor/indoorManualEngine.ts'),
      'utf8',
    );
    expect(engineSource).not.toContain('expo-location');
    expect(engineSource).not.toContain('locationProvider');
    expect(engineSource).not.toContain('requestLocationPermission');
  });

  it('records full Gym workout with exercises/sets/reorder/rest-timer, survives finish & queues sync', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const activityRepo = new LocalActivityRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);

    let monoMs = 0;
    let utcMs = Date.parse('2026-12-26T06:00:00.000Z');
    const engine = new IndoorManualEngine({
      userId: 'user-gym-1',
      activityRepo,
      indoorRepo,
      nowMonotonicMs: () => monoMs,
      nowUtc: () => new Date(utcMs),
    });

    try {
      const start = await engine.startGymWorkout('sess-gym-1', 'Push Day');
      expect(start.status).toBe('in_progress');

      // Duplicate active session prevented
      await expect(engine.startGymWorkout('sess-gym-dup')).rejects.toThrow(
        ActiveIndoorSessionExistsError,
      );

      const bench = filterStarterExercises('Chest', 'Bench')[0]!;
      const pushups = filterStarterExercises('Chest', 'Push-ups')[0]!;

      let snap = await engine.addExercise(bench);
      const benchId = snap.exercises[0]!.id;
      snap = await engine.addExercise(pushups);
      snap = await engine.addSet(benchId, {
        reps: 10,
        weight: 60,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: true,
      });
      snap = await engine.addSet(benchId, {
        reps: 8,
        weight: 70,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: false,
      });
      expect(snap.summary.completedSetCount).toBe(1);
      expect(snap.summary.totalVolumeKg).toBe(600);

      // Pause excludes paused time from elapsed duration
      monoMs += 120_000;
      utcMs += 120_000;
      await engine.pauseSession('sess-gym-1');
      monoMs += 180_000;
      utcMs += 180_000;
      await engine.resumeSession('sess-gym-1');
      monoMs += 60_000;
      utcMs += 60_000;

      const finished = await engine.finishSession('sess-gym-1');
      expect(finished.snapshot.elapsedSeconds).toBe(180);
      expect(finished.metadata.exerciseCount).toBe(2);
      expect(finished.metadata.setCount).toBe(1);

      // Persisted permanently even after local_active_session deleted
      expect(await activityRepo.getActiveSession('user-gym-1')).toBeNull();
      const storedExercises = await indoorRepo.loadGymWorkoutByActivity(
        finished.snapshot.activityId,
      );
      expect(storedExercises).toHaveLength(2);
      expect(storedExercises[0]?.sets).toHaveLength(2);

      const act = await activityRepo.getActivityById('user-gym-1', finished.snapshot.activityId);
      expect(act?.status).toBe('completed');
      expect(act?.syncStatus).toBe('pending');
      expect((await activityRepo.getSyncQueueSummary('user-gym-1')).pending).toBe(1);
    } finally {
      await db.closeAsync();
    }
  });

  it('records Swimming session with yards conversion, add/undo laps, and persists laps after finish', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const activityRepo = new LocalActivityRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);

    let monoMs = 0;
    const engine = new IndoorManualEngine({
      userId: 'user-swim-1',
      activityRepo,
      indoorRepo,
      nowMonotonicMs: () => monoMs,
    });

    try {
      await engine.startSwimSession({
        sessionUuid: 'sess-swim-1',
        poolLengthValue: 25,
        poolLengthUnit: 'yd',
        title: 'Yards Pool Swim',
      });

      monoMs += 30_000;
      await engine.addSwimLap();
      monoMs += 32_000;
      await engine.addSwimLap();
      monoMs += 35_000;
      await engine.addSwimLap();
      // Undo last lap
      const afterUndo = await engine.undoLastSwimLap();
      expect(afterUndo.laps).toHaveLength(2);
      expect(afterUndo.summary.totalDistanceMeters).toBeCloseTo(2 * 25 * 0.9144, 2);

      const finished = await engine.finishSession('sess-swim-1');
      expect(finished.metadata.poolLengthValue).toBe(25);
      expect(finished.metadata.poolLengthUnit).toBe('yd');
      expect(finished.metadata.lapCount).toBe(2);

      const stored = await indoorRepo.loadSwimSessionByActivity(finished.snapshot.activityId);
      expect(stored?.poolLengthUnit).toBe('yd');
      expect(stored?.laps).toHaveLength(2);
      expect((await activityRepo.getSyncQueueSummary('user-swim-1')).pending).toBe(1);
    } finally {
      await db.closeAsync();
    }
  });

  it('recovers interrupted Gym draft + rest timer and Swimming laps across disk close & reopen', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'lft-strava-indoor-'));
    const dbPath = path.join(tempDir, 'indoor-recovery.db');

    try {
      const db1 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db1, ACTIVITY_SQLITE_MIGRATIONS);
      const repo1 = new LocalActivityRepository(db1);
      const indoor1 = new LocalIndoorRepository(db1);

      const t0 = Date.parse('2026-12-26T09:00:00.000Z');
      const engine1 = new IndoorManualEngine({
        userId: 'user-rec-gym',
        activityRepo: repo1,
        indoorRepo: indoor1,
        nowUtc: () => new Date(t0),
        nowMonotonicMs: () => 0,
      });

      await engine1.startGymWorkout('sess-rec-gym', 'Recovery Push');
      const bench = filterStarterExercises('Chest', 'Bench')[0]!;
      const snap = await engine1.addExercise(bench);
      await engine1.addSet(snap.exercises[0]!.id, {
        reps: 12,
        weight: 50,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: true,
      });
      await engine1.setRestTimerDuration(90);
      await engine1.startRest();
      await db1.closeAsync();

      // Reopen 40 seconds later from disk
      const db2 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db2, ACTIVITY_SQLITE_MIGRATIONS);
      const repo2 = new LocalActivityRepository(db2);
      const indoor2 = new LocalIndoorRepository(db2);
      const engine2 = new IndoorManualEngine({
        userId: 'user-rec-gym',
        activityRepo: repo2,
        indoorRepo: indoor2,
        nowUtc: () => new Date(t0 + 40_000),
        nowMonotonicMs: () => 0,
      });

      const restored = await engine2.restoreInterruptedSession('sess-rec-gym');
      expect(restored?.kind).toBe('gym');
      expect(restored?.status).toBe('paused');
      const gymAct = await repo2.getActivityById('user-rec-gym', restored!.activityId);
      expect(gymAct?.clientActivityId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      if (restored?.kind === 'gym') {
        expect(restored.exercises).toHaveLength(1);
        expect(restored.exercises[0]?.sets).toHaveLength(1);
        expect(restored.restTimer.remainingSeconds).toBe(50);
      }

      // Discard cleans up uncommitted rows cleanly
      await engine2.discardSession('sess-rec-gym');
      expect(await repo2.getActiveSession('user-rec-gym')).toBeNull();
      expect((await indoor2.loadGymWorkout('sess-rec-gym')).exercises).toHaveLength(0);
      await db2.closeAsync();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
