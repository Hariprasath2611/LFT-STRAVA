import {
  SYNC_LIMITS,
  type ActivityDomainRecord,
  type SyncActivityEnvelopeRequest,
  type SyncGpsBatchRequest,
  type SyncGpsPointDto,
  type SyncGymDetailsRequest,
  type SyncSwimDetailsRequest,
} from '@lft-strava/shared';
import type { GymExerciseEntry } from '../../features/indoor/gymDomain';
import type { StoredGpsPoint } from '../storage/localGpsPointRepository';
import type { StoredSwimSession } from '../storage/localIndoorRepository';

export function buildEnvelopePayload(activity: ActivityDomainRecord): SyncActivityEnvelopeRequest {
  const endedAtUtc = activity.endedAtUtc ?? activity.startedAtUtc;
  return {
    clientActivityId: activity.clientActivityId,
    sportType: activity.sportType,
    engineType: activity.engineType,
    title: activity.title.trim(),
    notes: activity.notes ?? null,
    startedAtUtc: activity.startedAtUtc,
    endedAtUtc,
    localTimezone: activity.localTimezone || 'UTC',
    durationSeconds: Math.max(0, Math.round(activity.durationSeconds)),
    movingSeconds: Math.max(0, Math.round(activity.durationSeconds)),
    distanceMeters: activity.sportType === 'gym' ? 0 : Math.max(0, activity.distanceMeters),
    elevationGainMeters:
      activity.engineType === 'outdoor_gps'
        ? (activity.metadata.elevationGainMeters ?? null)
        : null,
    avgSpeedMps: activity.metadata.avgSpeedMps ?? null,
    visibility: activity.visibility,
    clientVersion: activity.version,
  };
}

/**
 * Slices ONLY accepted GPS points in deterministic (segmentIndex, sequenceNo) order
 * into bounded batches so retries resume cleanly from `cursorOffset`.
 */
export function buildGpsBatchPayloads(
  allPoints: readonly StoredGpsPoint[],
  cursorOffset = 0,
  batchSize: number = SYNC_LIMITS.MAX_GPS_BATCH_SIZE,
): Array<{ startOffset: number; endOffset: number; request: SyncGpsBatchRequest }> {
  const accepted = allPoints
    .filter((p) => p.accepted)
    .sort((a, b) => a.segmentIndex - b.segmentIndex || a.sequenceNo - b.sequenceNo);

  if (accepted.length === 0 || cursorOffset >= accepted.length) {
    return [];
  }

  const accuracyValues = accepted
    .map((p) => p.horizontalAccuracyMeters)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  const avgHorizontalAccuracyMeters =
    accuracyValues.length > 0
      ? Math.round(
          (accuracyValues.reduce((sum, v) => sum + v, 0) / accuracyValues.length) * 10,
        ) / 10
      : null;
  const gpsGapCount = accepted.filter((p) => p.gapAfter).length;

  const batches: Array<{ startOffset: number; endOffset: number; request: SyncGpsBatchRequest }> = [];
  for (let offset = Math.max(0, cursorOffset); offset < accepted.length; offset += batchSize) {
    const slice = accepted.slice(offset, offset + batchSize);
    const endOffset = offset + slice.length;
    const isFinalBatch = endOffset >= accepted.length;
    const points: SyncGpsPointDto[] = slice.map((p) => ({
      pointId: p.pointId,
      segmentIndex: p.segmentIndex,
      sequenceNo: p.sequenceNo,
      latitude: p.latitude,
      longitude: p.longitude,
      altitudeMeters: p.altitudeMeters,
      horizontalAccuracyMeters: p.horizontalAccuracyMeters,
      verticalAccuracyMeters: p.verticalAccuracyMeters,
      speedMps: p.speedMps,
      headingDeg: p.headingDeg,
      recordedAtUtc: p.recordedAtUtc,
      isMocked: p.isMocked,
      gapAfter: p.gapAfter,
    }));
    batches.push({
      startOffset: offset,
      endOffset,
      request: {
        points,
        isFinalBatch,
        avgHorizontalAccuracyMeters,
        gpsGapCount,
      },
    });
  }

  return batches;
}

export function buildGymDetailsPayload(exercises: readonly GymExerciseEntry[]): SyncGymDetailsRequest {
  const ordered = [...exercises].sort((a, b) => a.exerciseOrder - b.exerciseOrder);
  return {
    exercises: ordered.map((ex) => ({
      exerciseCatalogId: ex.exerciseCatalogId,
      exerciseName: ex.exerciseName,
      category: ex.category,
      exerciseOrder: ex.exerciseOrder,
      restSeconds: ex.restSeconds,
      notes: ex.notes,
      sets: [...ex.sets]
        .sort((a, b) => a.setOrder - b.setOrder)
        .map((s) => ({
          setOrder: s.setOrder,
          reps: s.reps,
          weightKg: s.isBodyweight ? 0 : s.weightKg,
          weightUnit: s.weightUnit,
          isBodyweight: s.isBodyweight,
          completed: s.completed,
          notes: s.notes,
          recordedAtUtc: s.recordedAtUtc,
        })),
    })),
  };
}

export function buildSwimDetailsPayload(
  activity: ActivityDomainRecord,
  session: StoredSwimSession | null,
): SyncSwimDetailsRequest | null {
  const poolLengthValue = session?.poolLengthValue ?? activity.metadata.poolLengthValue ?? null;
  const poolLengthUnit = session?.poolLengthUnit ?? activity.metadata.poolLengthUnit ?? null;
  if (poolLengthValue === null || poolLengthUnit === null) {
    return null;
  }

  const orderedLaps = session
    ? [...session.laps].sort((a, b) => a.lapNumber - b.lapNumber)
    : [];
  const entryMode = session?.entryMode ?? 'manual';
  const isManualNoLaps = entryMode === 'manual' && orderedLaps.length === 0;

  return {
    poolLengthValue,
    poolLengthUnit,
    entryMode,
    ...(isManualNoLaps
      ? {
          manualLapCount:
            typeof activity.metadata.lapCount === 'number' && activity.metadata.lapCount >= 0
              ? activity.metadata.lapCount
              : 0,
          manualDistanceMeters:
            activity.distanceMeters > 0 ? activity.distanceMeters : null,
        }
      : {}),
    laps: orderedLaps.map((lap) => ({
      lapNumber: lap.lapNumber,
      lapDurationSeconds: lap.lapDurationSeconds,
      recordedAtUtc: lap.recordedAtUtc,
    })),
  };
}
