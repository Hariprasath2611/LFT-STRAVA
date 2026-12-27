import {
  getTrackingEngineForActivity,
  type ActivityDomainRecord,
  type ActivityType,
} from '@lft-strava/shared';
import { buildActivityDetailViewModel } from '../src/features/activity/activityDetailsDomain';
import {
  formatActivityDateTimeRange,
  formatActivityDuration,
  formatDistanceValue,
  formatElevationValue,
  formatOutdoorPace,
  formatSpeedValue,
  formatSportLabel,
  formatSyncStatusLabel,
  formatVisibilityLabel,
} from '../src/features/activity/activityFormatters';
import {
  computeElevationLossMeters,
  computeMovingDurationFromGpsPoints,
  computeSportPerformanceSummary,
  evaluatePersonalRecordCandidates,
} from '../src/features/activity/performanceFoundation';
import type { GymExerciseEntry } from '../src/features/indoor/gymDomain';
import type { StoredGpsPoint } from '../src/services/storage/localGpsPointRepository';
import type { StoredSwimSession } from '../src/services/storage/localIndoorRepository';

function makeActivity(
  overrides: Partial<ActivityDomainRecord> & { sportType: ActivityType },
): ActivityDomainRecord {
  const sportType = overrides.sportType;
  return {
    id: overrides.id ?? `act-${sportType}`,
    userId: overrides.userId ?? 'user-1',
    clientActivityId: overrides.clientActivityId ?? `client-${overrides.id ?? sportType}`,
    sportType,
    engineType: overrides.engineType ?? getTrackingEngineForActivity(sportType),
    status: overrides.status ?? 'completed',
    title: overrides.title ?? `Test ${sportType}`,
    notes: overrides.notes ?? null,
    visibility: overrides.visibility ?? 'only_me',
    startedAtUtc: overrides.startedAtUtc ?? '2026-12-26T06:00:00.000Z',
    endedAtUtc: overrides.endedAtUtc ?? '2026-12-26T06:30:00.000Z',
    localDate: overrides.localDate ?? '2026-12-26',
    localTimezone: overrides.localTimezone ?? 'UTC',
    durationSeconds: overrides.durationSeconds ?? 1800,
    distanceMeters: overrides.distanceMeters ?? 0,
    distanceUnit: overrides.distanceUnit ?? 'km',
    metadata: overrides.metadata ?? {},
    syncStatus: overrides.syncStatus ?? 'pending',
    version: overrides.version ?? 1,
    serverId: overrides.serverId ?? null,
    serverVersion: overrides.serverVersion ?? null,
    createdAtUtc: overrides.createdAtUtc ?? '2026-12-26T06:00:00.000Z',
    updatedAtUtc: overrides.updatedAtUtc ?? '2026-12-26T06:30:00.000Z',
    deletedAtUtc: overrides.deletedAtUtc ?? null,
  };
}

function makeGpsPoint(overrides: Partial<StoredGpsPoint> & {
  pointId: string;
  sequenceNo: number;
  latitude: number;
  longitude: number;
  recordedAtUtc: string;
}): StoredGpsPoint {
  return {
    pointId: overrides.pointId,
    sessionUuid: overrides.sessionUuid ?? 'sess-1',
    activityId: overrides.activityId ?? 'act-run',
    segmentIndex: overrides.segmentIndex ?? 0,
    sequenceNo: overrides.sequenceNo,
    latitude: overrides.latitude,
    longitude: overrides.longitude,
    altitudeMeters: overrides.altitudeMeters ?? null,
    horizontalAccuracyMeters: overrides.horizontalAccuracyMeters ?? 8,
    verticalAccuracyMeters: overrides.verticalAccuracyMeters ?? null,
    speedMps: overrides.speedMps ?? null,
    headingDeg: overrides.headingDeg ?? null,
    recordedAtUtc: overrides.recordedAtUtc,
    isMocked: overrides.isMocked ?? false,
    gapAfter: overrides.gapAfter ?? false,
    accepted: overrides.accepted ?? true,
    rejectionReason: overrides.rejectionReason ?? null,
  };
}

describe('Activity formatters', () => {
  it('formats labels, valid metrics, and unavailable/invalid values honestly as em-dash', () => {
    expect(formatSportLabel('running')).toBe('Running');
    expect(formatSportLabel('swimming')).toBe('Swimming');
    expect(formatVisibilityLabel('only_me')).toBe('Only me');
    expect(formatVisibilityLabel('followers_only')).toBe('Followers only');
    expect(formatVisibilityLabel('everyone')).toBe('Everyone');
    expect(formatSyncStatusLabel('local_only')).toBe('Local only');
    expect(formatSyncStatusLabel('pending')).toBe('Sync pending');
    expect(formatSyncStatusLabel('synced')).toBe('Synced');
    expect(formatSyncStatusLabel('conflict')).toBe('Conflict');

    expect(formatActivityDuration(3665)).toBe('1:01:05');
    expect(formatActivityDuration(0)).toBe('00:00');
    expect(formatActivityDuration(null)).toBe('—');
    expect(formatActivityDuration(-10)).toBe('—');
    expect(formatActivityDuration(Number.NaN)).toBe('—');

    expect(formatDistanceValue(5000, 'km')).toBe('5.00 km');
    expect(formatDistanceValue(1609.344, 'mi')).toBe('1.00 mi');
    expect(formatDistanceValue(null, 'km')).toBe('—');
    expect(formatDistanceValue(-5, 'km')).toBe('—');

    expect(formatSpeedValue(3, 'km')).toBe('10.8 km/h');
    expect(formatSpeedValue(0, 'km')).toBe('—');
    expect(formatSpeedValue(undefined, 'mi')).toBe('—');

    expect(formatElevationValue(123.6, 'm')).toBe('124 m');
    expect(formatElevationValue(100, 'ft')).toBe('328 ft');
    expect(formatElevationValue(null, 'm')).toBe('—');
    expect(formatElevationValue(-2, 'm')).toBe('—');

    expect(formatOutdoorPace(300, 'km')).toBe('5:00 /km');
    expect(formatOutdoorPace(null, 'km')).toBe('—');
    expect(formatOutdoorPace(undefined, 'mi')).toBe('—');
  });

  it('formats timezone-aware activity date/time ranges and handles invalid dates', () => {
    const range = formatActivityDateTimeRange(
      '2026-12-26T06:15:00.000Z',
      '2026-12-26T07:05:00.000Z',
      'UTC',
    );
    expect(range.dateLabel).toContain('2026');
    expect(range.timeRangeLabel).toBe('06:15 – 07:05 (UTC)');

    const openEnded = formatActivityDateTimeRange('2026-12-26T06:15:00.000Z', null, 'UTC');
    expect(openEnded.timeRangeLabel).toBe('06:15 · UTC');

    const bad = formatActivityDateTimeRange('not-a-date', null, 'UTC');
    expect(bad).toEqual({ dateLabel: '—', timeRangeLabel: '—' });
  });
});

describe('Performance calculations & Personal Record foundation', () => {
  it('computes conservative elevation loss with hysteresis and null when fewer than 2 readings exist', () => {
    expect(computeElevationLossMeters([100])).toBeNull();
    expect(computeElevationLossMeters([null, undefined])).toBeNull();
    // Noise within hysteresis ignored; clear descent of 10m + 8m counted
    expect(computeElevationLossMeters([100, 99, 101, 90, 92, 82], 4)).toBe(18);
  });

  it('computes moving duration strictly from contiguous accepted GPS segments', () => {
    const basePts: StoredGpsPoint[] = [
      makeGpsPoint({
        pointId: 'p1',
        sequenceNo: 1,
        latitude: 12.9716,
        longitude: 77.5946,
        recordedAtUtc: '2026-12-26T06:00:00.000Z',
      }),
      // ~111m north over 30s (~3.7 m/s -> moving)
      makeGpsPoint({
        pointId: 'p2',
        sequenceNo: 2,
        latitude: 12.9726,
        longitude: 77.5946,
        recordedAtUtc: '2026-12-26T06:00:30.000Z',
      }),
      // Stationary for 30s (~0 m/s -> excluded)
      makeGpsPoint({
        pointId: 'p3',
        sequenceNo: 3,
        latitude: 12.9726,
        longitude: 77.5946,
        recordedAtUtc: '2026-12-26T06:01:00.000Z',
        gapAfter: true,
      }),
      // After gap in new segment (delta from p3 must NOT count)
      makeGpsPoint({
        pointId: 'p4',
        sequenceNo: 4,
        segmentIndex: 1,
        latitude: 12.9756,
        longitude: 77.5946,
        recordedAtUtc: '2026-12-26T06:05:00.000Z',
      }),
      // ~111m north over 20s (~5.5 m/s -> moving)
      makeGpsPoint({
        pointId: 'p5',
        sequenceNo: 5,
        segmentIndex: 1,
        latitude: 12.9766,
        longitude: 77.5946,
        recordedAtUtc: '2026-12-26T06:05:20.000Z',
      }),
    ];

    expect(computeMovingDurationFromGpsPoints(basePts, 0.5)).toBe(50);
    expect(computeMovingDurationFromGpsPoints([basePts[0]!], 0.5)).toBeNull();
  });

  it('returns empty PRs when no eligible completed activities exist and excludes discarded/deleted rows', () => {
    expect(evaluatePersonalRecordCandidates([])).toEqual([]);
    const ineligible = [
      makeActivity({ id: 'd1', sportType: 'running', status: 'discarded', distanceMeters: 10000 }),
      makeActivity({
        id: 'd2',
        sportType: 'running',
        status: 'completed',
        deletedAtUtc: '2026-12-26T08:00:00.000Z',
        distanceMeters: 15000,
      }),
      makeActivity({ id: 'd3', sportType: 'cycling', status: 'in_progress', distanceMeters: 20000 }),
    ];
    expect(evaluatePersonalRecordCandidates(ineligible)).toEqual([]);
  });

  it('isolates PR candidates per sport and emits sport-specific records without cross-sport comparisons', () => {
    const activities = [
      makeActivity({
        id: 'run-short',
        sportType: 'running',
        distanceMeters: 3000,
        durationSeconds: 900,
      }),
      makeActivity({
        id: 'run-long',
        sportType: 'running',
        distanceMeters: 10000,
        durationSeconds: 3200,
      }),
      makeActivity({
        id: 'hike-1',
        sportType: 'hiking',
        distanceMeters: 8000,
        durationSeconds: 7200,
        metadata: { elevationGainMeters: 640 },
      }),
      makeActivity({
        id: 'swim-1',
        sportType: 'swimming',
        distanceMeters: 1500,
        durationSeconds: 2100,
      }),
      makeActivity({
        id: 'gym-1',
        sportType: 'gym',
        durationSeconds: 2700,
        metadata: { exerciseCount: 5, setCount: 18 },
      }),
    ];

    const prs = evaluatePersonalRecordCandidates(activities);
    expect(prs.find((p) => p.sportType === 'running' && p.metric === 'longest_distance')?.activityId).toBe(
      'run-long',
    );
    expect(prs.find((p) => p.sportType === 'running' && p.metric === 'longest_duration')?.activityId).toBe(
      'run-long',
    );
    expect(prs.find((p) => p.sportType === 'hiking' && p.metric === 'highest_elevation_gain')?.value).toBe(
      640,
    );
    expect(prs.find((p) => p.sportType === 'swimming' && p.metric === 'longest_swim')?.value).toBe(
      1500,
    );
    expect(
      prs.find((p) => p.sportType === 'gym' && p.metric === 'highest_gym_completed_sets')?.value,
    ).toBe(18);
    // Gym never gets longest_distance; swimming never gets longest_distance
    expect(prs.some((p) => p.sportType === 'gym' && p.metric === 'longest_distance')).toBe(false);
    expect(prs.some((p) => p.sportType === 'swimming' && p.metric === 'longest_distance')).toBe(false);

    const runSummary = computeSportPerformanceSummary(activities, 'running');
    expect(runSummary.completedCount).toBe(2);
    expect(runSummary.totalDistanceMeters).toBe(13000);
    expect(runSummary.totalDurationSeconds).toBe(4100);
    expect(runSummary.totalElevationGainMeters).toBeNull();
  });
});

describe('ActivityDetail view-model builder across all 6 sports', () => {
  it('shows pace for running/walking/hiking, hides pace for cycling, and handles missing GPS gracefully', () => {
    const pts: StoredGpsPoint[] = [
      makeGpsPoint({
        pointId: 'p1',
        sequenceNo: 1,
        latitude: 12.9716,
        longitude: 77.5946,
        altitudeMeters: 900,
        horizontalAccuracyMeters: 6,
        recordedAtUtc: '2026-12-26T06:00:00.000Z',
      }),
      makeGpsPoint({
        pointId: 'p2',
        sequenceNo: 2,
        latitude: 12.9806,
        longitude: 77.5946,
        altitudeMeters: 912,
        horizontalAccuracyMeters: 8,
        recordedAtUtc: '2026-12-26T06:05:00.000Z',
      }),
      makeGpsPoint({
        pointId: 'p3',
        sequenceNo: 3,
        latitude: 12.9806,
        longitude: 77.5946,
        accepted: false,
        rejectionReason: 'poor_accuracy',
        recordedAtUtc: '2026-12-26T06:05:10.000Z',
      }),
    ];

    const runVm = buildActivityDetailViewModel({
      activity: makeActivity({ sportType: 'running', durationSeconds: 300, distanceMeters: 500 }),
      gpsPoints: pts,
    });
    expect(runVm.kind).toBe('outdoor');
    if (runVm.kind === 'outdoor') {
      expect(runVm.showPace).toBe(true);
      expect(runVm.avgPaceSecPerKm).not.toBeNull();
      expect(runVm.gpsQuality).toBe('high');
      expect(runVm.hasRouteData).toBe(true);
      expect(runVm.acceptedPointCount).toBe(2);
      expect(runVm.rejectedPointCount).toBe(1);
      expect(runVm.elevationGainMeters).toBe(12);
      expect(runVm.elevationLossMeters).toBe(0);
    }

    const walkVm = buildActivityDetailViewModel({
      activity: makeActivity({ sportType: 'walking', distanceMeters: 1500, durationSeconds: 1200 }),
      gpsPoints: [],
    });
    expect(walkVm.kind).toBe('outdoor');
    if (walkVm.kind === 'outdoor') {
      expect(walkVm.showPace).toBe(true);
      expect(walkVm.hasRouteData).toBe(false);
      expect(walkVm.gpsQuality).toBe('none');
      expect(walkVm.elevationGainMeters).toBeNull();
      expect(walkVm.elevationLossMeters).toBeNull();
    }

    const hikeVm = buildActivityDetailViewModel({
      activity: makeActivity({
        sportType: 'hiking',
        distanceMeters: 6000,
        durationSeconds: 5400,
        metadata: { elevationGainMeters: 410 },
      }),
      gpsPoints: [],
    });
    expect(hikeVm.kind).toBe('outdoor');
    if (hikeVm.kind === 'outdoor') {
      expect(hikeVm.showPace).toBe(true);
      expect(hikeVm.elevationGainMeters).toBe(410);
      expect(hikeVm.elevationLossMeters).toBeNull();
    }

    const cycleVm = buildActivityDetailViewModel({
      activity: makeActivity({ sportType: 'cycling', distanceMeters: 20000, durationSeconds: 3600 }),
      gpsPoints: pts,
    });
    expect(cycleVm.kind).toBe('outdoor');
    if (cycleVm.kind === 'outdoor') {
      expect(cycleVm.showPace).toBe(false);
      expect(cycleVm.avgPaceSecPerKm).toBeNull();
    }
  });

  it('orders gym exercises and sets, preserves original weight unit, and excludes incomplete sets from volume', () => {
    const exercises: GymExerciseEntry[] = [
      {
        id: 'ex-2',
        exerciseCatalogId: 'squats',
        exerciseName: 'Squats',
        category: 'Legs',
        exerciseOrder: 2,
        restSeconds: 120,
        notes: 'Deep reps',
        sets: [
          {
            id: 's-2',
            setOrder: 2,
            reps: 8,
            weightKg: 45.359,
            weightUnit: 'lb',
            isBodyweight: false,
            completed: false,
            notes: null,
            recordedAtUtc: '2026-12-26T06:20:00.000Z',
          },
          {
            id: 's-1',
            setOrder: 1,
            reps: 10,
            weightKg: 45.359,
            weightUnit: 'lb',
            isBodyweight: false,
            completed: true,
            notes: null,
            recordedAtUtc: '2026-12-26T06:15:00.000Z',
          },
        ],
      },
      {
        id: 'ex-1',
        exerciseCatalogId: 'push-ups',
        exerciseName: 'Push-ups',
        category: 'Chest',
        exerciseOrder: 1,
        restSeconds: 60,
        notes: null,
        sets: [
          {
            id: 's-0',
            setOrder: 1,
            reps: 15,
            weightKg: 0,
            weightUnit: 'kg',
            isBodyweight: true,
            completed: true,
            notes: null,
            recordedAtUtc: '2026-12-26T06:05:00.000Z',
          },
        ],
      },
    ];

    const vm = buildActivityDetailViewModel({
      activity: makeActivity({ sportType: 'gym', durationSeconds: 2400 }),
      gymExercises: exercises,
    });
    expect(vm.kind).toBe('gym');
    if (vm.kind === 'gym') {
      expect(vm.exercises.map((e) => e.exerciseName)).toEqual(['Push-ups', 'Squats']);
      expect(vm.exercises[1]?.sets.map((s) => s.setOrder)).toEqual([1, 2]);
      expect(vm.exercises[1]?.sets[0]?.weightUnit).toBe('lb');
      expect(vm.summary.completedSetCount).toBe(2);
      expect(vm.summary.totalCompletedReps).toBe(25);
      // Only completed Squat set contributes to external volume (10 * 45.359 kg)
      expect(vm.summary.totalVolumeKg).toBeCloseTo(453.59, 1);
    }
  });

  it('orders swimming laps and preserves original pool unit (yd and m)', () => {
    const swimSession: StoredSwimSession = {
      sessionUuid: 'sess-swim',
      activityId: 'act-swim',
      poolLengthValue: 25,
      poolLengthUnit: 'yd',
      poolLengthMeters: 22.86,
      entryMode: 'live_timer',
      laps: [
        { id: 'l2', lapNumber: 2, lapDurationSeconds: 26, recordedAtUtc: '2026-12-26T06:02:00Z' },
        { id: 'l1', lapNumber: 1, lapDurationSeconds: 24, recordedAtUtc: '2026-12-26T06:01:00Z' },
      ],
    };

    const vm = buildActivityDetailViewModel({
      activity: makeActivity({ sportType: 'swimming', durationSeconds: 50, distanceMeters: 45.72 }),
      swimSession,
    });
    expect(vm.kind).toBe('swimming');
    if (vm.kind === 'swimming') {
      expect(vm.poolLengthValue).toBe(25);
      expect(vm.poolLengthUnit).toBe('yd');
      expect(vm.laps.map((l) => l.lapNumber)).toEqual([1, 2]);
      expect(vm.summary?.averageLapDurationSeconds).toBe(25);
      expect(vm.summary?.averagePaceSecPer100yd).toBe(100);
      expect(vm.summary?.averagePaceSecPer100m).not.toBeNull();
    }
  });
});
