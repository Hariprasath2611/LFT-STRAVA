import type { ActivityDomainRecord, ActivityType } from '@lft-strava/shared';
import type { StoredGpsPoint } from '../../services/storage/localGpsPointRepository';
import { haversineDistanceMeters } from '../gps/gpsCalculations';

export type PersonalRecordMetricKey =
  | 'longest_distance'
  | 'longest_duration'
  | 'highest_elevation_gain'
  | 'longest_swim'
  | 'highest_gym_completed_sets';

export interface PersonalRecordCandidate {
  sportType: ActivityType;
  metric: PersonalRecordMetricKey;
  value: number;
  unit: 'm' | 's' | 'sets';
  activityId: string;
  achievedDate: string;
}

export interface SportPerformanceSummary {
  sportType: ActivityType;
  completedCount: number;
  totalDurationSeconds: number;
  totalDistanceMeters: number;
  totalElevationGainMeters: number | null;
}

const MIN_DISTANCE_FOR_PR_METERS = 100;
const MIN_DURATION_FOR_PR_SECONDS = 60;

/**
 * Computes conservative elevation loss (descent) using a hysteresis threshold.
 * Returns null if fewer than 2 valid altitude readings exist.
 */
export function computeElevationLossMeters(
  altitudesMeters: readonly (number | null | undefined)[],
  hysteresisMeters = 4,
): number | null {
  let validCount = 0;
  let anchor: number | null = null;
  let loss = 0;

  for (const rawAlt of altitudesMeters) {
    if (typeof rawAlt !== 'number' || !Number.isFinite(rawAlt)) {
      continue;
    }
    validCount += 1;
    if (anchor === null) {
      anchor = rawAlt;
      continue;
    }
    const delta = rawAlt - anchor;
    if (delta <= -hysteresisMeters) {
      loss += Math.abs(delta);
      anchor = rawAlt;
    } else if (delta >= hysteresisMeters) {
      anchor = rawAlt;
    }
  }

  if (validCount < 2) {
    return null;
  }
  return Math.round(loss * 10) / 10;
}

/**
 * Derives moving duration strictly from contiguous accepted GPS points.
 * Returns null when fewer than 2 accepted points exist in the same segment.
 */
export function computeMovingDurationFromGpsPoints(
  points: readonly StoredGpsPoint[],
  minMovingSpeedMps = 0.5,
): number | null {
  const accepted = points.filter((p) => p.accepted);
  if (accepted.length < 2) {
    return null;
  }

  let movingSeconds = 0;
  let prev: StoredGpsPoint | null = null;
  let validPairs = 0;

  for (const curr of accepted) {
    if (prev && prev.segmentIndex === curr.segmentIndex && !prev.gapAfter) {
      const dtMs = Date.parse(curr.recordedAtUtc) - Date.parse(prev.recordedAtUtc);
      if (Number.isFinite(dtMs) && dtMs > 0) {
        const dtSec = dtMs / 1000;
        const dist = haversineDistanceMeters(
          prev.latitude,
          prev.longitude,
          curr.latitude,
          curr.longitude,
        );
        const speedMps = dist / dtSec;
        validPairs += 1;
        if (speedMps >= minMovingSpeedMps) {
          movingSeconds += dtSec;
        }
      }
    }
    prev = curr;
  }

  if (validPairs === 0) {
    return null;
  }
  return Math.floor(movingSeconds);
}

/**
 * Computes validated personal record candidates strictly from completed, non-deleted
 * activities. Never mixes incompatible activity types or invents PRs without real data.
 */
export function evaluatePersonalRecordCandidates(
  activities: readonly ActivityDomainRecord[],
): PersonalRecordCandidate[] {
  const eligible = activities.filter(
    (act) => act.status === 'completed' && act.deletedAtUtc === null,
  );
  if (eligible.length === 0) {
    return [];
  }

  const bySport = new Map<ActivityType, ActivityDomainRecord[]>();
  for (const act of eligible) {
    const list = bySport.get(act.sportType) ?? [];
    list.push(act);
    bySport.set(act.sportType, list);
  }

  const records: PersonalRecordCandidate[] = [];

  for (const [sportType, rows] of bySport.entries()) {
    // Longest duration per sport (never mixes sports)
    const bestDuration = rows
      .filter((r) => Number.isFinite(r.durationSeconds) && r.durationSeconds >= MIN_DURATION_FOR_PR_SECONDS)
      .sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
    if (bestDuration) {
      records.push({
        sportType,
        metric: 'longest_duration',
        value: bestDuration.durationSeconds,
        unit: 's',
        activityId: bestDuration.id,
        achievedDate: bestDuration.localDate,
      });
    }

    if (sportType === 'swimming') {
      const longestSwim = rows
        .filter((r) => Number.isFinite(r.distanceMeters) && r.distanceMeters > 0)
        .sort((a, b) => b.distanceMeters - a.distanceMeters)[0];
      if (longestSwim) {
        records.push({
          sportType: 'swimming',
          metric: 'longest_swim',
          value: longestSwim.distanceMeters,
          unit: 'm',
          activityId: longestSwim.id,
          achievedDate: longestSwim.localDate,
        });
      }
      continue;
    }

    if (sportType === 'gym') {
      const mostCompletedSets = rows
        .filter((r) => typeof r.metadata.setCount === 'number' && r.metadata.setCount > 0)
        .sort((a, b) => (b.metadata.setCount ?? 0) - (a.metadata.setCount ?? 0))[0];
      if (mostCompletedSets && mostCompletedSets.metadata.setCount) {
        records.push({
          sportType: 'gym',
          metric: 'highest_gym_completed_sets',
          value: mostCompletedSets.metadata.setCount,
          unit: 'sets',
          activityId: mostCompletedSets.id,
          achievedDate: mostCompletedSets.localDate,
        });
      }
      continue;
    }

    // Outdoor GPS sports: running, walking, cycling, hiking
    const longestDistance = rows
      .filter((r) => Number.isFinite(r.distanceMeters) && r.distanceMeters >= MIN_DISTANCE_FOR_PR_METERS)
      .sort((a, b) => b.distanceMeters - a.distanceMeters)[0];
    if (longestDistance) {
      records.push({
        sportType,
        metric: 'longest_distance',
        value: longestDistance.distanceMeters,
        unit: 'm',
        activityId: longestDistance.id,
        achievedDate: longestDistance.localDate,
      });
    }

    if (sportType === 'hiking') {
      const highestGain = rows
        .filter(
          (r) =>
            typeof r.metadata.elevationGainMeters === 'number' &&
            Number.isFinite(r.metadata.elevationGainMeters) &&
            r.metadata.elevationGainMeters > 0,
        )
        .sort(
          (a, b) =>
            (b.metadata.elevationGainMeters ?? 0) - (a.metadata.elevationGainMeters ?? 0),
        )[0];
      if (highestGain && typeof highestGain.metadata.elevationGainMeters === 'number') {
        records.push({
          sportType: 'hiking',
          metric: 'highest_elevation_gain',
          value: highestGain.metadata.elevationGainMeters,
          unit: 'm',
          activityId: highestGain.id,
          achievedDate: highestGain.localDate,
        });
      }
    }
  }

  return records;
}

export function computeSportPerformanceSummary(
  activities: readonly ActivityDomainRecord[],
  sportType: ActivityType,
): SportPerformanceSummary {
  const rows = activities.filter(
    (act) =>
      act.sportType === sportType &&
      act.status === 'completed' &&
      act.deletedAtUtc === null,
  );

  let totalDurationSeconds = 0;
  let totalDistanceMeters = 0;
  let elevationSum = 0;
  let hasElevation = false;

  for (const row of rows) {
    if (Number.isFinite(row.durationSeconds) && row.durationSeconds > 0) {
      totalDurationSeconds += row.durationSeconds;
    }
    if (Number.isFinite(row.distanceMeters) && row.distanceMeters > 0) {
      totalDistanceMeters += row.distanceMeters;
    }
    if (
      typeof row.metadata.elevationGainMeters === 'number' &&
      Number.isFinite(row.metadata.elevationGainMeters) &&
      row.metadata.elevationGainMeters >= 0
    ) {
      elevationSum += row.metadata.elevationGainMeters;
      hasElevation = true;
    }
  }

  return {
    sportType,
    completedCount: rows.length,
    totalDurationSeconds,
    totalDistanceMeters: Math.round(totalDistanceMeters * 100) / 100,
    totalElevationGainMeters: hasElevation ? Math.round(elevationSum * 10) / 10 : null,
  };
}
