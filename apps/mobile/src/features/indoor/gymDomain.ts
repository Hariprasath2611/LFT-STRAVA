import { kgToLbs, lbsToKg, type MassUnit } from '@lft-strava/shared';
import type { ExerciseCategory, StarterExercise } from './exerciseCatalog';

export interface GymSetEntry {
  id: string;
  setOrder: number;
  reps: number;
  weightKg: number;
  weightUnit: MassUnit;
  isBodyweight: boolean;
  completed: boolean;
  notes: string | null;
  recordedAtUtc: string;
}

export interface GymExerciseEntry {
  id: string;
  exerciseCatalogId: string;
  exerciseName: string;
  category: ExerciseCategory;
  exerciseOrder: number;
  restSeconds: number | null;
  notes: string | null;
  sets: GymSetEntry[];
}

export interface GymSetInput {
  reps: number;
  weight: number;
  weightUnit: MassUnit;
  isBodyweight: boolean;
  completed: boolean;
  notes?: string | null;
}

export interface GymWorkoutSummary {
  exerciseCount: number;
  totalSetCount: number;
  completedSetCount: number;
  totalCompletedReps: number;
  totalVolumeKg: number;
}

export interface RestTimerState {
  durationSeconds: number;
  remainingSeconds: number;
  status: 'idle' | 'running' | 'paused' | 'completed';
  /** UTC epoch ms when a running timer finishes — survives app suspension/restart. */
  endsAtUtcMs: number | null;
}

export const DEFAULT_REST_TIMER_SECONDS = 90;
export const REST_TIMER_PRESETS_SECONDS = [30, 60, 90, 120] as const;

export function convertWeightToKg(weight: number, unit: MassUnit): number {
  if (!Number.isFinite(weight) || weight < 0) {
    throw new RangeError('Weight must be a finite non-negative number.');
  }
  const kg = unit === 'lb' ? lbsToKg(weight) : weight;
  return Math.round(kg * 1000) / 1000;
}

export function formatWeightValue(weightKg: number, displayUnit: MassUnit): string {
  const raw = displayUnit === 'lb' ? kgToLbs(weightKg) : weightKg;
  const rounded = Math.round(raw * 10) / 10;
  return `${rounded} ${displayUnit}`;
}

/**
 * Converts a canonical stored kilogram value into a clean numeric input string
 * matching the selected editor unit (prevents putting raw kg values into an lb input).
 */
export function formatWeightInputValue(weightKg: number, displayUnit: MassUnit): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return '0';
  }
  const raw = displayUnit === 'lb' ? kgToLbs(weightKg) : weightKg;
  const rounded = Math.round(raw * 10) / 10;
  return String(rounded);
}

export function validateGymSetInput(input: GymSetInput): {
  reps: number;
  weightKg: number;
  weightUnit: MassUnit;
  isBodyweight: boolean;
  completed: boolean;
  notes: string | null;
} {
  if (input.weightUnit !== 'kg' && input.weightUnit !== 'lb') {
    throw new Error('Weight unit must explicitly be "kg" or "lb".');
  }
  if (!Number.isFinite(input.reps) || !Number.isInteger(input.reps) || input.reps < 0) {
    throw new Error('Repetitions must be a non-negative integer.');
  }
  if (input.completed && input.reps <= 0) {
    throw new Error('Completed sets must have at least 1 repetition.');
  }
  if (!Number.isFinite(input.weight) || input.weight < 0) {
    throw new Error('Weight must be a finite non-negative number.');
  }

  const normalizedWeight = input.isBodyweight ? 0 : input.weight;
  return {
    reps: input.reps,
    weightKg: convertWeightToKg(normalizedWeight, input.weightUnit),
    weightUnit: input.weightUnit,
    isBodyweight: input.isBodyweight,
    completed: input.completed,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
}

function reindexExercises(exercises: readonly GymExerciseEntry[]): GymExerciseEntry[] {
  return exercises.map((ex, idx) => ({
    ...ex,
    exerciseOrder: idx + 1,
    sets: ex.sets.map((set, sIdx) => ({ ...set, setOrder: sIdx + 1 })),
  }));
}

export function addExerciseToList(
  exercises: readonly GymExerciseEntry[],
  starter: StarterExercise,
  exerciseRowId: string,
  restSeconds: number | null = DEFAULT_REST_TIMER_SECONDS,
): GymExerciseEntry[] {
  const next: GymExerciseEntry = {
    id: exerciseRowId,
    exerciseCatalogId: starter.id,
    exerciseName: starter.name,
    category: starter.category,
    exerciseOrder: exercises.length + 1,
    restSeconds,
    notes: null,
    sets: [],
  };
  return reindexExercises([...exercises, next]);
}

export function removeExerciseFromList(
  exercises: readonly GymExerciseEntry[],
  exerciseRowId: string,
): GymExerciseEntry[] {
  return reindexExercises(exercises.filter((ex) => ex.id !== exerciseRowId));
}

export function moveExerciseInList(
  exercises: readonly GymExerciseEntry[],
  exerciseRowId: string,
  direction: 'up' | 'down',
): GymExerciseEntry[] {
  const index = exercises.findIndex((ex) => ex.id === exerciseRowId);
  if (index < 0) return [...exercises];
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= exercises.length) {
    return [...exercises];
  }
  const copy = [...exercises];
  const [item] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, item!);
  return reindexExercises(copy);
}

export function addSetToExerciseList(
  exercises: readonly GymExerciseEntry[],
  exerciseRowId: string,
  setId: string,
  input: GymSetInput,
  recordedAtUtc: string,
): GymExerciseEntry[] {
  const valid = validateGymSetInput(input);
  return exercises.map((ex) => {
    if (ex.id !== exerciseRowId) return ex;
    const nextSet: GymSetEntry = {
      id: setId,
      setOrder: ex.sets.length + 1,
      ...valid,
      recordedAtUtc,
    };
    return { ...ex, sets: [...ex.sets, nextSet] };
  });
}

export function updateSetInExerciseList(
  exercises: readonly GymExerciseEntry[],
  exerciseRowId: string,
  setId: string,
  input: GymSetInput,
  recordedAtUtc: string,
): GymExerciseEntry[] {
  const valid = validateGymSetInput(input);
  return exercises.map((ex) => {
    if (ex.id !== exerciseRowId) return ex;
    return {
      ...ex,
      sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...valid, recordedAtUtc } : s)),
    };
  });
}

export function deleteSetFromExerciseList(
  exercises: readonly GymExerciseEntry[],
  exerciseRowId: string,
  setId: string,
): GymExerciseEntry[] {
  return exercises.map((ex) => {
    if (ex.id !== exerciseRowId) return ex;
    const remaining = ex.sets
      .filter((s) => s.id !== setId)
      .map((s, idx) => ({ ...s, setOrder: idx + 1 }));
    return { ...ex, sets: remaining };
  });
}

/**
 * Only counts sets explicitly marked `completed = true`.
 * Incomplete sets are never included in completedSetCount, totalCompletedReps, or volume.
 */
export function computeGymWorkoutSummary(exercises: readonly GymExerciseEntry[]): GymWorkoutSummary {
  let totalSetCount = 0;
  let completedSetCount = 0;
  let totalCompletedReps = 0;
  let totalVolumeKg = 0;

  for (const ex of exercises) {
    totalSetCount += ex.sets.length;
    for (const set of ex.sets) {
      if (!set.completed) continue;
      completedSetCount += 1;
      totalCompletedReps += set.reps;
      if (!set.isBodyweight && set.weightKg > 0) {
        totalVolumeKg += set.reps * set.weightKg;
      }
    }
  }

  return {
    exerciseCount: exercises.length,
    totalSetCount,
    completedSetCount,
    totalCompletedReps,
    totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
  };
}

// --- Timestamp-driven Rest Timer (survives app suspension/restart) ---

export function createRestTimer(durationSeconds = DEFAULT_REST_TIMER_SECONDS): RestTimerState {
  const safeDuration = Math.max(5, Math.min(900, Math.round(durationSeconds)));
  return {
    durationSeconds: safeDuration,
    remainingSeconds: safeDuration,
    status: 'idle',
    endsAtUtcMs: null,
  };
}

export function startRestTimer(timer: RestTimerState, nowUtcMs: number): RestTimerState {
  const seconds = timer.remainingSeconds > 0 ? timer.remainingSeconds : timer.durationSeconds;
  return {
    durationSeconds: timer.durationSeconds,
    remainingSeconds: seconds,
    status: 'running',
    endsAtUtcMs: nowUtcMs + seconds * 1000,
  };
}

export function getRemainingRestSeconds(timer: RestTimerState, nowUtcMs: number): number {
  if (timer.status !== 'running' || timer.endsAtUtcMs === null) {
    return Math.max(0, Math.round(timer.remainingSeconds));
  }
  return Math.max(0, Math.ceil((timer.endsAtUtcMs - nowUtcMs) / 1000));
}

export function pauseRestTimer(timer: RestTimerState, nowUtcMs: number): RestTimerState {
  if (timer.status !== 'running') {
    return timer;
  }
  const remaining = getRemainingRestSeconds(timer, nowUtcMs);
  return {
    durationSeconds: timer.durationSeconds,
    remainingSeconds: remaining,
    status: remaining === 0 ? 'completed' : 'paused',
    endsAtUtcMs: null,
  };
}

export function resumeRestTimer(timer: RestTimerState, nowUtcMs: number): RestTimerState {
  if (timer.status !== 'paused' || timer.remainingSeconds <= 0) {
    return timer;
  }
  return startRestTimer(timer, nowUtcMs);
}

export function resetRestTimer(timer: RestTimerState, nextDurationSeconds?: number): RestTimerState {
  return createRestTimer(nextDurationSeconds ?? timer.durationSeconds);
}

export function syncRestTimerState(timer: RestTimerState, nowUtcMs: number): RestTimerState {
  if (timer.status !== 'running') {
    return timer;
  }
  const remaining = getRemainingRestSeconds(timer, nowUtcMs);
  if (remaining === 0) {
    return {
      durationSeconds: timer.durationSeconds,
      remainingSeconds: 0,
      status: 'completed',
      endsAtUtcMs: null,
    };
  }
  return {
    ...timer,
    remainingSeconds: remaining,
  };
}
