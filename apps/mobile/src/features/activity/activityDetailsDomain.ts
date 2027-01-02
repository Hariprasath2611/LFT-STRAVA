import type {
  ActivityDomainRecord,
  OutdoorGpsActivity,
  SwimPoolUnit,
} from '@lft-strava/shared';
import type { StoredGpsPoint } from '../../services/storage/localGpsPointRepository';
import type { StoredSwimSession } from '../../services/storage/localIndoorRepository';
import {
  calculatePaceSecondsPerKm,
  computeElevationGainMeters,
  haversineDistanceMeters,
} from '../gps/gpsCalculations';
import { getSportGpsConfig } from '../gps/gpsConfig';
import {
  computeGymWorkoutSummary,
  type GymExerciseEntry,
  type GymWorkoutSummary,
} from './../indoor/gymDomain';
import {
  computeSwimSummary,
  type SwimLapEntry,
  type SwimSessionSummary,
} from './../indoor/swimmingDomain';
import {
  computeElevationLossMeters,
  computeMovingDurationFromGpsPoints,
} from './performanceFoundation';

export type GpsRecordingQuality = 'high' | 'moderate' | 'limited' | 'none';

export interface OutdoorActivityDetailData {
  kind: 'outdoor';
  activity: ActivityDomainRecord;
  distanceMeters: number;
  totalDurationSeconds: number;
  movingDurationSeconds: number | null;
  avgSpeedMps: number | null;
  avgPaceSecPerKm: number | null;
  showPace: boolean;
  elevationGainMeters: number | null;
  elevationLossMeters: number | null;
  acceptedPointCount: number;
  rejectedPointCount: number;
  avgHorizontalAccuracyMeters: number | null;
  gpsQuality: GpsRecordingQuality;
  hasRouteData: boolean;
}

export interface GymActivityDetailData {
  kind: 'gym';
  activity: ActivityDomainRecord;
  totalDurationSeconds: number;
  exercises: GymExerciseEntry[];
  summary: GymWorkoutSummary;
}

export interface SwimActivityDetailData {
  kind: 'swimming';
  activity: ActivityDomainRecord;
  entryMode: 'live_timer' | 'manual' | null;
  poolLengthValue: number | null;
  poolLengthUnit: SwimPoolUnit | null;
  totalDurationSeconds: number;
  recordedLapCount: number;
  laps: SwimLapEntry[];
  summary: SwimSessionSummary | null;
}

export type ActivityDetailViewModel =
  | OutdoorActivityDetailData
  | GymActivityDetailData
  | SwimActivityDetailData;

function classifyGpsQuality(
  acceptedCount: number,
  avgAccuracyMeters: number | null,
): GpsRecordingQuality {
  if (acceptedCount === 0) return 'none';
  if (avgAccuracyMeters === null) return 'moderate';
  if (avgAccuracyMeters <= 10) return 'high';
  if (avgAccuracyMeters <= 20) return 'moderate';
  return 'limited';
}

function buildOutdoorDetail(
  activity: ActivityDomainRecord,
  gpsPoints: readonly StoredGpsPoint[],
): OutdoorActivityDetailData {
  const sport = activity.sportType as OutdoorGpsActivity;
  const config = getSportGpsConfig(sport);
  const accepted = gpsPoints.filter((p) => p.accepted);
  const rejectedCount = gpsPoints.length - accepted.length;

  // Derive distance strictly from accepted contiguous segments when GPS points exist,
  // otherwise fall back to the persisted activity summary distance.
  let distanceMeters = activity.distanceMeters;
  if (accepted.length >= 2) {
    let computed = 0;
    let prev: StoredGpsPoint | null = null;
    for (const pt of accepted) {
      if (prev && prev.segmentIndex === pt.segmentIndex && !prev.gapAfter) {
        computed += haversineDistanceMeters(
          prev.latitude,
          prev.longitude,
          pt.latitude,
          pt.longitude,
        );
      }
      prev = pt;
    }
    distanceMeters = Math.round(computed * 100) / 100;
  }

  const altitudes = accepted.map((p) => p.altitudeMeters);
  const validAltitudeCount = altitudes.filter(
    (a): a is number => typeof a === 'number' && Number.isFinite(a),
  ).length;

  const elevationGainMeters =
    validAltitudeCount >= 2
      ? computeElevationGainMeters(altitudes, config.elevationHysteresisMeters)
      : typeof activity.metadata.elevationGainMeters === 'number' &&
          Number.isFinite(activity.metadata.elevationGainMeters)
        ? activity.metadata.elevationGainMeters
        : null;

  const elevationLossMeters =
    validAltitudeCount >= 2
      ? computeElevationLossMeters(altitudes, config.elevationHysteresisMeters)
      : null;

  const movingDurationSeconds = computeMovingDurationFromGpsPoints(
    accepted,
    config.minMovingSpeedMps,
  );

  const accuracyValues = accepted
    .map((p) => p.horizontalAccuracyMeters)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  const avgHorizontalAccuracyMeters =
    accuracyValues.length > 0
      ? Math.round(
          (accuracyValues.reduce((sum, v) => sum + v, 0) / accuracyValues.length) * 10,
        ) / 10
      : null;

  const durationForSpeed = movingDurationSeconds ?? activity.durationSeconds;
  const avgSpeedMps =
    durationForSpeed > 0 && distanceMeters > 0 ? distanceMeters / durationForSpeed : null;

  const showPace = sport === 'running' || sport === 'walking' || sport === 'hiking';
  const avgPaceSecPerKm = showPace
    ? calculatePaceSecondsPerKm(
        distanceMeters,
        durationForSpeed,
        config.minDistanceForPaceMeters,
      )
    : null;

  return {
    kind: 'outdoor',
    activity,
    distanceMeters,
    totalDurationSeconds: activity.durationSeconds,
    movingDurationSeconds,
    avgSpeedMps,
    avgPaceSecPerKm,
    showPace,
    elevationGainMeters,
    elevationLossMeters,
    acceptedPointCount: accepted.length,
    rejectedPointCount: rejectedCount,
    avgHorizontalAccuracyMeters,
    gpsQuality: classifyGpsQuality(accepted.length, avgHorizontalAccuracyMeters),
    hasRouteData: accepted.length >= 2,
  };
}

function buildGymDetail(
  activity: ActivityDomainRecord,
  exercises: readonly GymExerciseEntry[],
): GymActivityDetailData {
  const ordered = [...exercises]
    .sort((a, b) => a.exerciseOrder - b.exerciseOrder)
    .map((ex) => ({
      ...ex,
      sets: [...ex.sets].sort((a, b) => a.setOrder - b.setOrder),
    }));

  return {
    kind: 'gym',
    activity,
    totalDurationSeconds: activity.durationSeconds,
    exercises: ordered,
    summary: computeGymWorkoutSummary(ordered),
  };
}

function buildSwimDetail(
  activity: ActivityDomainRecord,
  swimSession: StoredSwimSession | null,
): SwimActivityDetailData {
  const entryMode: 'live_timer' | 'manual' | null =
    swimSession?.entryMode ?? activity.metadata.swimEntryMode ?? null;
  const poolLengthValue =
    swimSession?.poolLengthValue ?? activity.metadata.poolLengthValue ?? null;
  const poolLengthUnit =
    swimSession?.poolLengthUnit ?? activity.metadata.poolLengthUnit ?? null;
  const laps = swimSession
    ? [...swimSession.laps].sort((a, b) => a.lapNumber - b.lapNumber)
    : [];
  const recordedLapCount =
    laps.length > 0
      ? laps.length
      : typeof activity.metadata.lapCount === 'number' && activity.metadata.lapCount >= 0
        ? activity.metadata.lapCount
        : 0;

  let summary: SwimSessionSummary | null = null;
  if (poolLengthValue !== null && poolLengthUnit !== null) {
    try {
      if (laps.length > 0) {
        summary = computeSwimSummary({
          poolLengthValue,
          poolLengthUnit,
          laps,
          durationSeconds: activity.durationSeconds,
        });
      } else if (activity.distanceMeters > 0) {
        const poolLengthMeters =
          poolLengthUnit === 'yd' ? poolLengthValue * 0.9144 : poolLengthValue;
        const safeDuration = Math.max(0, Math.round(activity.durationSeconds));
        const totalYards = activity.distanceMeters / 0.9144;
        summary = {
          poolLengthValue,
          poolLengthUnit,
          poolLengthMeters,
          completedLaps: recordedLapCount,
          totalDistanceMeters: activity.distanceMeters,
          durationSeconds: safeDuration,
          averageLapDurationSeconds:
            recordedLapCount > 0 && safeDuration > 0
              ? Math.round((safeDuration / recordedLapCount) * 10) / 10
              : null,
          averagePaceSecPer100m:
            safeDuration > 0
              ? Math.round((safeDuration / (activity.distanceMeters / 100)) * 10) / 10
              : null,
          averagePaceSecPer100yd:
            safeDuration > 0 && totalYards > 0
              ? Math.round((safeDuration / (totalYards / 100)) * 10) / 10
              : null,
        };
      }
    } catch {
      summary = null;
    }
  }

  return {
    kind: 'swimming',
    activity,
    entryMode,
    poolLengthValue,
    poolLengthUnit,
    totalDurationSeconds: activity.durationSeconds,
    recordedLapCount,
    laps,
    summary,
  };
}

export function buildActivityDetailViewModel(params: {
  activity: ActivityDomainRecord;
  gpsPoints?: readonly StoredGpsPoint[];
  gymExercises?: readonly GymExerciseEntry[];
  swimSession?: StoredSwimSession | null;
}): ActivityDetailViewModel {
  if (params.activity.engineType === 'outdoor_gps') {
    return buildOutdoorDetail(params.activity, params.gpsPoints ?? []);
  }
  if (params.activity.sportType === 'gym') {
    return buildGymDetail(params.activity, params.gymExercises ?? []);
  }
  return buildSwimDetail(params.activity, params.swimSession ?? null);
}
