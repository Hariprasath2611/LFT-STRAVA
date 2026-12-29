import {
  compareThreeWayMetadata,
  deriveLocalDateKey,
  type CanonicalActivityResponse,
  type ConflictServerSnapshot,
  type SyncUpdateQueuePayload,
} from '@lft-strava/shared';
import { generateSecureUuid } from '../random';
import { ConflictRepository } from '../storage/conflictRepository';
import { LocalActivityRepository } from '../storage/localActivityRepository';
import type { SqliteExecutor } from '../storage/sqlite';
import { SyncMetadataRepository } from '../storage/syncMetadataRepository';
import type { ActivitySyncApi } from './activitySyncApi';
import {
  buildCanonicalConflictSnapshot,
  buildLocalConflictSnapshot,
  doesSnapshotMatchLocalActivity,
} from './conflictHelpers';
import { SyncQueueRepository } from './syncQueueRepository';

const WATERMARK_OVERLAP_MS = 5_000;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGES_PER_PASS = 20;

export interface PullSyncReport {
  ran: boolean;
  authPaused: boolean;
  pagesFetched: number;
  importedCount: number;
  updatedCount: number;
  tombstonedCount: number;
  autoMergedCount: number;
  autoResolvedCount: number;
  conflictsOpened: number;
  skippedCount: number;
}

/**
 * Incremental delta pull reconciler using `GET /api/v1/activities?updatedSinceUtc=...&includeDeleted=true`.
 *
 * Safety invariants:
 * - Strictly scoped to verified `activeUserId`; re-verifies account before every page.
 * - Never overwrites local activities that have unsettled queue operations or open conflicts.
 * - Auto-merges strictly disjoint metadata fields (`title`, `notes`, `visibility`) ONLY when
 *   a valid `base_server_snapshot_json` exists and neither side deleted the record.
 * - Advances the `sync_metadata` watermark strictly after a page commits cleanly.
 */
export class ActivityPullSyncService {
  constructor(
    private readonly db: SqliteExecutor,
    private readonly api: ActivitySyncApi,
    private readonly options: {
      pageSize?: number;
      maxPagesPerPass?: number;
      nowMs?: () => number;
    } = {},
  ) {}

  async pullDeltas(
    activeUserId: string,
    getAuthenticatedUserId: () => string | null,
  ): Promise<PullSyncReport> {
    const report: PullSyncReport = {
      ran: true,
      authPaused: false,
      pagesFetched: 0,
      importedCount: 0,
      updatedCount: 0,
      tombstonedCount: 0,
      autoMergedCount: 0,
      autoResolvedCount: 0,
      conflictsOpened: 0,
      skippedCount: 0,
    };

    if (getAuthenticatedUserId() !== activeUserId) {
      report.ran = false;
      report.authPaused = true;
      return report;
    }

    const metaRepo = new SyncMetadataRepository(this.db);
    const previousWatermark = await metaRepo.getActivitiesDeltaWatermark(activeUserId);
    const updatedSinceUtc = previousWatermark
      ? new Date(Math.max(0, Date.parse(previousWatermark) - WATERMARK_OVERLAP_MS)).toISOString()
      : undefined;

    const pageSize = this.options.pageSize ?? DEFAULT_PAGE_SIZE;
    const maxPages = this.options.maxPagesPerPass ?? MAX_PAGES_PER_PASS;
    let cursor: string | undefined;
    let latestWatermark: string | null = previousWatermark;
    const nowUtc = () => new Date((this.options.nowMs ?? Date.now)()).toISOString();

    for (let pageIdx = 0; pageIdx < maxPages; pageIdx += 1) {
      if (getAuthenticatedUserId() !== activeUserId) {
        report.authPaused = true;
        break;
      }

      const page = await this.api.listActivities({
        limit: pageSize,
        cursor,
        updatedSinceUtc,
        includeDeleted: true,
      });
      report.pagesFetched += 1;

      await this.db.withTransactionAsync(async (tx) => {
        for (const item of page.items) {
          const outcome = await this.reconcileServerItem(tx, activeUserId, item, nowUtc());
          if (outcome === 'imported') report.importedCount += 1;
          else if (outcome === 'updated') report.updatedCount += 1;
          else if (outcome === 'tombstoned') report.tombstonedCount += 1;
          else if (outcome === 'auto_merged') report.autoMergedCount += 1;
          else if (outcome === 'auto_resolved') report.autoResolvedCount += 1;
          else if (outcome === 'conflict') report.conflictsOpened += 1;
          else report.skippedCount += 1;

          if (!latestWatermark || Date.parse(item.updatedAtUtc) > Date.parse(latestWatermark)) {
            latestWatermark = item.updatedAtUtc;
          }
        }
      });

      if (!page.hasMore || !page.nextCursor) {
        // When caught up completely, advance watermark to serverTimeUtc (or latest item seen).
        const nextWatermark = latestWatermark ?? page.serverTimeUtc;
        if (nextWatermark) {
          await metaRepo.setActivitiesDeltaWatermark(activeUserId, nextWatermark, nowUtc());
        }
        break;
      }

      cursor = page.nextCursor;
    }

    return report;
  }

  private async reconcileServerItem(
    tx: SqliteExecutor,
    userId: string,
    serverItem: CanonicalActivityResponse,
    nowUtc: string,
  ): Promise<
    'imported' | 'updated' | 'tombstoned' | 'auto_merged' | 'auto_resolved' | 'conflict' | 'skipped'
  > {
    const serverSnapshot = buildCanonicalConflictSnapshot(serverItem);
    const activityRepo = new LocalActivityRepository(tx);
    const queueRepo = new SyncQueueRepository(tx);
    const conflictRepo = new ConflictRepository(tx);

    // Match by clientActivityId first (always unique per user), falling back to server_id.
    let local = await activityRepo.getActivityByClientId(userId, serverItem.clientActivityId, {
      includeDeleted: true,
    });
    if (!local) {
      const byServerRow = await tx.getFirstAsync<{ id: string }>(
        `SELECT id FROM local_activities WHERE user_id = ? AND server_id = ? LIMIT 1`,
        [userId, serverItem.serverId],
      );
      if (byServerRow) {
        local = await activityRepo.getActivityById(userId, byServerRow.id, { includeDeleted: true });
      }
    }

    // Case 1: New remote activity (not present locally)
    if (!local) {
      if (serverItem.deletedAtUtc !== null) {
        return 'skipped';
      }
      await this.insertRemoteActivity(tx, userId, serverItem, serverSnapshot, nowUtc);
      return 'imported';
    }

    // Identity safety guard: never reconcile mismatched sport/engine/UUID records.
    if (!doesSnapshotMatchLocalActivity(local, serverSnapshot)) {
      await this.openOrSupersedeConflict(conflictRepo, tx, {
        userId,
        activityId: local.id,
        conflictType: 'idempotency_conflict',
        baseSnapshot: local.baseServerSnapshot ?? null,
        localSnapshot: buildLocalConflictSnapshot(local),
        serverSnapshot,
        conflictingFields: [],
        nowUtc,
      });
      await tx.runAsync(
        `UPDATE local_activities SET sync_status = 'conflict', updated_at_utc = ? WHERE id = ? AND user_id = ?`,
        [nowUtc, local.id, userId],
      );
      return 'conflict';
    }

    // Determine whether local has unsettled queue operations or an active conflict.
    const unsettledRow = await tx.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt
       FROM sync_queue
       WHERE user_id = ?
         AND entity_type = 'activity'
         AND entity_id = ?
         AND state NOT IN ('synced', 'cancelled')`,
      [userId, local.id],
    );
    const openConflict = await conflictRepo.getOpenConflictForActivity(userId, local.id);
    const hasPendingLocalChanges =
      Number(unsettledRow?.cnt ?? 0) > 0 ||
      openConflict !== null ||
      local.syncStatus === 'pending' ||
      local.syncStatus === 'uploading' ||
      local.syncStatus === 'failed' ||
      local.syncStatus === 'conflict';

    // Case 2: Clean local copy (safe to apply remote update or remote tombstone directly)
    if (!hasPendingLocalChanges) {
      if (serverItem.deletedAtUtc !== null) {
        if (local.deletedAtUtc && local.deletedSource === 'remote' && (local.serverVersion ?? 0) >= serverItem.version) {
          return 'skipped';
        }
        await activityRepo.markRemoteDeleted(userId, local.id, {
          deletedAtUtc: serverItem.deletedAtUtc,
          serverVersion: serverItem.version,
          baseSnapshot: serverSnapshot,
          syncedAtUtc: nowUtc,
        });
        return 'tombstoned';
      }

      if ((local.serverVersion ?? 0) >= serverItem.version && local.baseServerSnapshot) {
        return 'skipped';
      }

      await tx.runAsync(
        `UPDATE local_activities
         SET title = ?,
             notes = ?,
             visibility = ?,
             duration_seconds = ?,
             distance_meters = ?,
             server_id = ?,
             server_version = ?,
             base_server_snapshot_json = ?,
             last_synced_at_utc = ?,
             sync_status = 'synced',
             updated_at_utc = ?
         WHERE id = ? AND user_id = ?`,
        [
          serverItem.title,
          serverItem.notes,
          serverItem.visibility,
          Math.max(0, Math.round(serverItem.elapsedSeconds)),
          Math.max(0, serverItem.distanceMeters),
          serverItem.serverId,
          serverItem.version,
          JSON.stringify(serverSnapshot),
          nowUtc,
          nowUtc,
          local.id,
          userId,
        ],
      );
      return 'updated';
    }

    // Case 3: Dirty local copy vs remote deletion
    if (serverItem.deletedAtUtc !== null) {
      if (local.deletedAtUtc !== null) {
        // Both sides agree it is deleted -> confirm tombstone cleanly.
        await queueRepo.cancelJobsForActivity(userId, local.id, { unattemptedOnly: false }, nowUtc);
        if (openConflict) {
          await conflictRepo.markResolved(userId, openConflict.id, 'remove_local', {
            resolvedAtUtc: nowUtc,
          });
        }
        await activityRepo.markRemoteDeleted(userId, local.id, {
          deletedAtUtc: serverItem.deletedAtUtc,
          serverVersion: serverItem.version,
          baseSnapshot: serverSnapshot,
          syncedAtUtc: nowUtc,
        });
        return 'auto_resolved';
      }

      await this.openOrSupersedeConflict(conflictRepo, tx, {
        userId,
        activityId: local.id,
        conflictType: 'remote_deletion_with_local_changes',
        baseSnapshot: local.baseServerSnapshot ?? null,
        localSnapshot: buildLocalConflictSnapshot(local),
        serverSnapshot,
        conflictingFields: [],
        nowUtc,
      });
      await tx.runAsync(
        `UPDATE local_activities SET sync_status = 'conflict', updated_at_utc = ? WHERE id = ? AND user_id = ?`,
        [nowUtc, local.id, userId],
      );
      return 'conflict';
    }

    // Case 4: Dirty local copy vs remote metadata update (skip if server version already known)
    if (local.serverVersion !== null && serverItem.version <= local.serverVersion) {
      return 'skipped';
    }

    const merge = compareThreeWayMetadata({
      base: local.baseServerSnapshot
        ? {
            title: local.baseServerSnapshot.title,
            notes: local.baseServerSnapshot.notes,
            visibility: local.baseServerSnapshot.visibility,
          }
        : null,
      local: {
        title: local.title,
        notes: local.notes,
        visibility: local.visibility,
      },
      server: {
        title: serverItem.title,
        notes: serverItem.notes,
        visibility: serverItem.visibility,
      },
      localDeleted: local.deletedAtUtc !== null,
      remoteDeleted: false,
    });

    if (merge.canAutoMerge && merge.proposedMerge) {
      if (merge.reason === 'no_changes' || merge.reason === 'converged') {
        await queueRepo.cancelJobsForActivity(userId, local.id, { opTypes: ['update'], unattemptedOnly: true }, nowUtc);
        await activityRepo.recordServerSyncAcknowledgement(userId, local.id, {
          snapshot: serverSnapshot,
          syncedAtUtc: nowUtc,
        });
        const remaining = await tx.getFirstAsync<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM sync_queue WHERE user_id = ? AND entity_id = ? AND state NOT IN ('synced', 'cancelled')`,
          [userId, local.id],
        );
        if (Number(remaining?.cnt ?? 0) === 0 && !openConflict) {
          await tx.runAsync(
            `UPDATE local_activities SET sync_status = 'synced', updated_at_utc = ? WHERE id = ? AND user_id = ?`,
            [nowUtc, local.id, userId],
          );
        }
        return 'auto_resolved';
      }

      // Strictly disjoint metadata changes: apply merged view, update base = server, and queue fresh PATCH for local-only fields.
      const patchPayload: SyncUpdateQueuePayload = {
        expectedServerVersion: serverItem.version,
      };
      for (const field of merge.localChangedFields) {
        if (field === 'title') patchPayload.title = merge.proposedMerge.title;
        if (field === 'notes') patchPayload.notes = merge.proposedMerge.notes;
        if (field === 'visibility') patchPayload.visibility = merge.proposedMerge.visibility;
      }

      await queueRepo.cancelJobsForActivity(userId, local.id, { opTypes: ['update'], unattemptedOnly: true }, nowUtc);
      await tx.runAsync(
        `UPDATE local_activities
         SET title = ?,
             notes = ?,
             visibility = ?,
             server_id = ?,
             server_version = ?,
             base_server_snapshot_json = ?,
             last_synced_at_utc = ?,
             sync_status = ?,
             version = version + 1,
             updated_at_utc = ?
         WHERE id = ? AND user_id = ?`,
        [
          merge.proposedMerge.title,
          merge.proposedMerge.notes,
          merge.proposedMerge.visibility,
          serverItem.serverId,
          serverItem.version,
          JSON.stringify(serverSnapshot),
          nowUtc,
          merge.localChangedFields.length > 0 ? 'pending' : 'synced',
          nowUtc,
          local.id,
          userId,
        ],
      );

      if (merge.localChangedFields.length > 0) {
        await tx.runAsync(
          `INSERT INTO sync_queue (
             op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
             payload_json, state, expected_server_version, attempt_count, created_at_utc, updated_at_utc
           ) VALUES (?, ?, 'activity', ?, ?, 'update', ?, 'pending', ?, 0, ?, ?)`,
          [
            generateSecureUuid(),
            userId,
            local.id,
            local.clientActivityId,
            JSON.stringify(patchPayload),
            serverItem.version,
            nowUtc,
            nowUtc,
          ],
        );
      }
      return 'auto_merged';
    }

    await this.openOrSupersedeConflict(conflictRepo, tx, {
      userId,
      activityId: local.id,
      conflictType: 'concurrent_update',
      baseSnapshot: local.baseServerSnapshot ?? null,
      localSnapshot: buildLocalConflictSnapshot(local),
      serverSnapshot,
      conflictingFields: merge.overlappingFields,
      nowUtc,
    });
    await tx.runAsync(
      `UPDATE local_activities SET sync_status = 'conflict', updated_at_utc = ? WHERE id = ? AND user_id = ?`,
      [nowUtc, local.id, userId],
    );
    return 'conflict';
  }

  private async insertRemoteActivity(
    tx: SqliteExecutor,
    userId: string,
    serverItem: CanonicalActivityResponse,
    serverSnapshot: ConflictServerSnapshot,
    nowUtc: string,
  ): Promise<void> {
    const localDate = deriveLocalDateKey(serverItem.startedAtUtc, serverItem.localTimezone || 'UTC');
    await tx.runAsync(
      `INSERT INTO local_activities (
         id, user_id, client_activity_id, sport_type, engine_type, status,
         title, notes, started_at_utc, ended_at_utc, local_date, local_timezone,
         duration_seconds, distance_meters, distance_unit, metadata_json, visibility,
         sync_status, version, server_id, server_version, base_server_snapshot_json,
         last_synced_at_utc, deleted_source, deleted_at_utc, created_at_utc, updated_at_utc
       ) VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, 'km', ?, ?, 'synced', 1, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      [
        generateSecureUuid(),
        userId,
        serverItem.clientActivityId,
        serverItem.sportType,
        serverItem.engineType,
        serverItem.title,
        serverItem.notes,
        serverItem.startedAtUtc,
        serverItem.endedAtUtc,
        localDate,
        serverItem.localTimezone || 'UTC',
        Math.max(0, Math.round(serverItem.elapsedSeconds)),
        Math.max(0, serverItem.distanceMeters),
        JSON.stringify({
          elevationGainMeters: serverItem.elevationGainMeters,
        }),
        serverItem.visibility,
        serverItem.serverId,
        serverItem.version,
        JSON.stringify(serverSnapshot),
        nowUtc,
        serverItem.startedAtUtc,
        nowUtc,
      ],
    );
  }

  private async openOrSupersedeConflict(
    conflictRepo: ConflictRepository,
    tx: SqliteExecutor,
    params: {
      userId: string;
      activityId: string;
      conflictType:
        | 'version_conflict'
        | 'activity_deleted'
        | 'idempotency_conflict'
        | 'concurrent_update'
        | 'remote_deletion_with_local_changes';
      baseSnapshot: ConflictServerSnapshot | null;
      localSnapshot: ConflictServerSnapshot;
      serverSnapshot: ConflictServerSnapshot;
      conflictingFields: ('title' | 'notes' | 'visibility')[];
      nowUtc: string;
    },
  ): Promise<void> {
    const existing = await conflictRepo.getOpenConflictForActivity(
      params.userId,
      params.activityId,
    );
    if (existing) {
      const sameServerState =
        existing.conflictType === params.conflictType &&
        existing.serverSnapshot?.version === params.serverSnapshot?.version &&
        existing.serverSnapshot?.deletedAtUtc === params.serverSnapshot?.deletedAtUtc &&
        existing.localSnapshot.title === params.localSnapshot.title &&
        existing.localSnapshot.notes === params.localSnapshot.notes &&
        existing.localSnapshot.visibility === params.localSnapshot.visibility;
      if (sameServerState) {
        return;
      }
      await conflictRepo.markDismissed(params.userId, existing.id, {
        dismissedAtUtc: params.nowUtc,
      });
    }
    await conflictRepo.createConflict({
      userId: params.userId,
      activityId: params.activityId,
      conflictType: params.conflictType,
      baseSnapshot: params.baseSnapshot,
      localSnapshot: params.localSnapshot,
      serverSnapshot: params.serverSnapshot,
      conflictingFields: params.conflictingFields,
      nowUtc: params.nowUtc,
    });
    // Avoid unused warning if tx is needed for future audit hooks
    void tx;
  }
}
