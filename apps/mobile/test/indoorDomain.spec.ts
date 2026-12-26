import {
  EXERCISE_CATEGORIES,
  STARTER_EXERCISE_CATALOG,
  filterStarterExercises,
} from '../src/features/indoor/exerciseCatalog';
import {
  addExerciseToList,
  addSetToExerciseList,
  computeGymWorkoutSummary,
  convertWeightToKg,
  createRestTimer,
  deleteSetFromExerciseList,
  formatWeightValue,
  getRemainingRestSeconds,
  moveExerciseInList,
  pauseRestTimer,
  removeExerciseFromList,
  resetRestTimer,
  resumeRestTimer,
  startRestTimer,
  syncRestTimerState,
  updateSetInExerciseList,
  validateGymSetInput,
} from '../src/features/indoor/gymDomain';
import {
  METERS_PER_YARD,
  computeSwimDistanceMeters,
  computeSwimSummary,
  formatSwimPace,
  poolLengthToMeters,
  validateLapDurationSeconds,
  validatePoolLength,
} from '../src/features/indoor/swimmingDomain';

describe('Gym domain logic, exercise catalog & timestamp rest timer', () => {
  it('provides starter exercises across all 7 categories with filtering', () => {
    expect(EXERCISE_CATEGORIES).toEqual([
      'Chest',
      'Back',
      'Shoulders',
      'Arms',
      'Legs',
      'Core',
      'Full body',
    ]);
    for (const cat of EXERCISE_CATEGORIES) {
      expect(filterStarterExercises(cat).length).toBeGreaterThanOrEqual(2);
    }
    expect(filterStarterExercises('Chest', 'bench').map((e) => e.name)).toEqual(['Bench Press']);
    expect(STARTER_EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(14);
  });

  it('validates set reps, weights, bodyweight, and unit conversion', () => {
    expect(convertWeightToKg(100, 'kg')).toBe(100);
    expect(convertWeightToKg(220.462, 'lb')).toBeCloseTo(100, 1);
    expect(formatWeightValue(100, 'kg')).toBe('100 kg');

    expect(() =>
      validateGymSetInput({
        reps: 0,
        weight: 50,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: true,
      }),
    ).toThrow(/at least 1 repetition/);

    expect(() =>
      validateGymSetInput({
        reps: 8.5,
        weight: 50,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: true,
      }),
    ).toThrow(/non-negative integer/);

    expect(() =>
      validateGymSetInput({
        reps: 8,
        weight: -5,
        weightUnit: 'kg',
        isBodyweight: false,
        completed: true,
      }),
    ).toThrow(/finite non-negative/);

    const bw = validateGymSetInput({
      reps: 15,
      weight: 20,
      weightUnit: 'kg',
      isBodyweight: true,
      completed: true,
    });
    expect(bw.weightKg).toBe(0);
    expect(bw.isBodyweight).toBe(true);
  });

  it('manages exercises, ordering, sets CRUD, and excludes incomplete sets from summary', () => {
    const bench = filterStarterExercises('Chest', 'Bench')[0]!;
    const squat = filterStarterExercises('Legs', 'Squat')[0]!;

    let list = addExerciseToList([], bench, 'row-1');
    list = addExerciseToList(list, squat, 'row-2');
    list = moveExerciseInList(list, 'row-2', 'up');
    expect(list.map((e) => e.id)).toEqual(['row-2', 'row-1']);

    list = addSetToExerciseList(
      list,
      'row-1',
      'set-1',
      { reps: 10, weight: 60, weightUnit: 'kg', isBodyweight: false, completed: true },
      '2026-12-26T06:00:00Z',
    );
    list = addSetToExerciseList(
      list,
      'row-1',
      'set-2',
      { reps: 8, weight: 70, weightUnit: 'kg', isBodyweight: false, completed: false },
      '2026-12-26T06:02:00Z',
    );
    list = updateSetInExerciseList(
      list,
      'row-1',
      'set-1',
      { reps: 10, weight: 65, weightUnit: 'kg', isBodyweight: false, completed: true },
      '2026-12-26T06:03:00Z',
    );

    const summary = computeGymWorkoutSummary(list);
    expect(summary).toEqual({
      exerciseCount: 2,
      totalSetCount: 2,
      completedSetCount: 1,
      totalCompletedReps: 10,
      totalVolumeKg: 650,
    });

    list = deleteSetFromExerciseList(list, 'row-1', 'set-2');
    expect(list.find((e) => e.id === 'row-1')?.sets).toHaveLength(1);
    list = removeExerciseFromList(list, 'row-2');
    expect(list).toHaveLength(1);
    expect(list[0]?.exerciseOrder).toBe(1);
  });

  it('derives rest timer countdown from UTC end timestamp across suspension/restart', () => {
    const startMs = Date.parse('2026-12-26T06:00:00.000Z');
    const t0 = createRestTimer(90);
    const running = startRestTimer(t0, startMs);
    expect(running.endsAtUtcMs).toBe(startMs + 90_000);
    // Simulate app suspended for 55 seconds and reopened
    expect(getRemainingRestSeconds(running, startMs + 55_000)).toBe(35);

    const paused = pauseRestTimer(running, startMs + 55_000);
    expect(paused.status).toBe('paused');
    expect(paused.remainingSeconds).toBe(35);
    expect(paused.endsAtUtcMs).toBeNull();

    const resumed = resumeRestTimer(paused, startMs + 120_000);
    expect(resumed.status).toBe('running');
    expect(resumed.endsAtUtcMs).toBe(startMs + 155_000);

    const completed = syncRestTimerState(resumed, startMs + 200_000);
    expect(completed.status).toBe('completed');
    expect(completed.remainingSeconds).toBe(0);

    expect(resetRestTimer(completed, 60)).toEqual({
      durationSeconds: 60,
      remainingSeconds: 60,
      status: 'idle',
      endsAtUtcMs: null,
    });
  });
});

describe('Swimming domain logic, validation & pace calculations', () => {
  it('validates pool lengths and converts yards accurately to meters', () => {
    expect(validatePoolLength(25, 'm')).toBe(25);
    expect(poolLengthToMeters(25, 'yd')).toBeCloseTo(25 * METERS_PER_YARD, 4);
    expect(() => validatePoolLength(0, 'm')).toThrow(/between/);
    expect(() => validatePoolLength(250, 'yd')).toThrow(/between/);
    expect(() => validateLapDurationSeconds(-5)).toThrow(/non-negative/);
  });

  it('computes distance, average lap duration, and pace per 100 m / 100 yd without fake values', () => {
    expect(computeSwimDistanceMeters(25, 'm', 40)).toBe(1000);
    expect(computeSwimDistanceMeters(25, 'yd', 20)).toBeCloseTo(20 * 25 * METERS_PER_YARD, 1);

    const empty = computeSwimSummary({
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      laps: [],
      durationSeconds: 0,
    });
    expect(empty.totalDistanceMeters).toBe(0);
    expect(empty.averageLapDurationSeconds).toBeNull();
    expect(empty.averagePaceSecPer100m).toBeNull();
    expect(formatSwimPace(empty.averagePaceSecPer100m, 'm')).toBe('—');

    const laps = [
      { id: '1', lapNumber: 1, lapDurationSeconds: 30, recordedAtUtc: '2026-12-26T06:00:30Z' },
      { id: '2', lapNumber: 2, lapDurationSeconds: 35, recordedAtUtc: '2026-12-26T06:01:05Z' },
      { id: '3', lapNumber: 3, lapDurationSeconds: 32, recordedAtUtc: '2026-12-26T06:01:37Z' },
      { id: '4', lapNumber: 4, lapDurationSeconds: 33, recordedAtUtc: '2026-12-26T06:02:10Z' },
    ];
    const summary = computeSwimSummary({
      poolLengthValue: 25,
      poolLengthUnit: 'm',
      laps,
      durationSeconds: 130,
    });
    expect(summary.completedLaps).toBe(4);
    expect(summary.totalDistanceMeters).toBe(100);
    expect(summary.averageLapDurationSeconds).toBeCloseTo(32.5, 1);
    expect(summary.averagePaceSecPer100m).toBeCloseTo(130, 1);
    expect(formatSwimPace(summary.averagePaceSecPer100m, 'm')).toBe('2:10 /100m');
  });
});
