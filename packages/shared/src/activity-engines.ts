import type {
  ActivityLifecycleStatus,
  ActivityMetadata,
} from './activity-contracts';
import type { IndoorManualActivity, OutdoorGpsActivity } from './domain';

/**
 * Location & Outdoor GPS Engine Interfaces (NO implementation in Milestone 05).
 * Actual foreground/background tracking connects in subsequent milestones.
 */
export type LocationPermissionStatus =
  | 'undetermined'
  | 'granted_foreground'
  | 'granted_background'
  | 'approximate_only'
  | 'denied'
  | 'permanently_denied';

export interface OutdoorGpsPoint {
  segmentIndex: number;
  sequenceNo: number;
  latitude: number;
  longitude: number;
  altitudeMeters: number | null;
  horizontalAccuracyMeters: number | null;
  verticalAccuracyMeters: number | null;
  speedMps: number | null;
  recordedAtUtc: string;
  isMocked?: boolean;
  gapAfter?: boolean;
}

export interface OutdoorGpsSessionSnapshot {
  sessionUuid: string;
  sportType: OutdoorGpsActivity;
  status: ActivityLifecycleStatus;
  elapsedSeconds: number;
  pausedSeconds: number;
  distanceMeters: number;
  elevationGainMeters: number;
  pointCount: number;
  gpsSignalLost: boolean;
}

export interface OutdoorGpsActivityEngine {
  readonly engineType: 'outdoor_gps';
  checkLocationPermission(): Promise<LocationPermissionStatus>;
  requestLocationPermission(background: boolean): Promise<LocationPermissionStatus>;
  startSession(sportType: OutdoorGpsActivity, sessionUuid: string): Promise<OutdoorGpsSessionSnapshot>;
  pauseSession(sessionUuid: string): Promise<OutdoorGpsSessionSnapshot>;
  resumeSession(sessionUuid: string): Promise<OutdoorGpsSessionSnapshot>;
  finishSession(sessionUuid: string): Promise<{
    snapshot: OutdoorGpsSessionSnapshot;
    metadata: ActivityMetadata;
    points: readonly OutdoorGpsPoint[];
  }>;
  discardSession(sessionUuid: string): Promise<void>;
  getSnapshot(sessionUuid: string): Promise<OutdoorGpsSessionSnapshot | null>;
}

/**
 * Indoor Manual Engine Interfaces (NO GPS dependency; NO implementation in Milestone 05).
 * Covers Gym (exercises, sets, reps, weights) and Swimming (pool length, laps, distance).
 */
export type SwimPoolUnit = 'm' | 'yd';

export interface GymSetDraft {
  setOrder: number;
  reps: number;
  weightKg: number;
  isBodyweight: boolean;
  completed: boolean;
  displayUnitHint: 'kg' | 'lb';
}

export interface GymExerciseDraft {
  exerciseId: string;
  exerciseName: string;
  exerciseOrder: number;
  restSeconds: number | null;
  notes?: string | null;
  sets: GymSetDraft[];
}

export interface GymWorkoutDraft {
  kind: 'gym';
  durationSeconds: number;
  exercises: GymExerciseDraft[];
}

export interface SwimSessionDraft {
  kind: 'swimming';
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  poolLengthMeters: number;
  lapCount: number;
  distanceMeters: number;
  durationSeconds: number;
  entryMode: 'live_timer' | 'manual';
}

export type IndoorWorkoutDraft = GymWorkoutDraft | SwimSessionDraft;

export interface IndoorManualActivityEngine {
  readonly engineType: 'indoor_manual';
  createDraft(sportType: IndoorManualActivity, sessionUuid: string): Promise<IndoorWorkoutDraft>;
  saveDraft(sessionUuid: string, draft: IndoorWorkoutDraft): Promise<void>;
  getDraft(sessionUuid: string): Promise<IndoorWorkoutDraft | null>;
  computeSwimDistanceMeters(poolLengthValue: number, poolLengthUnit: SwimPoolUnit, lapCount: number): number;
  finishDraft(sessionUuid: string): Promise<{
    draft: IndoorWorkoutDraft;
    durationSeconds: number;
    distanceMeters: number;
    metadata: ActivityMetadata;
  }>;
  discardDraft(sessionUuid: string): Promise<void>;
}
