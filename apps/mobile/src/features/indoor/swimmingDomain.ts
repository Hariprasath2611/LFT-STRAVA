import type { SwimPoolUnit } from '@lft-strava/shared';

export const METERS_PER_YARD = 0.9144;
export const MIN_POOL_LENGTH = 5;
export const MAX_POOL_LENGTH = 100;

export interface PoolLengthPreset {
  label: string;
  value: number;
  unit: SwimPoolUnit;
}

export const POOL_LENGTH_PRESETS: readonly PoolLengthPreset[] = [
  { label: '25 m', value: 25, unit: 'm' },
  { label: '50 m', value: 50, unit: 'm' },
  { label: '25 yd', value: 25, unit: 'yd' },
  { label: '50 yd', value: 50, unit: 'yd' },
] as const;

export interface SwimLapEntry {
  id: string;
  lapNumber: number;
  lapDurationSeconds: number;
  recordedAtUtc: string;
}

export interface SwimSessionSummary {
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  poolLengthMeters: number;
  completedLaps: number;
  totalDistanceMeters: number;
  durationSeconds: number;
  averageLapDurationSeconds: number | null;
  averagePaceSecPer100m: number | null;
  averagePaceSecPer100yd: number | null;
}

export function validatePoolLength(poolLengthValue: number, poolLengthUnit: SwimPoolUnit): number {
  if (poolLengthUnit !== 'm' && poolLengthUnit !== 'yd') {
    throw new Error('Pool unit must explicitly be "m" or "yd".');
  }
  if (
    !Number.isFinite(poolLengthValue) ||
    poolLengthValue < MIN_POOL_LENGTH ||
    poolLengthValue > MAX_POOL_LENGTH
  ) {
    throw new Error(
      `Pool length must be between ${MIN_POOL_LENGTH} and ${MAX_POOL_LENGTH} ${poolLengthUnit}.`,
    );
  }
  return poolLengthToMeters(poolLengthValue, poolLengthUnit);
}

export function poolLengthToMeters(value: number, unit: SwimPoolUnit): number {
  const meters = unit === 'yd' ? value * METERS_PER_YARD : value;
  return Math.round(meters * 10000) / 10000;
}

/**
 * Computes total swimming distance strictly from completed laps * poolLengthInMeters.
 */
export function computeSwimDistanceMeters(
  poolLengthValue: number,
  poolLengthUnit: SwimPoolUnit,
  completedLaps: number,
): number {
  const poolLengthMeters = validatePoolLength(poolLengthValue, poolLengthUnit);
  if (!Number.isInteger(completedLaps) || completedLaps < 0) {
    throw new Error('Completed lap count must be a non-negative integer.');
  }
  return Math.round(completedLaps * poolLengthMeters * 100) / 100;
}

export function validateLapDurationSeconds(lapDurationSeconds: number): number {
  if (!Number.isFinite(lapDurationSeconds) || lapDurationSeconds < 0) {
    throw new Error('Lap duration must be a finite non-negative number of seconds.');
  }
  return Math.round(lapDurationSeconds);
}

export function computeSwimSummary(params: {
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  laps: readonly SwimLapEntry[];
  durationSeconds: number;
}): SwimSessionSummary {
  const poolLengthMeters = validatePoolLength(params.poolLengthValue, params.poolLengthUnit);
  const completedLaps = params.laps.length;
  const totalDistanceMeters = Math.round(completedLaps * poolLengthMeters * 100) / 100;
  const safeDuration = Math.max(0, Math.round(params.durationSeconds));

  let averageLapDurationSeconds: number | null = null;
  if (completedLaps > 0) {
    const lapSum = params.laps.reduce((acc, lap) => acc + lap.lapDurationSeconds, 0);
    if (lapSum > 0) {
      averageLapDurationSeconds = Math.round((lapSum / completedLaps) * 10) / 10;
    } else if (safeDuration > 0) {
      averageLapDurationSeconds = Math.round((safeDuration / completedLaps) * 10) / 10;
    }
  }

  let averagePaceSecPer100m: number | null = null;
  let averagePaceSecPer100yd: number | null = null;
  if (totalDistanceMeters > 0 && safeDuration > 0) {
    averagePaceSecPer100m = Math.round((safeDuration / (totalDistanceMeters / 100)) * 10) / 10;
    const totalYards = totalDistanceMeters / METERS_PER_YARD;
    averagePaceSecPer100yd = Math.round((safeDuration / (totalYards / 100)) * 10) / 10;
  }

  return {
    poolLengthValue: params.poolLengthValue,
    poolLengthUnit: params.poolLengthUnit,
    poolLengthMeters,
    completedLaps,
    totalDistanceMeters,
    durationSeconds: safeDuration,
    averageLapDurationSeconds,
    averagePaceSecPer100m,
    averagePaceSecPer100yd,
  };
}

export function formatSwimPace(
  paceSecondsPer100: number | null,
  unit: SwimPoolUnit,
): string {
  if (paceSecondsPer100 === null || !Number.isFinite(paceSecondsPer100) || paceSecondsPer100 <= 0) {
    return '—';
  }
  const rounded = Math.round(paceSecondsPer100);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')} /100${unit}`;
}
