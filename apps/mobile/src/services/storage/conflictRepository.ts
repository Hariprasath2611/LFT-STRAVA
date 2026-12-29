import {
  CONFLICT_RETENTION_DAYS,
  assertResolutionActionCompatible,
  computeConflictExpiryUtc,
  isConflictStatus,
  isConflictType,
  transitionConflictStatus,
  validateConflictSnapshot,
  type ActivityConflictRecord,
  type ConflictMetadataField,
  type ConflictMetadataValues,
  type ConflictResolutionAction,
  type ConflictServerSnapshot,
  type ConflictStatus,
  type ConflictType,
} from '@lft-strava/shared';
import { generateSecureUuid } from '../random';
import type { SqliteExecutor } from './sqlite';

interface ConflictRow {
  id: string;
  user_id: string;
  activity_id: string;
  op_uuid: string | null;
  conflict_type: ConflictType;
  status: ConflictStatus;
  base_snapshot_json: string | null;
  local_snapshot_json: string;
  server_snapshot_json: string | null;
  conflicting_fields_json: string;
  proposed_merge_json: string | null;
  resolution_action: ConflictResolutionAction | null;
  created_at_utc: string;
  updated_at_utc: string;
  resolved_at_utc: string | null;
  expires_at_utc: string | null;
}

export interface CreateConflictInput {
  id?: string;
  userId: string;
  activityId: string;
  opUuid?: string | null;
  conflictType: ConflictType;
  baseSnapshot?: ConflictServerSnapshot | null;
  localSnapshot: ConflictServerSnapshot;
  serverSnapshot?: ConflictServerSnapshot | null;
  conflictingFields?: readonly ConflictMetadataField[];
  proposedMerge?: ConflictMetadataValues | null;
  nowUtc?: string;
}

export class ConflictNotFoundError extends Error {
  constructor(public readonly conflictId: string) {
    super(`Conflict "${conflictId}" was not found for this user.`);
    this.name = 'ConflictNotFoundError';
  }
}

function parseJsonOrNull<T>(raw: string | null): T | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function mapConflictRow(row: ConflictRow): ActivityConflictRecord {
  const parsedFields = parseJsonOrNull<ConflictMetadataField[]>(row.conflicting_fields_json);
  return {
    id: row.id,
    userId: row.user_id,
    activityId: row.activity_id,
    opUuid: row.op_uuid,
    conflictType: row.conflict_type,
    status: row.status,
    baseSnapshot: parseJsonOrNull<ConflictServerSnapshot>(row.base_snapshot_json),
    localSnapshot: parseJsonOrNull<ConflictServerSnapshot>(row.local_snapshot_json) as ConflictServerSnapshot,
    serverSnapshot: parseJsonOrNull<ConflictServerSnapshot>(row.server_snapshot_json),
    conflictingFields: Array.isArray(parsedFields) ? parsedFields : [],
    proposedMerge: parseJsonOrNull<ConflictMetadataValues>(row.proposed_merge_json),
    resolutionAction: row.resolution_action,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
    resolvedAtUtc: row.resolved_at_utc,
    expiresAtUtc: row.expires_at_utc,
  };
}

/**
 * User-scoped SQLite repository for durable `activity_conflicts` records (migration v7).
 *
 * Safety invariants:
 * - Every query strictly scopes by `user_id`.
 * - Validates snapshots, conflict types, lifecycle transitions, and action compatibility.
 * - Never modifies `sync_queue` rows or overwrites `local_activities` metadata.
 * - Retention cleanup deletes ONLY expired `resolved`/`dismissed` rows — never `open`/`resolving`.
 */
export class ConflictRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async createConflict(input: CreateConflictInput): Promise<ActivityConflictRecord> {
    if (!isConflictType(input.conflictType)) {
      throw new Error(`Unsupported conflict type: "${String(input.conflictType)}".`);
    }

    const baseSnapshot = input.baseSnapshot
      ? validateConflictSnapshot(input.baseSnapshot)
      : null;
    const localSnapshot = validateConflictSnapshot(input.localSnapshot);
    const serverSnapshot = input.serverSnapshot
      ? validateConflictSnapshot(input.serverSnapshot, { requireServerIdentity: true })
      : null;

    const id = input.id ?? generateSecureUuid();
    const nowUtc = input.nowUtc ?? new Date().toISOString();
    const conflictingFields = input.conflictingFields ? [...input.conflictingFields] : [];

    await this.db.runAsync(
      `INSERT INTO activity_conflicts (
         id, user_id, activity_id, op_uuid, conflict_type, status,
         base_snapshot_json, local_snapshot_json, server_snapshot_json,
         conflicting_fields_json, proposed_merge_json,
         created_at_utc, updated_at_utc
       ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.userId,
        input.activityId,
        input.opUuid ?? null,
        input.conflictType,
        baseSnapshot ? JSON.stringify(baseSnapshot) : null,
        JSON.stringify(localSnapshot),
        serverSnapshot ? JSON.stringify(serverSnapshot) : null,
        JSON.stringify(conflictingFields),
        input.proposedMerge ? JSON.stringify(input.proposedMerge) : null,
        nowUtc,
        nowUtc,
      ],
    );

    return (await this.getConflictById(input.userId, id))!;
  }

  async getConflictById(userId: string, conflictId: string): Promise<ActivityConflictRecord | null> {
    const row = await this.db.getFirstAsync<ConflictRow>(
      `SELECT * FROM activity_conflicts WHERE user_id = ? AND id = ?`,
      [userId, conflictId],
    );
    return row ? mapConflictRow(row) : null;
  }

  async getOpenConflictForActivity(
    userId: string,
    activityId: string,
  ): Promise<ActivityConflictRecord | null> {
    const row = await this.db.getFirstAsync<ConflictRow>(
      `SELECT *
       FROM activity_conflicts
       WHERE user_id = ?
         AND activity_id = ?
         AND status IN ('open', 'resolving')
       ORDER BY created_at_utc DESC, rowid DESC
       LIMIT 1`,
      [userId, activityId],
    );
    return row ? mapConflictRow(row) : null;
  }

  async listConflicts(
    userId: string,
    options: { status?: ConflictStatus | readonly ConflictStatus[]; limit?: number } = {},
  ): Promise<ActivityConflictRecord[]> {
    const conditions: string[] = ['user_id = ?'];
    const params: (string | number)[] = [userId];

    if (options.status !== undefined) {
      const statuses = Array.isArray(options.status) ? options.status : [options.status];
      for (const s of statuses) {
        if (!isConflictStatus(s)) {
          throw new Error(`Unsupported conflict status: "${String(s)}".`);
        }
      }
      if (statuses.length > 0) {
        const placeholders = statuses.map(() => '?').join(', ');
        conditions.push(`status IN (${placeholders})`);
        params.push(...statuses);
      }
    }

    const limit = Math.max(1, Math.min(200, options.limit ?? 50));
    params.push(limit);

    const rows = await this.db.getAllAsync<ConflictRow>(
      `SELECT *
       FROM activity_conflicts
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at_utc DESC, rowid DESC
       LIMIT ?`,
      params,
    );
    return rows.map(mapConflictRow);
  }

  async updateConflictStatus(
    userId: string,
    conflictId: string,
    nextStatus: Extract<ConflictStatus, 'open' | 'resolving'>,
    nowUtc = new Date().toISOString(),
  ): Promise<ActivityConflictRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const repo = new ConflictRepository(tx);
      const existing = await repo.getConflictById(userId, conflictId);
      if (!existing) {
        throw new ConflictNotFoundError(conflictId);
      }
      const target = transitionConflictStatus(existing.status, nextStatus);
      await tx.runAsync(
        `UPDATE activity_conflicts
         SET status = ?, updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [target, nowUtc, userId, conflictId],
      );
      return (await repo.getConflictById(userId, conflictId))!;
    });
  }

  async updateSnapshots(
    userId: string,
    conflictId: string,
    snapshots: {
      baseSnapshot?: ConflictServerSnapshot | null;
      localSnapshot?: ConflictServerSnapshot;
      serverSnapshot?: ConflictServerSnapshot | null;
      conflictingFields?: readonly ConflictMetadataField[];
    },
    nowUtc = new Date().toISOString(),
  ): Promise<ActivityConflictRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const repo = new ConflictRepository(tx);
      const existing = await repo.getConflictById(userId, conflictId);
      if (!existing) {
        throw new ConflictNotFoundError(conflictId);
      }
      if (existing.status === 'resolved' || existing.status === 'dismissed') {
        throw new Error(`Cannot update snapshots on a "${existing.status}" conflict.`);
      }

      const nextBase =
        snapshots.baseSnapshot === undefined
          ? existing.baseSnapshot
          : snapshots.baseSnapshot === null
            ? null
            : validateConflictSnapshot(snapshots.baseSnapshot);
      const nextLocal =
        snapshots.localSnapshot === undefined
          ? existing.localSnapshot
          : validateConflictSnapshot(snapshots.localSnapshot);
      const nextServer =
        snapshots.serverSnapshot === undefined
          ? existing.serverSnapshot
          : snapshots.serverSnapshot === null
            ? null
            : validateConflictSnapshot(snapshots.serverSnapshot, { requireServerIdentity: true });
      const nextFields =
        snapshots.conflictingFields === undefined
          ? existing.conflictingFields
          : [...snapshots.conflictingFields];

      await tx.runAsync(
        `UPDATE activity_conflicts
         SET base_snapshot_json = ?,
             local_snapshot_json = ?,
             server_snapshot_json = ?,
             conflicting_fields_json = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [
          nextBase ? JSON.stringify(nextBase) : null,
          JSON.stringify(nextLocal),
          nextServer ? JSON.stringify(nextServer) : null,
          JSON.stringify(nextFields),
          nowUtc,
          userId,
          conflictId,
        ],
      );
      return (await repo.getConflictById(userId, conflictId))!;
    });
  }

  async setProposedMerge(
    userId: string,
    conflictId: string,
    proposedMerge: ConflictMetadataValues | null,
    nowUtc = new Date().toISOString(),
  ): Promise<ActivityConflictRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const repo = new ConflictRepository(tx);
      const existing = await repo.getConflictById(userId, conflictId);
      if (!existing) {
        throw new ConflictNotFoundError(conflictId);
      }
      if (existing.status === 'resolved' || existing.status === 'dismissed') {
        throw new Error(`Cannot update proposed merge on a "${existing.status}" conflict.`);
      }

      await tx.runAsync(
        `UPDATE activity_conflicts
         SET proposed_merge_json = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [proposedMerge ? JSON.stringify(proposedMerge) : null, nowUtc, userId, conflictId],
      );
      return (await repo.getConflictById(userId, conflictId))!;
    });
  }

  async markResolved(
    userId: string,
    conflictId: string,
    action: ConflictResolutionAction,
    options: { resolvedAtUtc?: string; retentionDays?: number } = {},
  ): Promise<ActivityConflictRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const repo = new ConflictRepository(tx);
      const existing = await repo.getConflictById(userId, conflictId);
      if (!existing) {
        throw new ConflictNotFoundError(conflictId);
      }
      transitionConflictStatus(existing.status, 'resolved');
      assertResolutionActionCompatible(existing.conflictType, action);

      const resolvedAtUtc = options.resolvedAtUtc ?? new Date().toISOString();
      const expiresAtUtc = computeConflictExpiryUtc(
        resolvedAtUtc,
        options.retentionDays ?? CONFLICT_RETENTION_DAYS,
      );

      await tx.runAsync(
        `UPDATE activity_conflicts
         SET status = 'resolved',
             resolution_action = ?,
             resolved_at_utc = ?,
             expires_at_utc = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [action, resolvedAtUtc, expiresAtUtc, resolvedAtUtc, userId, conflictId],
      );
      return (await repo.getConflictById(userId, conflictId))!;
    });
  }

  async markDismissed(
    userId: string,
    conflictId: string,
    options: { dismissedAtUtc?: string; retentionDays?: number } = {},
  ): Promise<ActivityConflictRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const repo = new ConflictRepository(tx);
      const existing = await repo.getConflictById(userId, conflictId);
      if (!existing) {
        throw new ConflictNotFoundError(conflictId);
      }
      transitionConflictStatus(existing.status, 'dismissed');

      const dismissedAtUtc = options.dismissedAtUtc ?? new Date().toISOString();
      const expiresAtUtc = computeConflictExpiryUtc(
        dismissedAtUtc,
        options.retentionDays ?? CONFLICT_RETENTION_DAYS,
      );

      await tx.runAsync(
        `UPDATE activity_conflicts
         SET status = 'dismissed',
             resolved_at_utc = ?,
             expires_at_utc = ?,
             updated_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [dismissedAtUtc, expiresAtUtc, dismissedAtUtc, userId, conflictId],
      );
      return (await repo.getConflictById(userId, conflictId))!;
    });
  }

  /**
   * Deletes ONLY expired `resolved` or `dismissed` conflict rows for the specified user.
   * Open and resolving conflicts are NEVER deleted by retention cleanup.
   */
  async deleteExpiredResolvedConflicts(
    userId: string,
    nowUtc = new Date().toISOString(),
  ): Promise<number> {
    const res = await this.db.runAsync(
      `DELETE FROM activity_conflicts
       WHERE user_id = ?
         AND status IN ('resolved', 'dismissed')
         AND expires_at_utc IS NOT NULL
         AND expires_at_utc <= ?`,
      [userId, nowUtc],
    );
    return res.changes;
  }
}
