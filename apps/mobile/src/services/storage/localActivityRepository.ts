import {
  assertValidUtcTimeRange,
  deriveLocalDateKey,
  getTrackingEngineForActivity,
  transitionActivityStatus,
  validateConflictSnapshot,
  validateSportMatchesEngine,
  type ActivityDeletedSource,
  type ActivityDomainRecord,
  type ActivityHistoryFilter,
  type ActivityLifecycleStatus,
  type ActivityMetadata,
  type ActivitySyncStatus,
  type ActivityType,
  type ActivityVisibility,
  type CompleteLocalActivityInput,
  type ConflictServerSnapshot,
  type CreateLocalActivityInput,
  type DistanceUnit,
  type LocalActiveSessionRecord,
  type SyncDeleteQueuePayload,
  type SyncOperationType,
  type SyncQueueRecord,
  type SyncQueueSummary,
  type SyncUpdateQueuePayload,
  type TrackingEngineType,
  type UpdateLocalActivityInput,
} from '@lft-strava/shared';
import { generateSecureUuid } from '../random';
import { SyncQueueRepository } from '../sync/syncQueueRepository';
import { purgeUserLocalData, type AccountLocalCleanupResult } from './localAccountCleanup';
import type { SqliteBindValue, SqliteExecutor } from './sqlite';

export class DuplicateClientActivityError extends Error {
  constructor(
    public readonly userId: string,
    public readonly clientActivityId: string,
  ) {
    super(`Activity with clientActivityId "${clientActivityId}" already exists for this user.`);
    this.name = 'DuplicateClientActivityError';
  }
}

export class ActivityNotFoundError extends Error {
  constructor(public readonly activityId: string) {
    super(`Activity "${activityId}" was not found for this user.`);
    this.name = 'ActivityNotFoundError';
  }
}

export class ActivityVersionConflictError extends Error {
  constructor(
    public readonly activityId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion: number,
  ) {
    super(
      `Activity "${activityId}" version conflict: expected v${expectedVersion}, found v${actualVersion}.`,
    );
    this.name = 'ActivityVersionConflictError';
  }
}

export class InvalidSyncConfirmationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSyncConfirmationError';
  }
}

interface LocalActivityRow {
  id: string;
  user_id: string;
  client_activity_id: string;
  sport_type: ActivityType;
  engine_type: TrackingEngineType;
  status: ActivityLifecycleStatus;
  title: string;
  notes: string | null;
  started_at_utc: string;
  ended_at_utc: string | null;
  local_date: string;
  local_timezone: string;
  duration_seconds: number;
  distance_meters: number;
  distance_unit: DistanceUnit;
  metadata_json: string;
  visibility: ActivityVisibility;
  sync_status: ActivitySyncStatus;
  version: number;
  server_id: string | null;
  server_version: number | null;
  base_server_snapshot_json?: string | null;
  last_synced_at_utc?: string | null;
  deleted_source?: ActivityDeletedSource | null;
  deleted_at_utc: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

interface LocalActiveSessionRow {
  session_uuid: string;
  user_id: string;
  client_activity_id: string;
  activity_id: string | null;
  sport_type: ActivityType;
  engine_type: TrackingEngineType;
  status: 'created' | 'in_progress' | 'paused';
  started_at_utc: string;
  local_timezone: string;
  elapsed_seconds: number;
  paused_seconds: number;
  last_heartbeat_utc: string;
  draft_json: string;
}

interface SyncQueueRow {
  op_uuid: string;
  user_id: string;
  entity_type: 'activity';
  entity_id: string;
  client_activity_id: string;
  op_type: SyncOperationType;
  payload_json: string;
  state: Exclude<ActivitySyncStatus, 'local_only'>;
  attempt_count: number;
  next_retry_at_utc: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

function parseJsonObject<T extends object>(raw: string): T {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as T;
    }
    return {} as T;
  } catch {
    return {} as T;
  }
}

function parseBaseSnapshot(raw: string | null | undefined): ConflictServerSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as ConflictServerSnapshot;
  } catch {
    return null;
  }
}

function mapActivityRow(row: LocalActivityRow): ActivityDomainRecord {
  return {
    id: row.id,
    userId: row.user_id,
    clientActivityId: row.client_activity_id,
    sportType: row.sport_type,
    engineType: row.engine_type,
    status: row.status,
    title: row.title,
    notes: row.notes,
    startedAtUtc: row.started_at_utc,
    endedAtUtc: row.ended_at_utc,
    localDate: row.local_date,
    localTimezone: row.local_timezone,
    durationSeconds: row.duration_seconds,
    distanceMeters: row.distance_meters,
    distanceUnit: row.distance_unit,
    metadata: parseJsonObject<ActivityMetadata>(row.metadata_json),
    visibility: row.visibility,
    syncStatus: row.sync_status,
    version: row.version,
    serverId: row.server_id,
    serverVersion: row.server_version,
    baseServerSnapshot: parseBaseSnapshot(row.base_server_snapshot_json),
    lastSyncedAtUtc: row.last_synced_at_utc ?? null,
    deletedSource: row.deleted_source ?? null,
    deletedAtUtc: row.deleted_at_utc,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
  };
}

function mapActiveSessionRow(row: LocalActiveSessionRow): LocalActiveSessionRecord {
  return {
    sessionUuid: row.session_uuid,
    userId: row.user_id,
    clientActivityId: row.client_activity_id,
    activityId: row.activity_id,
    sportType: row.sport_type,
    engineType: row.engine_type,
    status: row.status,
    startedAtUtc: row.started_at_utc,
    localTimezone: row.local_timezone,
    elapsedSeconds: row.elapsed_seconds,
    pausedSeconds: row.paused_seconds,
    lastHeartbeatUtc: row.last_heartbeat_utc,
    draft: parseJsonObject<Record<string, unknown>>(row.draft_json),
  };
}

function mapSyncQueueRow(row: SyncQueueRow): SyncQueueRecord {
  return {
    opUuid: row.op_uuid,
    userId: row.user_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    clientActivityId: row.client_activity_id,
    opType: row.op_type,
    payload: parseJsonObject<Record<string, unknown>>(row.payload_json),
    state: row.state,
    attemptCount: row.attempt_count,
    nextRetryAtUtc: row.next_retry_at_utc,
    lastErrorCode: row.last_error_code,
    lastErrorMessage: row.last_error_message,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('UNIQUE constraint failed') || message.includes('ux_local_activities_user_client_id');
}

export class LocalActivityRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async createActivity(input: CreateLocalActivityInput): Promise<ActivityDomainRecord> {
    const engineType = input.engineType ?? getTrackingEngineForActivity(input.sportType);
    validateSportMatchesEngine(input.sportType, engineType);

    const endedAtUtc = input.endedAtUtc ?? null;
    assertValidUtcTimeRange(input.startedAtUtc, endedAtUtc);

    const trimmedTitle = input.title.trim();
    if (!trimmedTitle || trimmedTitle.length > 160) {
      throw new Error('Activity title must be between 1 and 160 characters.');
    }

    const id = input.id ?? generateSecureUuid();
    const localTimezone = input.localTimezone ?? 'UTC';
    const localDate = deriveLocalDateKey(input.startedAtUtc, localTimezone);
    const nowUtc = new Date().toISOString();
    const status = input.status ?? 'created';
    const durationSeconds = Math.max(0, Math.round(input.durationSeconds ?? 0));
    const distanceMeters = Math.max(0, input.distanceMeters ?? 0);

    try {
      await this.db.runAsync(
        `INSERT INTO local_activities (
           id, user_id, client_activity_id, sport_type, engine_type, status,
           title, notes, started_at_utc, ended_at_utc, local_date, local_timezone,
           duration_seconds, distance_meters, distance_unit, metadata_json, visibility,
           sync_status, version, created_at_utc, updated_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local_only', 1, ?, ?)`,
        [
          id,
          input.userId,
          input.clientActivityId,
          input.sportType,
          engineType,
          status,
          trimmedTitle,
          input.notes ?? null,
          input.startedAtUtc,
          endedAtUtc,
          localDate,
          localTimezone,
          durationSeconds,
          distanceMeters,
          input.distanceUnit ?? 'km',
          JSON.stringify(input.metadata ?? {}),
          input.visibility ?? 'followers_only',
          nowUtc,
          nowUtc,
        ],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new DuplicateClientActivityError(input.userId, input.clientActivityId);
      }
      throw error;
    }

    const created = await this.getActivityById(input.userId, id, { includeDeleted: true });
    return created!;
  }

  async getActivityById(
    userId: string,
    activityId: string,
    options: { includeDeleted?: boolean } = {},
  ): Promise<ActivityDomainRecord | null> {
    const deletedClause = options.includeDeleted ? '' : 'AND deleted_at_utc IS NULL';
    const row = await this.db.getFirstAsync<LocalActivityRow>(
      `SELECT * FROM local_activities WHERE id = ? AND user_id = ? ${deletedClause}`,
      [activityId, userId],
    );
    return row ? mapActivityRow(row) : null;
  }

  async getActivityByClientId(
    userId: string,
    clientActivityId: string,
    options: { includeDeleted?: boolean } = {},
  ): Promise<ActivityDomainRecord | null> {
    const deletedClause = options.includeDeleted ? '' : 'AND deleted_at_utc IS NULL';
    const row = await this.db.getFirstAsync<LocalActivityRow>(
      `SELECT * FROM local_activities WHERE user_id = ? AND client_activity_id = ? ${deletedClause}`,
      [userId, clientActivityId],
    );
    return row ? mapActivityRow(row) : null;
  }

  async listActivities(
    userId: string,
    filter: ActivityHistoryFilter = {},
  ): Promise<ActivityDomainRecord[]> {
    const conditions: string[] = ['user_id = ?'];
    const params: SqliteBindValue[] = [userId];

    if (!filter.includeDeleted) {
      conditions.push('deleted_at_utc IS NULL');
    }
    if (!filter.includeDiscarded && filter.status !== 'discarded') {
      conditions.push(`status <> 'discarded'`);
    }
    if (filter.sportType) {
      conditions.push('sport_type = ?');
      params.push(filter.sportType);
    }
    if (filter.engineType) {
      conditions.push('engine_type = ?');
      params.push(filter.engineType);
    }
    if (filter.status) {
      conditions.push('status = ?');
      params.push(filter.status);
    }
    if (filter.syncStatus) {
      conditions.push('sync_status = ?');
      params.push(filter.syncStatus);
    }
    if (filter.dateFrom) {
      conditions.push('local_date >= ?');
      params.push(filter.dateFrom);
    }
    if (filter.dateTo) {
      conditions.push('local_date <= ?');
      params.push(filter.dateTo);
    }
    const trimmedSearch = filter.searchQuery?.trim().toLowerCase();
    if (trimmedSearch) {
      const escaped = trimmedSearch
        .replaceAll('\\', '\\\\')
        .replaceAll('%', '\\%')
        .replaceAll('_', '\\_');
      const pattern = `%${escaped}%`;
      conditions.push(
        `(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(notes, '')) LIKE ? ESCAPE '\\')`,
      );
      params.push(pattern, pattern);
    }

    const orderDir = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const limit = Math.max(1, Math.min(200, filter.limit ?? 50));
    params.push(limit);

    const rows = await this.db.getAllAsync<LocalActivityRow>(
      `SELECT * FROM local_activities
       WHERE ${conditions.join(' AND ')}
       ORDER BY started_at_utc ${orderDir}, id ${orderDir}
       LIMIT ?`,
      params,
    );
    return rows.map(mapActivityRow);
  }

  async updateActivity(
    userId: string,
    activityId: string,
    patch: UpdateLocalActivityInput,
  ): Promise<ActivityDomainRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const existing = await this.getActivityById(userId, activityId);
      if (!existing) {
        throw new ActivityNotFoundError(activityId);
      }
      if (existing.version !== patch.expectedVersion) {
        throw new ActivityVersionConflictError(activityId, patch.expectedVersion, existing.version);
      }

      const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
      if (!nextTitle || nextTitle.length > 160) {
        throw new Error('Activity title must be between 1 and 160 characters.');
      }
      const nextMetadata: ActivityMetadata = patch.metadata
        ? { ...existing.metadata, ...patch.metadata }
        : existing.metadata;
      const nextVersion = existing.version + 1;
      const nextSyncStatus: ActivitySyncStatus =
        existing.syncStatus === 'synced' || existing.syncStatus === 'failed'
          ? 'pending'
          : existing.syncStatus;
      const nowUtc = new Date().toISOString();

      await tx.runAsync(
        `UPDATE local_activities
         SET title = ?,
             notes = ?,
             visibility = ?,
             duration_seconds = ?,
             distance_meters = ?,
             distance_unit = ?,
             metadata_json = ?,
             sync_status = ?,
             version = ?,
             updated_at_utc = ?
         WHERE id = ? AND user_id = ? AND version = ?`,
        [
          nextTitle,
          patch.notes !== undefined ? patch.notes : existing.notes,
          patch.visibility ?? existing.visibility,
          patch.durationSeconds !== undefined
            ? Math.max(0, Math.round(patch.durationSeconds))
            : existing.durationSeconds,
          patch.distanceMeters !== undefined
            ? Math.max(0, patch.distanceMeters)
            : existing.distanceMeters,
          patch.distanceUnit ?? existing.distanceUnit,
          JSON.stringify(nextMetadata),
          nextSyncStatus,
          nextVersion,
          nowUtc,
          activityId,
          userId,
          patch.expectedVersion,
        ],
      );

      // Build explicit partial sync payload preserving title, notes (incl. explicit null), and visibility.
      const syncPatch: SyncUpdateQueuePayload = {};
      if (patch.title !== undefined) {
        syncPatch.title = nextTitle;
      }
      if (patch.notes !== undefined) {
        syncPatch.notes = patch.notes;
      }
      if (patch.visibility !== undefined) {
        syncPatch.visibility = patch.visibility;
      }
      const hasServerMutableField =
        Object.prototype.hasOwnProperty.call(syncPatch, 'title') ||
        Object.prototype.hasOwnProperty.call(syncPatch, 'notes') ||
        Object.prototype.hasOwnProperty.call(syncPatch, 'visibility');

      if (hasServerMutableField) {
        const queueRepo = new SyncQueueRepository(tx);
        const hasAttemptedCreate = await queueRepo.hasAttemptedOrSettledCreateJob(
          userId,
          activityId,
        );
        const needsUpdateJob =
          existing.serverId !== null || existing.syncStatus === 'synced' || hasAttemptedCreate;

        if (needsUpdateJob) {
          syncPatch.expectedServerVersion = existing.serverVersion ?? null;
          const latestUpdate = await queueRepo.getLatestUpdateJobForActivity(userId, activityId);
          if (
            latestUpdate &&
            latestUpdate.state === 'pending' &&
            latestUpdate.attemptCount === 0
          ) {
            // Safe coalescing: preserves existing op_uuid and merges notes: null / visibility.
            const merged = await queueRepo.coalescePendingUpdateJob(
              userId,
              latestUpdate.opUuid,
              syncPatch,
              nowUtc,
            );
            if (!merged.coalesced) {
              await this.enqueueSyncOp(
                {
                  userId,
                  entityId: activityId,
                  clientActivityId: existing.clientActivityId,
                  opType: 'update',
                  payload: syncPatch as Record<string, unknown>,
                  expectedServerVersion: existing.serverVersion ?? null,
                  nowUtc,
                },
                tx,
              );
            }
          } else {
            // Prior update was attempted or none exists: insert new operation with fresh UUID v4.
            await this.enqueueSyncOp(
              {
                userId,
                entityId: activityId,
                clientActivityId: existing.clientActivityId,
                opType: 'update',
                payload: syncPatch as Record<string, unknown>,
                expectedServerVersion: existing.serverVersion ?? null,
                nowUtc,
              },
              tx,
            );
          }
        }
      }

      return (await this.getActivityById(userId, activityId))!;
    });
  }

  async transitionStatus(
    userId: string,
    activityId: string,
    nextStatus: ActivityLifecycleStatus,
    expectedVersion: number,
  ): Promise<ActivityDomainRecord> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getActivityById(userId, activityId);
      if (!existing) {
        throw new ActivityNotFoundError(activityId);
      }
      if (existing.version !== expectedVersion) {
        throw new ActivityVersionConflictError(activityId, expectedVersion, existing.version);
      }

      const target = transitionActivityStatus(existing.status, nextStatus);
      const nowUtc = new Date().toISOString();

      await this.db.runAsync(
        `UPDATE local_activities
         SET status = ?, version = ?, updated_at_utc = ?
         WHERE id = ? AND user_id = ? AND version = ?`,
        [target, existing.version + 1, nowUtc, activityId, userId, expectedVersion],
      );

      if (target === 'in_progress' || target === 'paused') {
        await this.db.runAsync(
          `UPDATE local_active_session
           SET status = ?, last_heartbeat_utc = ?
           WHERE user_id = ? AND client_activity_id = ?`,
          [target, nowUtc, userId, existing.clientActivityId],
        );
      }

      return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
    });
  }

  async completeActivity(
    userId: string,
    activityId: string,
    input: CompleteLocalActivityInput,
  ): Promise<ActivityDomainRecord> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getActivityById(userId, activityId);
      if (!existing) {
        throw new ActivityNotFoundError(activityId);
      }
      if (existing.version !== input.expectedVersion) {
        throw new ActivityVersionConflictError(activityId, input.expectedVersion, existing.version);
      }

      // Enforce state machine: only `in_progress` or `paused` can move to `completed`.
      transitionActivityStatus(existing.status, 'completed');
      assertValidUtcTimeRange(existing.startedAtUtc, input.endedAtUtc);

      const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
      const nextMetadata: ActivityMetadata = input.metadata
        ? { ...existing.metadata, ...input.metadata }
        : existing.metadata;
      const nextVersion = existing.version + 1;
      const nowUtc = new Date().toISOString();

      await this.db.runAsync(
        `UPDATE local_activities
         SET status = 'completed',
             title = ?,
             notes = ?,
             ended_at_utc = ?,
             duration_seconds = ?,
             distance_meters = ?,
             metadata_json = ?,
             sync_status = 'pending',
             version = ?,
             updated_at_utc = ?
         WHERE id = ? AND user_id = ? AND version = ?`,
        [
          nextTitle,
          input.notes !== undefined ? input.notes : existing.notes,
          input.endedAtUtc,
          Math.max(0, Math.round(input.durationSeconds)),
          input.distanceMeters !== undefined
            ? Math.max(0, input.distanceMeters)
            : existing.distanceMeters,
          JSON.stringify(nextMetadata),
          nextVersion,
          nowUtc,
          activityId,
          userId,
          input.expectedVersion,
        ],
      );

      await this.db.runAsync(
        `DELETE FROM local_active_session WHERE user_id = ? AND client_activity_id = ?`,
        [userId, existing.clientActivityId],
      );

      await this.enqueueSyncOp({
        userId,
        entityId: activityId,
        clientActivityId: existing.clientActivityId,
        opType: 'create',
        payload: {
          version: nextVersion,
          clientActivityId: existing.clientActivityId,
          sportType: existing.sportType,
          engineType: existing.engineType,
        },
        nowUtc,
      });

      return (await this.getActivityById(userId, activityId))!;
    });
  }

  async discardActivity(
    userId: string,
    activityId: string,
    expectedVersion: number,
  ): Promise<ActivityDomainRecord> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getActivityById(userId, activityId);
      if (!existing) {
        throw new ActivityNotFoundError(activityId);
      }
      if (existing.version !== expectedVersion) {
        throw new ActivityVersionConflictError(activityId, expectedVersion, existing.version);
      }

      transitionActivityStatus(existing.status, 'discarded');
      const nowUtc = new Date().toISOString();

      await this.db.runAsync(
        `UPDATE local_activities
         SET status = 'discarded',
             deleted_at_utc = ?,
             version = ?,
             updated_at_utc = ?
         WHERE id = ? AND user_id = ? AND version = ?`,
        [nowUtc, existing.version + 1, nowUtc, activityId, userId, expectedVersion],
      );

      await this.db.runAsync(
        `DELETE FROM local_active_session WHERE user_id = ? AND client_activity_id = ?`,
        [userId, existing.clientActivityId],
      );

      return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
    });
  }

  async softDeleteActivity(
    userId: string,
    activityId: string,
    expectedVersion: number,
  ): Promise<ActivityDomainRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const existing = await this.getActivityById(userId, activityId);
      if (!existing) {
        throw new ActivityNotFoundError(activityId);
      }
      if (existing.version !== expectedVersion) {
        throw new ActivityVersionConflictError(activityId, expectedVersion, existing.version);
      }

      const queueRepo = new SyncQueueRepository(tx);
      const hasAttemptedCreate = await queueRepo.hasAttemptedOrSettledCreateJob(userId, activityId);
      const onlyRejectedCreate =
        existing.serverId === null &&
        hasAttemptedCreate &&
        (await queueRepo.hasOnlyPermanentlyRejectedCreateJob(userId, activityId));
      const isSyncedOrAttempted =
        existing.serverId !== null || (hasAttemptedCreate && !onlyRejectedCreate);
      const nextVersion = existing.version + 1;
      const nowUtc = new Date().toISOString();

      await tx.runAsync(
        `UPDATE local_activities
         SET deleted_at_utc = ?,
             deleted_source = 'local',
             sync_status = ?,
             version = ?,
             updated_at_utc = ?
         WHERE id = ? AND user_id = ? AND version = ?`,
        [nowUtc, isSyncedOrAttempted ? 'pending' : 'local_only', nextVersion, nowUtc, activityId, userId, expectedVersion],
      );

      if (!isSyncedOrAttempted) {
        // Scenario A: Never uploaded to server. Cancel pending create/update/dependent jobs; no DELETE request.
        await queueRepo.cancelJobsForActivity(
          userId,
          activityId,
          { opTypes: ['create', 'update', 'delete'], unattemptedOnly: false },
          nowUtc,
        );
      } else {
        // Scenario B: Exists on server (or create already attempted).
        // Cancel superseded unattempted pending updates before queueing a single delete job.
        await queueRepo.cancelJobsForActivity(
          userId,
          activityId,
          { opTypes: ['update'], unattemptedOnly: true },
          nowUtc,
        );

        const alreadyQueuedDelete = await queueRepo.hasActiveDeleteJob(userId, activityId);
        if (!alreadyQueuedDelete) {
          const deletePayload: SyncDeleteQueuePayload = {
            serverId: existing.serverId,
            expectedServerVersion: existing.serverVersion ?? null,
          };
          await this.enqueueSyncOp(
            {
              userId,
              entityId: activityId,
              clientActivityId: existing.clientActivityId,
              opType: 'delete',
              payload: deletePayload as Record<string, unknown>,
              expectedServerVersion: existing.serverVersion ?? null,
              nowUtc,
            },
            tx,
          );
        }
      }

      return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
    });
  }

  /**
   * Transitions synchronization status.
   * Refuses to mark an activity `synced` without explicit server confirmation (serverId + serverVersion).
   */
  async markSyncState(
    userId: string,
    activityId: string,
    syncStatus: ActivitySyncStatus,
    confirmation?: { serverId?: string; serverVersion?: number },
  ): Promise<ActivityDomainRecord> {
    if (syncStatus === 'synced') {
      if (!confirmation?.serverId || typeof confirmation.serverVersion !== 'number') {
        throw new InvalidSyncConfirmationError(
          'Cannot mark activity as synced without serverId and serverVersion confirmation.',
        );
      }
    }

    const existing = await this.getActivityById(userId, activityId, { includeDeleted: true });
    if (!existing) {
      throw new ActivityNotFoundError(activityId);
    }

    const nowUtc = new Date().toISOString();
    await this.db.runAsync(
      `UPDATE local_activities
       SET sync_status = ?,
           server_id = COALESCE(?, server_id),
           server_version = COALESCE(?, server_version),
           updated_at_utc = ?
       WHERE id = ? AND user_id = ?`,
      [
        syncStatus,
        confirmation?.serverId ?? null,
        confirmation?.serverVersion ?? null,
        nowUtc,
        activityId,
        userId,
      ],
    );

    return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
  }

  /**
   * Records a verified server snapshot and successful sync timestamp without overwriting
   * local editable columns (`title`, `notes`, `visibility`) that may still have pending edits.
   */
  async recordServerSyncAcknowledgement(
    userId: string,
    activityId: string,
    ack: {
      snapshot: ConflictServerSnapshot;
      syncedAtUtc?: string;
    },
  ): Promise<ActivityDomainRecord> {
    const validated = validateConflictSnapshot(ack.snapshot, { requireServerIdentity: true });
    const existing = await this.getActivityById(userId, activityId, { includeDeleted: true });
    if (!existing) {
      throw new ActivityNotFoundError(activityId);
    }

    const syncedAtUtc = ack.syncedAtUtc ?? new Date().toISOString();
    await this.db.runAsync(
      `UPDATE local_activities
       SET server_id = ?,
           server_version = ?,
           base_server_snapshot_json = ?,
           last_synced_at_utc = ?,
           updated_at_utc = ?
       WHERE id = ? AND user_id = ?`,
      [
        validated.serverId,
        validated.version,
        JSON.stringify(validated),
        syncedAtUtc,
        syncedAtUtc,
        activityId,
        userId,
      ],
    );

    return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
  }

  /**
   * Marks a local activity as deleted due to a confirmed remote tombstone.
   * Does not erase child GPS/Gym/Swim records or conflict history.
   */
  async markRemoteDeleted(
    userId: string,
    activityId: string,
    tombstone: {
      deletedAtUtc: string;
      serverVersion?: number | null;
      baseSnapshot?: ConflictServerSnapshot | null;
      syncedAtUtc?: string;
    },
  ): Promise<ActivityDomainRecord> {
    if (Number.isNaN(Date.parse(tombstone.deletedAtUtc))) {
      throw new Error(`Invalid remote deletedAtUtc timestamp: "${tombstone.deletedAtUtc}".`);
    }
    const existing = await this.getActivityById(userId, activityId, { includeDeleted: true });
    if (!existing) {
      throw new ActivityNotFoundError(activityId);
    }
    const validatedBase = tombstone.baseSnapshot
      ? validateConflictSnapshot(tombstone.baseSnapshot, { requireServerIdentity: true })
      : null;
    const syncedAtUtc = tombstone.syncedAtUtc ?? new Date().toISOString();

    await this.db.runAsync(
      `UPDATE local_activities
       SET deleted_at_utc = ?,
           deleted_source = 'remote',
           server_version = COALESCE(?, server_version),
           base_server_snapshot_json = COALESCE(?, base_server_snapshot_json),
           last_synced_at_utc = ?,
           sync_status = 'synced',
           updated_at_utc = ?
       WHERE id = ? AND user_id = ?`,
      [
        new Date(Date.parse(tombstone.deletedAtUtc)).toISOString(),
        tombstone.serverVersion ?? null,
        validatedBase ? JSON.stringify(validatedBase) : null,
        syncedAtUtc,
        syncedAtUtc,
        activityId,
        userId,
      ],
    );

    return (await this.getActivityById(userId, activityId, { includeDeleted: true }))!;
  }

  /**
   * Delegates transactional, ownership-scoped cleanup for confirmed account deletion.
   */
  purgeUserLocalData(userId: string): Promise<AccountLocalCleanupResult> {
    return purgeUserLocalData(this.db, userId);
  }

  async saveActiveSession(session: LocalActiveSessionRecord): Promise<void> {
    validateSportMatchesEngine(session.sportType, session.engineType);
    await this.db.runAsync(
      `INSERT INTO local_active_session (
         session_uuid, user_id, client_activity_id, activity_id, sport_type, engine_type,
         status, started_at_utc, local_timezone, elapsed_seconds, paused_seconds,
         last_heartbeat_utc, draft_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         session_uuid = excluded.session_uuid,
         client_activity_id = excluded.client_activity_id,
         activity_id = excluded.activity_id,
         sport_type = excluded.sport_type,
         engine_type = excluded.engine_type,
         status = excluded.status,
         started_at_utc = excluded.started_at_utc,
         local_timezone = excluded.local_timezone,
         elapsed_seconds = excluded.elapsed_seconds,
         paused_seconds = excluded.paused_seconds,
         last_heartbeat_utc = excluded.last_heartbeat_utc,
         draft_json = excluded.draft_json`,
      [
        session.sessionUuid,
        session.userId,
        session.clientActivityId,
        session.activityId,
        session.sportType,
        session.engineType,
        session.status,
        session.startedAtUtc,
        session.localTimezone,
        Math.max(0, Math.round(session.elapsedSeconds)),
        Math.max(0, Math.round(session.pausedSeconds)),
        session.lastHeartbeatUtc,
        JSON.stringify(session.draft ?? {}),
      ],
    );
  }

  async getActiveSession(userId: string): Promise<LocalActiveSessionRecord | null> {
    const row = await this.db.getFirstAsync<LocalActiveSessionRow>(
      `SELECT * FROM local_active_session WHERE user_id = ?`,
      [userId],
    );
    return row ? mapActiveSessionRow(row) : null;
  }

  async clearActiveSession(userId: string, sessionUuid: string): Promise<void> {
    await this.db.runAsync(
      `DELETE FROM local_active_session WHERE user_id = ? AND session_uuid = ?`,
      [userId, sessionUuid],
    );
  }

  async listPendingSyncOps(userId: string, limit = 50): Promise<SyncQueueRecord[]> {
    const rows = await this.db.getAllAsync<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE user_id = ? AND state IN ('pending', 'failed', 'conflict')
       ORDER BY created_at_utc ASC
       LIMIT ?`,
      [userId, limit],
    );
    return rows.map(mapSyncQueueRow);
  }

  async getSyncQueueSummary(userId: string): Promise<SyncQueueSummary> {
    const rows = await this.db.getAllAsync<{ state: string; cnt: number }>(
      `SELECT state, COUNT(*) AS cnt
       FROM sync_queue
       WHERE user_id = ? AND state NOT IN ('synced', 'cancelled')
       GROUP BY state`,
      [userId],
    );
    const counts = new Map(rows.map((r) => [r.state, Number(r.cnt)]));
    const pending = counts.get('pending') ?? 0;
    const uploading = counts.get('uploading') ?? 0;
    const retryWait = counts.get('retry_wait') ?? 0;
    const failed = counts.get('failed') ?? 0;
    const conflict = counts.get('conflict') ?? 0;
    return {
      pending,
      uploading,
      retryWait,
      failed,
      conflict,
      totalUnsynced: pending + uploading + retryWait + failed + conflict,
    };
  }

  async markSyncOpState(
    userId: string,
    opUuid: string,
    state: Exclude<ActivitySyncStatus, 'local_only'>,
    meta?: { errorCode?: string | null; errorMessage?: string | null; nextRetryAtUtc?: string | null },
  ): Promise<void> {
    const nowUtc = new Date().toISOString();
    await this.db.runAsync(
      `UPDATE sync_queue
       SET state = ?,
           attempt_count = CASE WHEN ? = 'uploading' THEN attempt_count + 1 ELSE attempt_count END,
           last_error_code = ?,
           last_error_message = ?,
           next_retry_at_utc = ?,
           updated_at_utc = ?
       WHERE op_uuid = ? AND user_id = ?`,
      [
        state,
        state,
        meta?.errorCode ?? null,
        meta?.errorMessage ?? null,
        meta?.nextRetryAtUtc ?? null,
        nowUtc,
        opUuid,
        userId,
      ],
    );
  }

  /**
   * Cold-start crash recovery per OFFLINE_SYNC_ARCHITECTURE.md §7:
   * - Resets any sync_queue rows stuck in `uploading` back to `pending` (safe due to idempotency).
   * - Returns any uncommitted active session awaiting user Resume / Review / Discard prompt.
   */
  async recoverInterruptedState(userId: string): Promise<{
    interruptedSession: LocalActiveSessionRecord | null;
    resetUploadCount: number;
  }> {
    const nowUtc = new Date().toISOString();
    const resetUploadCount = await this.db.withTransactionAsync(async (tx) => {
      const resetResult = await tx.runAsync(
        `UPDATE sync_queue
         SET state = 'pending', updated_at_utc = ?
         WHERE user_id = ? AND state = 'uploading'`,
        [nowUtc, userId],
      );
      await tx.runAsync(
        `UPDATE local_activities
         SET sync_status = 'pending', updated_at_utc = ?
         WHERE user_id = ? AND sync_status = 'uploading'`,
        [nowUtc, userId],
      );
      return resetResult.changes;
    });
    const interruptedSession = await this.getActiveSession(userId);
    return {
      interruptedSession,
      resetUploadCount,
    };
  }

  private async enqueueSyncOp(
    params: {
      userId: string;
      entityId: string;
      clientActivityId: string;
      opType: SyncOperationType;
      payload: Record<string, unknown>;
      expectedServerVersion?: number | null;
      nowUtc: string;
    },
    executor: SqliteExecutor = this.db,
  ): Promise<void> {
    await executor.runAsync(
      `INSERT INTO sync_queue (
         op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
         payload_json, state, expected_server_version, attempt_count, created_at_utc, updated_at_utc
       ) VALUES (?, ?, 'activity', ?, ?, ?, ?, 'pending', ?, 0, ?, ?)`,
      [
        generateSecureUuid(),
        params.userId,
        params.entityId,
        params.clientActivityId,
        params.opType,
        JSON.stringify(params.payload),
        params.expectedServerVersion ?? null,
        params.nowUtc,
        params.nowUtc,
      ],
    );
  }
}
