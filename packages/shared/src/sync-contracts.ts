import type { SwimPoolUnit } from './activity-engines';
import type { ActivityType, ActivityVisibility, TrackingEngineType } from './domain';
import type { MassUnit } from './units';

/**
 * Shared synchronization contracts used by mobile (SQLite outbox + SyncCoordinator)
 * and backend (NestJS ActivitySyncController + PostgreSQL/PostGIS).
 */

export const SYNC_QUEUE_STATES = [
  'pending',
  'uploading',
  'retry_wait',
  'synced',
  'failed',
  'conflict',
  'cancelled',
] as const;
export type SyncQueueState = (typeof SYNC_QUEUE_STATES)[number];

export const SYNC_PHASES = ['envelope', 'details', 'done'] as const;
export type SyncPhase = (typeof SYNC_PHASES)[number];

export const SYNC_ERROR_CATEGORIES = [
  'network_unavailable',
  'timeout',
  'auth_expired',
  'authorization_denied',
  'rate_limited',
  'server_unavailable',
  'invalid_payload',
  'version_conflict',
  'activity_deleted',
  'tombstone_confirmed',
  'idempotency_conflict',
  'permanent_validation',
] as const;
export type SyncErrorCategory = (typeof SYNC_ERROR_CATEGORIES)[number];

export const SYNC_LIMITS = {
  MAX_GPS_BATCH_SIZE: 250,
  MAX_GYM_EXERCISES: 60,
  MAX_GYM_SETS_PER_EXERCISE: 50,
  MAX_SWIM_LAPS: 500,
  MAX_RETRY_ATTEMPTS: 8,
  REQUEST_TIMEOUT_MS: 15_000,
} as const;

export const SYNC_PAGINATION_LIMITS = {
  DEFAULT_PAGE_SIZE: 25,
  MAX_PAGE_SIZE: 100,
} as const;

export interface CanonicalActivityResponse {
  serverId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  title: string;
  notes: string | null;
  startedAtUtc: string;
  endedAtUtc: string;
  localTimezone: string;
  elapsedSeconds: number;
  movingSeconds: number;
  distanceMeters: number;
  elevationGainMeters: number | null;
  visibility: ActivityVisibility;
  processingStatus: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  version: number;
  deletedAtUtc: string | null;
  updatedAtUtc: string;
}

export interface ListActivitiesQuery {
  limit?: number;
  cursor?: string;
  sportType?: ActivityType;
  updatedSinceUtc?: string;
  includeDeleted?: boolean;
}

export interface ListActivitiesResponse {
  items: CanonicalActivityResponse[];
  nextCursor: string | null;
  hasMore: boolean;
  serverTimeUtc: string;
}

export interface UpdateActivityRequest {
  expectedVersion: number;
  title?: string;
  notes?: string | null;
  visibility?: ActivityVisibility;
}

export interface UpdateActivityResponse {
  serverId: string;
  clientActivityId: string;
  title: string;
  notes: string | null;
  visibility: ActivityVisibility;
  serverVersion: number;
  deduplicated: boolean;
  updatedAtUtc: string;
}

export interface DeleteActivityResponse {
  serverId: string;
  clientActivityId: string;
  serverVersion: number;
  deletedAtUtc: string;
  deduplicated: boolean;
}

export interface VersionConflictErrorData {
  currentVersion: number;
  serverActivity?: CanonicalActivityResponse;
}

export interface ActivityDeletedErrorData {
  deletedAtUtc: string;
  serverVersion?: number;
  serverId?: string;
  clientActivityId?: string;
}

export type SyncServerSnapshot = CanonicalActivityResponse | ActivityDeletedErrorData;

/**
 * Queued payload for mobile `update` sync operations.
 * Distinguishes omitted `notes` (unchanged) from explicit `notes: null` (clear notes).
 */
export interface SyncUpdateQueuePayload {
  title?: string;
  notes?: string | null;
  visibility?: ActivityVisibility;
  expectedServerVersion?: number | null;
}

/**
 * Queued payload for mobile `delete` sync operations.
 */
export interface SyncDeleteQueuePayload {
  serverId?: string | null;
  expectedServerVersion?: number | null;
}

export interface SyncActivityEnvelopeRequest {
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  title: string;
  notes?: string | null;
  startedAtUtc: string;
  endedAtUtc: string;
  localTimezone?: string;
  durationSeconds: number;
  movingSeconds?: number;
  distanceMeters: number;
  elevationGainMeters?: number | null;
  avgSpeedMps?: number | null;
  visibility?: ActivityVisibility;
  clientVersion: number;
}

export interface SyncActivityAckResponse {
  serverId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  serverVersion: number;
  processingStatus: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  deduplicated: boolean;
  gpsSyncedPointCount: number;
  updatedAtUtc: string;
}

export interface SyncGpsPointDto {
  pointId: string;
  segmentIndex: number;
  sequenceNo: number;
  latitude: number;
  longitude: number;
  altitudeMeters?: number | null;
  horizontalAccuracyMeters?: number | null;
  verticalAccuracyMeters?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
  recordedAtUtc: string;
  isMocked?: boolean;
  gapAfter?: boolean;
}

export interface SyncGpsBatchRequest {
  points: SyncGpsPointDto[];
  isFinalBatch?: boolean;
  avgHorizontalAccuracyMeters?: number | null;
  gpsGapCount?: number;
}

export interface SyncGpsBatchResponse {
  activityId: string;
  receivedCount: number;
  insertedCount: number;
  duplicateCount: number;
  totalSyncedPoints: number;
  rawLengthMeters: number | null;
  processingStatus: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
}

export interface SyncGymSetDto {
  setOrder: number;
  reps: number;
  weightKg: number;
  weightUnit: MassUnit;
  isBodyweight: boolean;
  completed: boolean;
  notes?: string | null;
  recordedAtUtc: string;
}

export interface SyncGymExerciseDto {
  exerciseCatalogId: string;
  exerciseName: string;
  category: string;
  exerciseOrder: number;
  restSeconds?: number | null;
  notes?: string | null;
  sets: SyncGymSetDto[];
}

export interface SyncGymDetailsRequest {
  exercises: SyncGymExerciseDto[];
}

export interface SyncSwimLapDto {
  lapNumber: number;
  lapDurationSeconds: number;
  recordedAtUtc: string;
}

export interface SyncSwimDetailsRequest {
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  entryMode: 'live_timer' | 'manual';
  /** Optional explicit lap count when `entryMode === 'manual'` and no individual laps are fabricated. */
  manualLapCount?: number | null;
  /** Optional explicit total distance (meters) when `entryMode === 'manual'` and `laps` is empty. */
  manualDistanceMeters?: number | null;
  laps: SyncSwimLapDto[];
}

export interface SyncDetailsAckResponse {
  activityId: string;
  sportType: ActivityType;
  processingStatus: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  persistedCount: number;
  derivedDistanceMeters?: number;
  derivedAvgPaceSecPer100m?: number | null;
  updatedAtUtc: string;
}

export interface ActivitySyncStatusResponse {
  serverId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  serverVersion: number;
  processingStatus: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  gpsSyncedPointCount: number;
  gymExerciseCount: number;
  swimLapCount: number;
  updatedAtUtc: string;
}

export interface ActivityDetailsResponse {
  activityId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  serverVersion: number;
  gpsPoints?: SyncGpsPointDto[];
  gymExercises?: SyncGymExerciseDto[];
  swimSession?: SyncSwimDetailsRequest | null;
  updatedAtUtc: string;
}

export function buildCanonicalActivityIdentityKey(input: {
  sportType: ActivityType;
  engineType: TrackingEngineType;
  startedAtUtc: string;
}): string {
  const startIso = new Date(input.startedAtUtc).toISOString();
  return `${input.sportType}|${input.engineType}|${startIso}`;
}
