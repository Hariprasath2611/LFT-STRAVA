import {
  ALL_ACTIVITIES,
  getTrackingEngineForActivity,
  type ActivityType,
  type ActivityVisibility,
  type TrackingEngineType,
} from './domain';
import type { ActivityDeletedSource, ConflictServerSnapshot } from './conflict-contracts';
import type { DistanceUnit } from './units';

/**
 * Activity recording & persistence lifecycle states.
 * Note: `paused` is intentionally distinct from `completed` and must never be treated as finished.
 */
export const ACTIVITY_LIFECYCLE_STATUSES = [
  'created',
  'in_progress',
  'paused',
  'completed',
  'discarded',
] as const;
export type ActivityLifecycleStatus = (typeof ACTIVITY_LIFECYCLE_STATUSES)[number];

/**
 * Local-to-server synchronization states (ADR-005).
 * An activity must only transition to `synced` after server confirmation.
 */
export const ACTIVITY_SYNC_STATUSES = [
  'local_only',
  'pending',
  'uploading',
  'synced',
  'failed',
  'conflict',
] as const;
export type ActivitySyncStatus = (typeof ACTIVITY_SYNC_STATUSES)[number];

export const SYNC_OPERATION_TYPES = ['create', 'update', 'delete'] as const;
export type SyncOperationType = (typeof SYNC_OPERATION_TYPES)[number];

export const ALLOWED_ACTIVITY_TRANSITIONS: Readonly<
  Record<ActivityLifecycleStatus, readonly ActivityLifecycleStatus[]>
> = {
  created: ['in_progress', 'discarded'],
  in_progress: ['paused', 'completed', 'discarded'],
  paused: ['in_progress', 'completed', 'discarded'],
  completed: [],
  discarded: [],
};

export class InvalidActivityTransitionError extends Error {
  constructor(
    public readonly from: ActivityLifecycleStatus,
    public readonly to: ActivityLifecycleStatus,
  ) {
    super(`Invalid activity lifecycle transition from "${from}" to "${to}".`);
    this.name = 'InvalidActivityTransitionError';
  }
}

export class SportEngineMismatchError extends Error {
  constructor(
    public readonly sportType: ActivityType,
    public readonly engineType: TrackingEngineType,
  ) {
    super(
      `Sport "${sportType}" requires engine "${getTrackingEngineForActivity(sportType)}", not "${engineType}".`,
    );
    this.name = 'SportEngineMismatchError';
  }
}

export function canTransitionActivityStatus(
  from: ActivityLifecycleStatus,
  to: ActivityLifecycleStatus,
): boolean {
  return ALLOWED_ACTIVITY_TRANSITIONS[from].includes(to);
}

export function transitionActivityStatus(
  from: ActivityLifecycleStatus,
  to: ActivityLifecycleStatus,
): ActivityLifecycleStatus {
  if (!canTransitionActivityStatus(from, to)) {
    throw new InvalidActivityTransitionError(from, to);
  }
  return to;
}

export function isActivityCompleted(status: ActivityLifecycleStatus): boolean {
  return status === 'completed';
}

export function isActivityRecoverable(status: ActivityLifecycleStatus): boolean {
  return status === 'created' || status === 'in_progress' || status === 'paused';
}

export function isSupportedActivityType(value: string): value is ActivityType {
  return (ALL_ACTIVITIES as readonly string[]).includes(value);
}

export function validateSportMatchesEngine(
  sportType: ActivityType,
  engineType: TrackingEngineType,
): void {
  const expected = getTrackingEngineForActivity(sportType);
  if (engineType !== expected) {
    throw new SportEngineMismatchError(sportType, engineType);
  }
}

export function assertValidUtcTimeRange(startedAtUtc: string, endedAtUtc: string | null): void {
  const startMs = Date.parse(startedAtUtc);
  if (Number.isNaN(startMs)) {
    throw new Error(`Invalid UTC startedAtUtc timestamp: "${startedAtUtc}".`);
  }
  if (endedAtUtc !== null) {
    const endMs = Date.parse(endedAtUtc);
    if (Number.isNaN(endMs)) {
      throw new Error(`Invalid UTC endedAtUtc timestamp: "${endedAtUtc}".`);
    }
    if (endMs < startMs) {
      throw new Error('Activity endedAtUtc cannot precede startedAtUtc.');
    }
  }
}

/**
 * Formats an ISO UTC timestamp into a YYYY-MM-DD local calendar key for reporting.
 */
export function deriveLocalDateKey(utcIso: string, timeZone = 'UTC'): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid timestamp for local date derivation: "${utcIso}".`);
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Minimal, architecture-backed activity metadata envelope.
 * Outdoor GPS metrics and indoor gym/swimming fields stay optional and nullable.
 */
export interface ActivityMetadata {
  elevationGainMeters?: number | null;
  avgSpeedMps?: number | null;
  avgPaceSecPerKm?: number | null;
  estimatedCaloriesKcal?: number | null;
  gpsGapCount?: number | null;
  // Swimming (preserved in original units per REC-06)
  poolLengthValue?: number | null;
  poolLengthUnit?: 'm' | 'yd' | null;
  lapCount?: number | null;
  swimEntryMode?: 'live_timer' | 'manual' | null;
  // Gym summary counts
  exerciseCount?: number | null;
  setCount?: number | null;
}

export interface ActivityDomainRecord {
  id: string;
  userId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  status: ActivityLifecycleStatus;
  title: string;
  notes: string | null;
  startedAtUtc: string;
  endedAtUtc: string | null;
  localDate: string;
  localTimezone: string;
  durationSeconds: number;
  distanceMeters: number;
  distanceUnit: DistanceUnit;
  metadata: ActivityMetadata;
  visibility: ActivityVisibility;
  syncStatus: ActivitySyncStatus;
  version: number;
  serverId: string | null;
  serverVersion: number | null;
  baseServerSnapshot?: ConflictServerSnapshot | null;
  lastSyncedAtUtc?: string | null;
  deletedSource?: ActivityDeletedSource | null;
  deletedAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CreateLocalActivityInput {
  id?: string;
  userId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType?: TrackingEngineType;
  title: string;
  notes?: string | null;
  startedAtUtc: string;
  endedAtUtc?: string | null;
  localTimezone?: string;
  durationSeconds?: number;
  distanceMeters?: number;
  distanceUnit?: DistanceUnit;
  metadata?: ActivityMetadata;
  visibility?: ActivityVisibility;
  status?: ActivityLifecycleStatus;
}

export interface UpdateLocalActivityInput {
  expectedVersion: number;
  title?: string;
  notes?: string | null;
  visibility?: ActivityVisibility;
  durationSeconds?: number;
  distanceMeters?: number;
  distanceUnit?: DistanceUnit;
  metadata?: ActivityMetadata;
}

export interface CompleteLocalActivityInput {
  expectedVersion: number;
  endedAtUtc: string;
  durationSeconds: number;
  distanceMeters?: number;
  title?: string;
  notes?: string | null;
  metadata?: ActivityMetadata;
}

export interface ActivityHistoryFilter {
  sportType?: ActivityType;
  engineType?: TrackingEngineType;
  status?: ActivityLifecycleStatus;
  syncStatus?: ActivitySyncStatus;
  dateFrom?: string;
  dateTo?: string;
  searchQuery?: string;
  sortOrder?: 'desc' | 'asc';
  includeDeleted?: boolean;
  includeDiscarded?: boolean;
  limit?: number;
}

export interface LocalActiveSessionRecord {
  sessionUuid: string;
  userId: string;
  clientActivityId: string;
  activityId: string | null;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  status: Extract<ActivityLifecycleStatus, 'created' | 'in_progress' | 'paused'>;
  startedAtUtc: string;
  localTimezone: string;
  elapsedSeconds: number;
  pausedSeconds: number;
  lastHeartbeatUtc: string;
  draft: Record<string, unknown>;
}

export interface SyncQueueRecord {
  opUuid: string;
  userId: string;
  entityType: 'activity';
  entityId: string;
  clientActivityId: string;
  opType: SyncOperationType;
  payload: Record<string, unknown>;
  state: Exclude<ActivitySyncStatus, 'local_only'>;
  attemptCount: number;
  nextRetryAtUtc: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface SyncQueueSummary {
  pending: number;
  uploading: number;
  retryWait?: number;
  failed: number;
  conflict: number;
  totalUnsynced: number;
}
