import type {
  SyncErrorCategory,
  SyncPhase,
  SyncQueueState,
  SyncQueueSummary,
  SyncServerSnapshot,
  SyncUpdateQueuePayload,
} from '@lft-strava/shared';
import type { SqliteExecutor } from '../storage/sqlite';

export interface SyncOutboxJob {
  opUuid: string;
  userId: string;
  entityType: 'activity';
  entityId: string;
  clientActivityId: string;
  opType: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  state: SyncQueueState;
  syncPhase: SyncPhase;
  gpsCursorSeq: number;
  expectedServerVersion: number | null;
  serverSnapshot: SyncServerSnapshot | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAtUtc: string | null;
  lastHttpStatus: number | null;
  errorCategory: SyncErrorCategory | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  completedAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

interface SyncOutboxRow {
  op_uuid: string;
  user_id: string;
  entity_type: 'activity';
  entity_id: string;
  client_activity_id: string;
  op_type: 'create' | 'update' | 'delete';
  payload_json: string;
  state: SyncQueueState;
  sync_phase: SyncPhase;
  gps_cursor_seq: number;
  expected_server_version: number | null;
  server_snapshot_json: string | null;
  attempt_count: number;
  max_attempts: number;
  next_retry_at_utc: string | null;
  last_http_status: number | null;
  error_category: SyncErrorCategory | null;
  last_error_code: string | null;
  last_error_message: string | null;
  completed_at_utc: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

function mapRow(row: SyncOutboxRow): SyncOutboxJob {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(row.payload_json) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  let serverSnapshot: SyncServerSnapshot | null = null;
  if (row.server_snapshot_json) {
    try {
      const parsed = JSON.parse(row.server_snapshot_json) as unknown;
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        serverSnapshot = parsed as SyncServerSnapshot;
      }
    } catch {
      serverSnapshot = null;
    }
  }
  return {
    opUuid: row.op_uuid,
    userId: row.user_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    clientActivityId: row.client_activity_id,
    opType: row.op_type,
    payload,
    state: row.state,
    syncPhase: row.sync_phase,
    gpsCursorSeq: row.gps_cursor_seq,
    expectedServerVersion: row.expected_server_version ?? null,
    serverSnapshot,
    attemptCount: row.attempt_count,
    maxAttempts: row.max_attempts,
    nextRetryAtUtc: row.next_retry_at_utc,
    lastHttpStatus: row.last_http_status,
    errorCategory: row.error_category,
    lastErrorCode: row.last_error_code,
    lastErrorMessage: row.last_error_message,
    completedAtUtc: row.completed_at_utc,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
  };
}

/**
 * Ownership-scoped repository operating strictly on the existing `sync_queue` table
 * (extended by SQLite migrations v5 and v6). Zero second queue tables.
 */
export class SyncQueueRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async listEligibleJobs(
    userId: string,
    nowUtc = new Date().toISOString(),
    limit = 25,
  ): Promise<SyncOutboxJob[]> {
    const rows = await this.db.getAllAsync<SyncOutboxRow>(
      `SELECT *
       FROM sync_queue
       WHERE user_id = ?
         AND op_type = 'create'
         AND (
           state = 'pending'
           OR (state = 'retry_wait' AND (next_retry_at_utc IS NULL OR next_retry_at_utc <= ?))
         )
       ORDER BY created_at_utc ASC
       LIMIT ?`,
      [userId, nowUtc, limit],
    );
    return rows.map(mapRow);
  }

  async getJobByOpUuid(userId: string, opUuid: string): Promise<SyncOutboxJob | null> {
    const row = await this.db.getFirstAsync<SyncOutboxRow>(
      `SELECT * FROM sync_queue WHERE user_id = ? AND op_uuid = ?`,
      [userId, opUuid],
    );
    return row ? mapRow(row) : null;
  }

  async getLatestJobForActivity(userId: string, activityId: string): Promise<SyncOutboxJob | null> {
    const row = await this.db.getFirstAsync<SyncOutboxRow>(
      `SELECT *
       FROM sync_queue
       WHERE user_id = ? AND entity_type = 'activity' AND entity_id = ?
       ORDER BY created_at_utc DESC
       LIMIT 1`,
      [userId, activityId],
    );
    return row ? mapRow(row) : null;
  }

  async listJobsForUser(userId: string, limit = 100): Promise<SyncOutboxJob[]> {
    const rows = await this.db.getAllAsync<SyncOutboxRow>(
      `SELECT *
       FROM sync_queue
       WHERE user_id = ?
       ORDER BY created_at_utc DESC
       LIMIT ?`,
      [userId, limit],
    );
    return rows.map(mapRow);
  }

  async getSummary(userId: string): Promise<SyncQueueSummary> {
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

  /**
   * Atomically claims an eligible job into `uploading` and marks the parent activity uploading.
   * Prevents duplicate simultaneous uploads of the same activity.
   */
  async claimJob(userId: string, opUuid: string, nowUtc = new Date().toISOString()): Promise<SyncOutboxJob | null> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getJobByOpUuid(userId, opUuid);
      if (!existing || (existing.state !== 'pending' && existing.state !== 'retry_wait')) {
        return null;
      }

      const res = await this.db.runAsync(
        `UPDATE sync_queue
         SET state = 'uploading',
             attempt_count = attempt_count + 1,
             updated_at_utc = ?
         WHERE user_id = ? AND op_uuid = ? AND state IN ('pending', 'retry_wait')`,
        [nowUtc, userId, opUuid],
      );
      if (res.changes === 0) {
        return null;
      }

      await this.db.runAsync(
        `UPDATE local_activities
         SET sync_status = 'uploading', updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [nowUtc, userId, existing.entityId],
      );

      return this.getJobByOpUuid(userId, opUuid);
    });
  }

  async saveEnvelopeAck(params: {
    userId: string;
    opUuid: string;
    activityId: string;
    serverId: string;
    serverVersion: number;
    nowUtc?: string;
  }): Promise<void> {
    const nowUtc = params.nowUtc ?? new Date().toISOString();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE local_activities
         SET server_id = ?,
             server_version = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [params.serverId, params.serverVersion, nowUtc, params.userId, params.activityId],
      );
      await this.db.runAsync(
        `UPDATE sync_queue
         SET sync_phase = 'details',
             updated_at_utc = ?
         WHERE user_id = ? AND op_uuid = ?`,
        [nowUtc, params.userId, params.opUuid],
      );
    });
  }

  async advanceGpsCursor(
    userId: string,
    opUuid: string,
    nextCursorOffset: number,
    nowUtc = new Date().toISOString(),
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE sync_queue
       SET gps_cursor_seq = ?,
           updated_at_utc = ?
       WHERE user_id = ? AND op_uuid = ?`,
      [Math.max(0, Math.floor(nextCursorOffset)), nowUtc, userId, opUuid],
    );
  }

  async markSynced(params: {
    userId: string;
    opUuid: string;
    activityId: string;
    serverId: string;
    serverVersion: number;
    nowUtc?: string;
  }): Promise<void> {
    const nowUtc = params.nowUtc ?? new Date().toISOString();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE local_activities
         SET sync_status = 'synced',
             server_id = ?,
             server_version = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [params.serverId, params.serverVersion, nowUtc, params.userId, params.activityId],
      );
      await this.db.runAsync(
        `UPDATE sync_queue
         SET state = 'synced',
             sync_phase = 'done',
             next_retry_at_utc = NULL,
             last_http_status = 200,
             error_category = NULL,
             last_error_code = NULL,
             last_error_message = NULL,
             completed_at_utc = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND op_uuid = ?`,
        [nowUtc, nowUtc, params.userId, params.opUuid],
      );
    });
  }

  async markFailure(params: {
    userId: string;
    opUuid: string;
    activityId: string;
    nextQueueState: 'pending' | 'retry_wait' | 'failed' | 'conflict';
    nextActivityStatus: 'pending' | 'failed' | 'conflict';
    errorCategory: SyncErrorCategory;
    errorCode: string;
    errorMessage: string;
    httpStatus: number | null;
    nextRetryAtUtc: string | null;
    nowUtc?: string;
  }): Promise<void> {
    const nowUtc = params.nowUtc ?? new Date().toISOString();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE local_activities
         SET sync_status = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [params.nextActivityStatus, nowUtc, params.userId, params.activityId],
      );
      await this.db.runAsync(
        `UPDATE sync_queue
         SET state = ?,
             error_category = ?,
             last_http_status = ?,
             last_error_code = ?,
             last_error_message = ?,
             next_retry_at_utc = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND op_uuid = ?`,
        [
          params.nextQueueState,
          params.errorCategory,
          params.httpStatus,
          params.errorCode,
          params.errorMessage,
          params.nextRetryAtUtc,
          nowUtc,
          params.userId,
          params.opUuid,
        ],
      );
    });
  }

  async resetJobForManualRetry(
    userId: string,
    opUuid: string,
    nowUtc = new Date().toISOString(),
  ): Promise<boolean> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getJobByOpUuid(userId, opUuid);
      if (
        !existing ||
        existing.state === 'synced' ||
        existing.state === 'uploading' ||
        existing.state === 'conflict' ||
        existing.state === 'cancelled'
      ) {
        return false;
      }

      await this.db.runAsync(
        `UPDATE sync_queue
         SET state = 'pending',
             next_retry_at_utc = NULL,
             attempt_count = CASE WHEN attempt_count >= max_attempts THEN 0 ELSE attempt_count END,
             updated_at_utc = ?
         WHERE user_id = ? AND op_uuid = ?`,
        [nowUtc, userId, opUuid],
      );
      await this.db.runAsync(
        `UPDATE local_activities
         SET sync_status = 'pending',
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [nowUtc, userId, existing.entityId],
      );
      return true;
    });
  }

  async setExpectedServerVersion(
    userId: string,
    opUuid: string,
    expectedServerVersion: number,
    nowUtc = new Date().toISOString(),
  ): Promise<boolean> {
    if (!Number.isInteger(expectedServerVersion) || expectedServerVersion < 1) {
      throw new Error('expectedServerVersion must be a positive integer.');
    }
    // Immutability invariant: never change expected_server_version after a job has been attempted.
    const res = await this.db.runAsync(
      `UPDATE sync_queue
       SET expected_server_version = ?,
           updated_at_utc = ?
       WHERE user_id = ?
         AND op_uuid = ?
         AND state = 'pending'
         AND attempt_count = 0`,
      [expectedServerVersion, nowUtc, userId, opUuid],
    );
    return res.changes > 0;
  }

  async saveServerSnapshot(
    userId: string,
    opUuid: string,
    snapshot: SyncServerSnapshot,
    nowUtc = new Date().toISOString(),
  ): Promise<boolean> {
    const res = await this.db.runAsync(
      `UPDATE sync_queue
       SET server_snapshot_json = ?,
           updated_at_utc = ?
       WHERE user_id = ? AND op_uuid = ?`,
      [JSON.stringify(snapshot), nowUtc, userId, opUuid],
    );
    return res.changes > 0;
  }

  async markCancelled(
    userId: string,
    opUuid: string,
    nowUtc = new Date().toISOString(),
  ): Promise<boolean> {
    const res = await this.db.runAsync(
      `UPDATE sync_queue
       SET state = 'cancelled',
           next_retry_at_utc = NULL,
           updated_at_utc = ?
       WHERE user_id = ?
         AND op_uuid = ?
         AND state IN ('pending', 'retry_wait', 'failed', 'conflict')`,
      [nowUtc, userId, opUuid],
    );
    return res.changes > 0;
  }

  /**
   * Safely merges a new local edit into an existing `update` queue job ONLY when
   * `attempt_count === 0 && state === 'pending'`.
   *
   * Preserves the existing `op_uuid`, explicit `notes: null` (clear vs omit),
   * and `visibility`. Refuses mutation once the operation has ever been attempted.
   */
  async coalescePendingUpdateJob(
    userId: string,
    opUuid: string,
    patch: SyncUpdateQueuePayload,
    nowUtc = new Date().toISOString(),
  ): Promise<{ coalesced: boolean; job: SyncOutboxJob | null }> {
    return this.db.withTransactionAsync(async () => {
      const existing = await this.getJobByOpUuid(userId, opUuid);
      if (
        !existing ||
        existing.opType !== 'update' ||
        existing.state !== 'pending' ||
        existing.attemptCount !== 0
      ) {
        return { coalesced: false, job: existing };
      }

      const nextPayload: Record<string, unknown> = { ...existing.payload };
      if (Object.prototype.hasOwnProperty.call(patch, 'title') && patch.title !== undefined) {
        nextPayload.title = patch.title;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'notes') && patch.notes !== undefined) {
        // Explicit `null` is preserved so the server clears notes.
        nextPayload.notes = patch.notes;
      }
      if (
        Object.prototype.hasOwnProperty.call(patch, 'visibility') &&
        patch.visibility !== undefined
      ) {
        nextPayload.visibility = patch.visibility;
      }

      const nextExpectedVersion =
        patch.expectedServerVersion !== undefined && patch.expectedServerVersion !== null
          ? patch.expectedServerVersion
          : existing.expectedServerVersion;

      if (
        nextExpectedVersion !== null &&
        (!Number.isInteger(nextExpectedVersion) || nextExpectedVersion < 1)
      ) {
        throw new Error('expectedServerVersion must be a positive integer.');
      }

      const res = await this.db.runAsync(
        `UPDATE sync_queue
         SET payload_json = ?,
             expected_server_version = ?,
             updated_at_utc = ?
         WHERE user_id = ?
           AND op_uuid = ?
           AND op_type = 'update'
           AND state = 'pending'
           AND attempt_count = 0`,
        [JSON.stringify(nextPayload), nextExpectedVersion, nowUtc, userId, opUuid],
      );

      if (res.changes === 0) {
        return { coalesced: false, job: await this.getJobByOpUuid(userId, opUuid) };
      }

      return { coalesced: true, job: await this.getJobByOpUuid(userId, opUuid) };
    });
  }

  async resetInterruptedUploads(userId: string, nowUtc = new Date().toISOString()): Promise<number> {
    return this.db.withTransactionAsync(async () => {
      const res = await this.db.runAsync(
        `UPDATE sync_queue
         SET state = 'pending', updated_at_utc = ?
         WHERE user_id = ? AND state = 'uploading'`,
        [nowUtc, userId],
      );
      await this.db.runAsync(
        `UPDATE local_activities
         SET sync_status = 'pending', updated_at_utc = ?
         WHERE user_id = ? AND sync_status = 'uploading'`,
        [nowUtc, userId],
      );
      return res.changes;
    });
  }
}
