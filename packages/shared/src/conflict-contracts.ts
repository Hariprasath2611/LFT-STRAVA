import {
  ACTIVITY_VISIBILITIES,
  ALL_ACTIVITIES,
  getTrackingEngineForActivity,
  type ActivityType,
  type ActivityVisibility,
  type TrackingEngineType,
} from './domain';

/**
 * Shared conflict-resolution data model, lifecycle guards, snapshot validators,
 * and pure three-way metadata comparison utilities (Milestone 10, Phase 4.2).
 *
 * Strictly metadata-only for auto-merge: GPS trackpoints, Gym exercises/sets,
 * and Swimming pool/laps are never auto-merged or duplicated inside conflict snapshots.
 */

export const CONFLICT_RETENTION_DAYS = 30;
export const DELETED_ACTIVITY_CONTENT_RETENTION_DAYS = 90;

export const ACTIVITY_DELETED_SOURCES = ['local', 'remote'] as const;
export type ActivityDeletedSource = (typeof ACTIVITY_DELETED_SOURCES)[number];

export const CONFLICT_TYPES = [
  'version_conflict',
  'activity_deleted',
  'idempotency_conflict',
  'concurrent_update',
  'remote_deletion_with_local_changes',
] as const;
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export const CONFLICT_STATUSES = [
  'open',
  'resolving',
  'resolved',
  'dismissed',
] as const;
export type ConflictStatus = (typeof CONFLICT_STATUSES)[number];

export const CONFLICT_RESOLUTION_ACTIONS = [
  'keep_local',
  'use_server',
  'merge_fields',
  'delete_anyway',
  'remove_local',
  'save_as_new',
] as const;
export type ConflictResolutionAction = (typeof CONFLICT_RESOLUTION_ACTIONS)[number];

export const CONFLICT_METADATA_FIELDS = ['title', 'notes', 'visibility'] as const;
export type ConflictMetadataField = (typeof CONFLICT_METADATA_FIELDS)[number];

export const ALLOWED_CONFLICT_STATUS_TRANSITIONS: Readonly<
  Record<ConflictStatus, readonly ConflictStatus[]>
> = {
  open: ['resolving', 'resolved', 'dismissed'],
  resolving: ['open', 'resolved', 'dismissed'],
  resolved: [],
  dismissed: [],
};

/**
 * Strict compatibility matrix between conflict category and allowed user actions.
 * - `merge_fields` is never allowed on deletion or idempotency conflicts.
 * - `save_as_new` preserves the original local record until the cloned workout commits.
 * - `use_server` covers metadata replacement only; sport-specific details stay protected.
 */
export const ALLOWED_CONFLICT_RESOLUTION_ACTIONS: Readonly<
  Record<ConflictType, readonly ConflictResolutionAction[]>
> = {
  version_conflict: ['keep_local', 'use_server', 'merge_fields', 'delete_anyway'],
  concurrent_update: ['keep_local', 'use_server', 'merge_fields', 'delete_anyway'],
  activity_deleted: ['remove_local', 'save_as_new'],
  remote_deletion_with_local_changes: ['remove_local', 'save_as_new'],
  idempotency_conflict: ['use_server', 'remove_local', 'save_as_new'],
};

const FORBIDDEN_HEAVY_SNAPSHOT_KEYS = [
  'points',
  'gpsPoints',
  'trackpoints',
  'exercises',
  'sets',
  'laps',
  'swimLaps',
  'gymExercises',
] as const;

export class InvalidConflictTransitionError extends Error {
  constructor(
    public readonly from: ConflictStatus,
    public readonly to: ConflictStatus,
  ) {
    super(`Invalid conflict lifecycle transition from "${from}" to "${to}".`);
    this.name = 'InvalidConflictTransitionError';
  }
}

export class IncompatibleConflictActionError extends Error {
  constructor(
    public readonly conflictType: ConflictType,
    public readonly action: ConflictResolutionAction,
  ) {
    super(`Resolution action "${action}" is not allowed for conflict type "${conflictType}".`);
    this.name = 'IncompatibleConflictActionError';
  }
}

export class InvalidConflictSnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidConflictSnapshotError';
  }
}

/**
 * Lightweight indicator of sport-specific child data available on the server or device.
 * Intentionally excludes raw GPS coordinates, Gym sets, and Swimming laps.
 */
export interface ActivityDetailAvailability {
  hasGpsRoute?: boolean;
  gpsPointCount?: number;
  hasGymDetails?: boolean;
  gymExerciseCount?: number;
  hasSwimDetails?: boolean;
  swimLapCount?: number;
}

/**
 * Canonical metadata snapshot stored in `activity_conflicts` (base, local, or server)
 * and `local_activities.base_server_snapshot_json`.
 */
export interface ConflictServerSnapshot {
  serverId: string | null;
  clientActivityId: string | null;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  title: string;
  notes: string | null;
  visibility: ActivityVisibility;
  version: number | null;
  updatedAtUtc: string;
  deleted: boolean;
  deletedAtUtc: string | null;
  detailAvailability?: ActivityDetailAvailability;
}

export interface ConflictMetadataValues {
  title: string;
  notes: string | null;
  visibility: ActivityVisibility;
}

/**
 * Patch-style metadata input distinguishing omitted `notes` (`undefined` / absent key)
 * from explicit `notes: null` (user deliberately cleared notes).
 */
export interface ConflictMetadataDraft {
  title?: string;
  notes?: string | null;
  visibility?: ActivityVisibility;
}

export type FieldComparisonOutcome =
  | 'unchanged'
  | 'local_only'
  | 'remote_only'
  | 'both_same'
  | 'conflict';

export interface ConflictFieldComparison {
  field: ConflictMetadataField;
  baseValue: string | null;
  localValue: string | null;
  serverValue: string | null;
  outcome: FieldComparisonOutcome;
}

export type ThreeWayMergeReason =
  | 'missing_base'
  | 'invalid_input'
  | 'remote_deleted'
  | 'local_deleted'
  | 'no_changes'
  | 'disjoint_changes'
  | 'converged'
  | 'overlapping_conflict';

export interface ThreeWayMergeResult {
  canAutoMerge: boolean;
  reason: ThreeWayMergeReason;
  localChangedFields: ConflictMetadataField[];
  remoteChangedFields: ConflictMetadataField[];
  overlappingFields: ConflictMetadataField[];
  fields: ConflictFieldComparison[];
  proposedMerge: ConflictMetadataValues | null;
}

export interface ActivityConflictRecord {
  id: string;
  userId: string;
  activityId: string;
  opUuid: string | null;
  conflictType: ConflictType;
  status: ConflictStatus;
  baseSnapshot: ConflictServerSnapshot | null;
  localSnapshot: ConflictServerSnapshot;
  serverSnapshot: ConflictServerSnapshot | null;
  conflictingFields: ConflictMetadataField[];
  proposedMerge: ConflictMetadataValues | null;
  resolutionAction: ConflictResolutionAction | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  resolvedAtUtc: string | null;
  expiresAtUtc: string | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

export function isConflictType(value: unknown): value is ConflictType {
  return typeof value === 'string' && (CONFLICT_TYPES as readonly string[]).includes(value);
}

export function isConflictStatus(value: unknown): value is ConflictStatus {
  return typeof value === 'string' && (CONFLICT_STATUSES as readonly string[]).includes(value);
}

export function isConflictResolutionAction(value: unknown): value is ConflictResolutionAction {
  return (
    typeof value === 'string' &&
    (CONFLICT_RESOLUTION_ACTIONS as readonly string[]).includes(value)
  );
}

export function isActivityDeletedSource(value: unknown): value is ActivityDeletedSource {
  return (
    typeof value === 'string' &&
    (ACTIVITY_DELETED_SOURCES as readonly string[]).includes(value)
  );
}

export function isActiveConflictStatus(status: ConflictStatus): boolean {
  return status === 'open' || status === 'resolving';
}

export function canTransitionConflictStatus(from: ConflictStatus, to: ConflictStatus): boolean {
  return ALLOWED_CONFLICT_STATUS_TRANSITIONS[from].includes(to);
}

export function transitionConflictStatus(from: ConflictStatus, to: ConflictStatus): ConflictStatus {
  if (!canTransitionConflictStatus(from, to)) {
    throw new InvalidConflictTransitionError(from, to);
  }
  return to;
}

export function isResolutionActionAllowed(
  conflictType: ConflictType,
  action: ConflictResolutionAction,
): boolean {
  return ALLOWED_CONFLICT_RESOLUTION_ACTIONS[conflictType].includes(action);
}

export function assertResolutionActionCompatible(
  conflictType: ConflictType,
  action: ConflictResolutionAction,
): void {
  if (!isResolutionActionAllowed(conflictType, action)) {
    throw new IncompatibleConflictActionError(conflictType, action);
  }
}

export function computeConflictExpiryUtc(
  resolvedAtUtc: string,
  retentionDays: number = CONFLICT_RETENTION_DAYS,
): string {
  const ms = Date.parse(resolvedAtUtc);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid resolvedAtUtc timestamp: "${resolvedAtUtc}".`);
  }
  return new Date(ms + retentionDays * 24 * 60 * 60 * 1000).toISOString();
}

function validateDetailAvailability(raw: unknown): ActivityDetailAvailability | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainObject(raw)) {
    throw new InvalidConflictSnapshotError('detailAvailability must be a plain object.');
  }
  const result: ActivityDetailAvailability = {};
  const boolKeys = ['hasGpsRoute', 'hasGymDetails', 'hasSwimDetails'] as const;
  for (const key of boolKeys) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== 'boolean') {
        throw new InvalidConflictSnapshotError(`detailAvailability.${key} must be a boolean.`);
      }
      result[key] = raw[key];
    }
  }
  const countKeys = ['gpsPointCount', 'gymExerciseCount', 'swimLapCount'] as const;
  for (const key of countKeys) {
    if (raw[key] !== undefined) {
      const value = raw[key];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
        throw new InvalidConflictSnapshotError(
          `detailAvailability.${key} must be a non-negative integer.`,
        );
      }
      result[key] = value;
    }
  }
  return result;
}

/**
 * Runtime validator for canonical conflict snapshots (`base`, `local`, or `server`).
 * Rejects invalid metadata, mismatched sport/engine pairs, and heavy embedded child arrays.
 */
export function validateConflictSnapshot(
  raw: unknown,
  options: { requireServerIdentity?: boolean } = {},
): ConflictServerSnapshot {
  if (!isPlainObject(raw)) {
    throw new InvalidConflictSnapshotError('Conflict snapshot must be a plain object.');
  }

  for (const forbidden of FORBIDDEN_HEAVY_SNAPSHOT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, forbidden)) {
      throw new InvalidConflictSnapshotError(
        `Conflict snapshot must not embed heavy sport-specific array "${forbidden}".`,
      );
    }
  }

  const serverId = raw.serverId;
  if (options.requireServerIdentity) {
    if (typeof serverId !== 'string' || serverId.trim().length === 0) {
      throw new InvalidConflictSnapshotError('Server snapshot requires a non-empty serverId.');
    }
  } else if (serverId !== null && serverId !== undefined && (typeof serverId !== 'string' || serverId.trim().length === 0)) {
    throw new InvalidConflictSnapshotError('snapshot.serverId must be a non-empty string or null.');
  }

  const clientActivityId = raw.clientActivityId;
  if (
    clientActivityId !== null &&
    clientActivityId !== undefined &&
    (typeof clientActivityId !== 'string' || clientActivityId.trim().length === 0)
  ) {
    throw new InvalidConflictSnapshotError(
      'snapshot.clientActivityId must be a non-empty string or null.',
    );
  }

  const sportType = raw.sportType;
  if (typeof sportType !== 'string' || !(ALL_ACTIVITIES as readonly string[]).includes(sportType)) {
    throw new InvalidConflictSnapshotError('snapshot.sportType is missing or unsupported.');
  }

  const expectedEngine = getTrackingEngineForActivity(sportType as ActivityType);
  const engineType = raw.engineType;
  if (engineType !== expectedEngine) {
    throw new InvalidConflictSnapshotError(
      `snapshot.engineType must be "${expectedEngine}" for sport "${sportType}".`,
    );
  }

  const title = raw.title;
  if (typeof title !== 'string' || title.trim().length === 0 || title.trim().length > 160) {
    throw new InvalidConflictSnapshotError('snapshot.title must be a non-empty string up to 160 characters.');
  }

  if (!Object.prototype.hasOwnProperty.call(raw, 'notes')) {
    throw new InvalidConflictSnapshotError(
      'snapshot.notes must be explicitly provided as a string or null.',
    );
  }
  const notes = raw.notes;
  if (notes !== null && (typeof notes !== 'string' || notes.length > 2000)) {
    throw new InvalidConflictSnapshotError(
      'snapshot.notes must be null or a string up to 2000 characters.',
    );
  }

  const visibility = raw.visibility;
  if (
    typeof visibility !== 'string' ||
    !(ACTIVITY_VISIBILITIES as readonly string[]).includes(visibility)
  ) {
    throw new InvalidConflictSnapshotError('snapshot.visibility is missing or unsupported.');
  }

  const version = raw.version;
  if (options.requireServerIdentity) {
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      throw new InvalidConflictSnapshotError('Server snapshot requires a positive integer version.');
    }
  } else if (
    version !== null &&
    version !== undefined &&
    (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
  ) {
    throw new InvalidConflictSnapshotError('snapshot.version must be a positive integer or null.');
  }

  if (!isValidIsoTimestamp(raw.updatedAtUtc)) {
    throw new InvalidConflictSnapshotError('snapshot.updatedAtUtc must be a valid ISO timestamp.');
  }

  if (typeof raw.deleted !== 'boolean') {
    throw new InvalidConflictSnapshotError('snapshot.deleted must be a boolean.');
  }

  const deletedAtUtc = raw.deletedAtUtc;
  if (raw.deleted) {
    if (!isValidIsoTimestamp(deletedAtUtc)) {
      throw new InvalidConflictSnapshotError(
        'Deleted conflict snapshot requires a valid deletedAtUtc ISO timestamp.',
      );
    }
  } else if (deletedAtUtc !== null && deletedAtUtc !== undefined) {
    throw new InvalidConflictSnapshotError(
      'Non-deleted conflict snapshot must have deletedAtUtc set to null.',
    );
  }

  const detailAvailability = validateDetailAvailability(raw.detailAvailability);

  return {
    serverId: typeof serverId === 'string' ? serverId.trim() : null,
    clientActivityId: typeof clientActivityId === 'string' ? clientActivityId.trim() : null,
    sportType: sportType as ActivityType,
    engineType: engineType as TrackingEngineType,
    title: title.trim(),
    notes: notes === null ? null : notes,
    visibility: visibility as ActivityVisibility,
    version: typeof version === 'number' ? version : null,
    updatedAtUtc: new Date(Date.parse(raw.updatedAtUtc)).toISOString(),
    deleted: raw.deleted,
    deletedAtUtc: raw.deleted ? new Date(Date.parse(deletedAtUtc as string)).toISOString() : null,
    ...(detailAvailability ? { detailAvailability } : {}),
  };
}

function isValidMetadataValue(
  field: ConflictMetadataField,
  value: unknown,
): value is string | null {
  if (field === 'title') {
    return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 160;
  }
  if (field === 'notes') {
    return value === null || (typeof value === 'string' && value.length <= 2000);
  }
  return (
    typeof value === 'string' &&
    (ACTIVITY_VISIBILITIES as readonly string[]).includes(value)
  );
}

function normalizeMetadataValue(
  field: ConflictMetadataField,
  value: string | null,
): string | null {
  if (field === 'title' && value !== null) {
    return value.trim();
  }
  return value;
}

/**
 * Resolves a patch-style `ConflictMetadataDraft` against a known baseline value,
 * preserving the distinction between omitted `notes` (keep baseline) and explicit `notes: null`.
 */
export function resolveMetadataDraftField(
  baseValue: string | null,
  draft: ConflictMetadataDraft,
  field: ConflictMetadataField,
): string | null {
  if (Object.prototype.hasOwnProperty.call(draft, field) && draft[field] !== undefined) {
    return draft[field] as string | null;
  }
  return baseValue;
}

function emptyMergeResult(reason: ThreeWayMergeReason): ThreeWayMergeResult {
  return {
    canAutoMerge: false,
    reason,
    localChangedFields: [],
    remoteChangedFields: [],
    overlappingFields: [],
    fields: [],
    proposedMerge: null,
  };
}

/**
 * Pure three-way metadata comparator (`title`, `notes`, `visibility` only).
 *
 * Strict auto-merge rules:
 * - Requires a valid `base` snapshot. Missing or invalid `base`, `local`, or `server`
 *   always disables auto-merge.
 * - Remote or local deletions never auto-merge.
 * - Distinguishes explicit `notes: null` from omitted `notes` when given a draft.
 * - Auto-merges strictly when zero fields overlap (disjoint edits, identical edits, or no-op).
 */
export function compareThreeWayMetadata(input: {
  base: ConflictMetadataValues | null | undefined;
  local: ConflictMetadataValues | ConflictMetadataDraft | null | undefined;
  server: ConflictMetadataValues | null | undefined;
  localDeleted?: boolean;
  remoteDeleted?: boolean;
}): ThreeWayMergeResult {
  if (input.remoteDeleted) {
    return emptyMergeResult('remote_deleted');
  }
  if (input.localDeleted) {
    return emptyMergeResult('local_deleted');
  }
  if (!input.base) {
    return emptyMergeResult('missing_base');
  }
  if (!input.local || !input.server || !isPlainObject(input.base) || !isPlainObject(input.local) || !isPlainObject(input.server)) {
    return emptyMergeResult('invalid_input');
  }

  const localChangedFields: ConflictMetadataField[] = [];
  const remoteChangedFields: ConflictMetadataField[] = [];
  const overlappingFields: ConflictMetadataField[] = [];
  const fields: ConflictFieldComparison[] = [];
  const merged: Record<ConflictMetadataField, string | null> = {
    title: null,
    notes: null,
    visibility: null,
  };

  for (const field of CONFLICT_METADATA_FIELDS) {
    const rawBase = input.base[field];
    const rawServer = input.server[field];
    const localProvided =
      Object.prototype.hasOwnProperty.call(input.local, field) &&
      input.local[field] !== undefined;
    const rawLocal = localProvided ? input.local[field] : rawBase;

    if (
      !isValidMetadataValue(field, rawBase) ||
      !isValidMetadataValue(field, rawLocal) ||
      !isValidMetadataValue(field, rawServer)
    ) {
      return emptyMergeResult('invalid_input');
    }

    const baseVal = normalizeMetadataValue(field, rawBase);
    const localVal = normalizeMetadataValue(field, rawLocal);
    const serverVal = normalizeMetadataValue(field, rawServer);

    const localChanged = localVal !== baseVal;
    const remoteChanged = serverVal !== baseVal;

    if (localChanged) localChangedFields.push(field);
    if (remoteChanged) remoteChangedFields.push(field);

    let outcome: FieldComparisonOutcome;
    if (!localChanged && !remoteChanged) {
      outcome = 'unchanged';
      merged[field] = baseVal;
    } else if (localChanged && !remoteChanged) {
      outcome = 'local_only';
      merged[field] = localVal;
    } else if (!localChanged && remoteChanged) {
      outcome = 'remote_only';
      merged[field] = serverVal;
    } else if (localVal === serverVal) {
      outcome = 'both_same';
      merged[field] = serverVal;
    } else {
      outcome = 'conflict';
      overlappingFields.push(field);
      merged[field] = serverVal;
    }

    fields.push({
      field,
      baseValue: baseVal,
      localValue: localVal,
      serverValue: serverVal,
      outcome,
    });
  }

  if (overlappingFields.length > 0) {
    return {
      canAutoMerge: false,
      reason: 'overlapping_conflict',
      localChangedFields,
      remoteChangedFields,
      overlappingFields,
      fields,
      proposedMerge: null,
    };
  }

  let reason: ThreeWayMergeReason = 'no_changes';
  if (localChangedFields.length > 0 && remoteChangedFields.length > 0) {
    const hasSameOnly = fields.every((f) => f.outcome === 'unchanged' || f.outcome === 'both_same');
    reason = hasSameOnly ? 'converged' : 'disjoint_changes';
  } else if (localChangedFields.length > 0 || remoteChangedFields.length > 0) {
    reason = 'disjoint_changes';
  }

  return {
    canAutoMerge: true,
    reason,
    localChangedFields,
    remoteChangedFields,
    overlappingFields,
    fields,
    proposedMerge: {
      title: merged.title as string,
      notes: merged.notes,
      visibility: merged.visibility as ActivityVisibility,
    },
  };
}
