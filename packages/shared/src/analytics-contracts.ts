import type { ActivityType, ActivityVisibility, TrackingEngineType } from './domain';

export interface HomeSportBreakdownItem {
  sportType: ActivityType;
  workoutCount: number;
  distanceMeters: number;
  activeSeconds: number;
}

export interface LatestWorkoutSummary {
  id: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  title: string;
  startedAtUtc: string;
  endedAtUtc: string;
  /** Canonical active/moving duration in seconds (PostgreSQL `moving_seconds`). */
  activeSeconds: number;
  elapsedSeconds: number;
  distanceMeters: number;
  elevationGainMeters: number | null;
  visibility: ActivityVisibility;
  version: number;
}

/**
 * Aggregated server-side Home Dashboard summary for a Monday-start local week.
 * - `weeklyDistanceMeters` excludes `gym` sessions.
 * - `weeklyActiveSeconds` sums `moving_seconds` (never `elapsed_seconds` fallback).
 * - Excludes soft-deleted and `soft_flagged` rows.
 */
export interface HomeSummaryResponse {
  weekStartUtc: string;
  weekEndUtc: string;
  timezone: string;
  weeklyDistanceMeters: number;
  weeklyActiveSeconds: number;
  weeklyWorkoutCount: number;
  bySport: HomeSportBreakdownItem[];
  latestWorkout: LatestWorkoutSummary | null;
  serverTimeUtc: string;
}
