import {
  assertResolutionActionCompatible,
  type ActivityConflictRecord,
  type ConflictMetadataValues,
  type ConflictResolutionAction,
  type SyncDeleteQueuePayload,
  type SyncUpdateQueuePayload,
} from '@lft-strava/shared';
import { generateSecureUuid } from '../random';
import { ConflictNotFoundError, ConflictRepository } from '../storage/conflictRepository';
import { LocalActivityRepository } from '../storage/localActivityRepository';
import type { SqliteExecutor } from '../storage/sqlite';
import { SyncQueueRepository } from './syncQueueRepository';

export interface ResolveConflictResult {
  conflict: ActivityConflictRecord;
  activityId: string;
  clonedActivityId?: string;
  queuedOpUuid?: string;
}

/**
 * Executes explicit user-confirmed conflict resolutions transactionally in SQLite.
 *
 * Guarantees:
 * - Strictly checks `activeUserId === conflict.userId` before mutating any record.
 * - Never mutates an attempted or conflicted `sync_queue` row; always cancels stale rows
 *   and inserts a fresh UUID v4 `op_uuid` for any new outbound mutation.
 * - Never deletes or overwrites GPS points, Gym exercises/sets, or Swimming pool/laps
 *   during metadata resolutions (`keep_local`, `use_server`, `merge_fields`).
 * - `save_as_new` clones the activity and ALL child sport rows before tombstoning the old row.
 */
export class ConflictResolutionService {
  constructor(
    private readonly db: SqliteExecutor,
    private readonly nowMs: () => number = Date.now,
  ) {}

  async resolveConflict(params: {
    activeUserId: string;
    conflictId: string;
    action: ConflictResolutionAction;
    mergedValues?: ConflictMetadataValues;
  }): Promise<ResolveConflictResult> {
    const nowUtc = new Date(this.nowMs()).toISOString();

    return this.db.withTransactionAsync(async (tx) => {
      const conflictRepo = new ConflictRepository(tx);
      const activityRepo = new LocalActivityRepository(tx);
      const queueRepo = new SyncQueueRepository(tx);

      const conflict = await conflictRepo.getConflictById(params.activeUserId, params.conflictId);
      if (!conflict) {
        throw new ConflictNotFoundError(params.conflictId);
      }

      assertResolutionActionCompatible(conflict.conflictType, params.action);

      const activity = await activityRepo.getActivityById(params.activeUserId, conflict.activityId, {
        includeDeleted: true,
      });
      if (!activity) {
        throw new Error(`Activity "${conflict.activityId}" was not found for this user.`);
      }

      await conflictRepo.updateConflictStatus(params.activeUserId, conflict.id, 'resolving', nowUtc);

      let queuedOpUuid: string | undefined;
      let clonedActivityId: string | undefined;
      const serverSnap = conflict.serverSnapshot;

      switch (params.action) {
        case 'keep_local': {
          if (!serverSnap?.serverId || !serverSnap.version) {
            throw new Error('Cannot keep local version without a valid server snapshot.');
          }
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['update'], unattemptedOnly: false },
            nowUtc,
          );
          await tx.runAsync(
            `UPDATE local_activities
             SET server_id = ?,
                 server_version = ?,
                 base_server_snapshot_json = ?,
                 last_synced_at_utc = ?,
                 sync_status = 'pending',
                 version = version + 1,
                 updated_at_utc = ?
             WHERE id = ? AND user_id = ?`,
            [
              serverSnap.serverId,
              serverSnap.version,
              JSON.stringify(serverSnap),
              nowUtc,
              nowUtc,
              activity.id,
              params.activeUserId,
            ],
          );
          queuedOpUuid = generateSecureUuid();
          const payload: SyncUpdateQueuePayload = {
            title: activity.title,
            notes: activity.notes,
            visibility: activity.visibility,
            expectedServerVersion: serverSnap.version,
          };
          await this.insertQueueJob(tx, {
            opUuid: queuedOpUuid,
            userId: params.activeUserId,
            entityId: activity.id,
            clientActivityId: activity.clientActivityId,
            opType: 'update',
            payload: payload as Record<string, unknown>,
            expectedServerVersion: serverSnap.version,
            nowUtc,
          });
          break;
        }

        case 'use_server': {
          if (!serverSnap?.serverId || !serverSnap.version) {
            throw new Error('Cannot apply server version without a valid server snapshot.');
          }
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['update'], unattemptedOnly: false },
            nowUtc,
          );
          await tx.runAsync(
            `UPDATE local_activities
             SET title = ?,
                 notes = ?,
                 visibility = ?,
                 server_id = ?,
                 server_version = ?,
                 base_server_snapshot_json = ?,
                 last_synced_at_utc = ?,
                 sync_status = 'synced',
                 version = version + 1,
                 updated_at_utc = ?
             WHERE id = ? AND user_id = ?`,
            [
              serverSnap.title,
              serverSnap.notes,
              serverSnap.visibility,
              serverSnap.serverId,
              serverSnap.version,
              JSON.stringify(serverSnap),
              nowUtc,
              nowUtc,
              activity.id,
              params.activeUserId,
            ],
          );
          break;
        }

        case 'merge_fields': {
          if (!serverSnap?.serverId || !serverSnap.version) {
            throw new Error('Cannot merge fields without a valid server snapshot.');
          }
          if (!params.mergedValues) {
            throw new Error('Merged field values are required for "merge_fields".');
          }
          const trimmedTitle = params.mergedValues.title.trim();
          if (!trimmedTitle || trimmedTitle.length > 160) {
            throw new Error('Merged title must be between 1 and 160 characters.');
          }
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['update'], unattemptedOnly: false },
            nowUtc,
          );
          await tx.runAsync(
            `UPDATE local_activities
             SET title = ?,
                 notes = ?,
                 visibility = ?,
                 server_id = ?,
                 server_version = ?,
                 base_server_snapshot_json = ?,
                 last_synced_at_utc = ?,
                 sync_status = 'pending',
                 version = version + 1,
                 updated_at_utc = ?
             WHERE id = ? AND user_id = ?`,
            [
              trimmedTitle,
              params.mergedValues.notes,
              params.mergedValues.visibility,
              serverSnap.serverId,
              serverSnap.version,
              JSON.stringify(serverSnap),
              nowUtc,
              nowUtc,
              activity.id,
              params.activeUserId,
            ],
          );
          queuedOpUuid = generateSecureUuid();
          const payload: SyncUpdateQueuePayload = {
            title: trimmedTitle,
            notes: params.mergedValues.notes,
            visibility: params.mergedValues.visibility,
            expectedServerVersion: serverSnap.version,
          };
          await this.insertQueueJob(tx, {
            opUuid: queuedOpUuid,
            userId: params.activeUserId,
            entityId: activity.id,
            clientActivityId: activity.clientActivityId,
            opType: 'update',
            payload: payload as Record<string, unknown>,
            expectedServerVersion: serverSnap.version,
            nowUtc,
          });
          break;
        }

        case 'delete_anyway': {
          if (!serverSnap?.serverId || !serverSnap.version) {
            throw new Error('Cannot delete remote activity without a valid server snapshot.');
          }
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['update', 'delete'], unattemptedOnly: false },
            nowUtc,
          );
          await tx.runAsync(
            `UPDATE local_activities
             SET deleted_at_utc = COALESCE(deleted_at_utc, ?),
                 deleted_source = 'local',
                 server_id = ?,
                 server_version = ?,
                 sync_status = 'pending',
                 version = version + 1,
                 updated_at_utc = ?
             WHERE id = ? AND user_id = ?`,
            [nowUtc, serverSnap.serverId, serverSnap.version, nowUtc, activity.id, params.activeUserId],
          );
          queuedOpUuid = generateSecureUuid();
          const deletePayload: SyncDeleteQueuePayload = {
            serverId: serverSnap.serverId,
            expectedServerVersion: serverSnap.version,
          };
          await this.insertQueueJob(tx, {
            opUuid: queuedOpUuid,
            userId: params.activeUserId,
            entityId: activity.id,
            clientActivityId: activity.clientActivityId,
            opType: 'delete',
            payload: deletePayload as Record<string, unknown>,
            expectedServerVersion: serverSnap.version,
            nowUtc,
          });
          break;
        }

        case 'remove_local': {
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['create', 'update', 'delete'], unattemptedOnly: false },
            nowUtc,
          );
          await activityRepo.markRemoteDeleted(params.activeUserId, activity.id, {
            deletedAtUtc: serverSnap?.deletedAtUtc ?? nowUtc,
            serverVersion: serverSnap?.version ?? activity.serverVersion,
            baseSnapshot: serverSnap ?? null,
            syncedAtUtc: nowUtc,
          });
          break;
        }

        case 'save_as_new': {
          clonedActivityId = generateSecureUuid();
          const clonedClientId = generateSecureUuid();
          const clonedSessionUuid = generateSecureUuid();

          await tx.runAsync(
            `INSERT INTO local_activities (
               id, user_id, client_activity_id, sport_type, engine_type, status,
               title, notes, started_at_utc, ended_at_utc, local_date, local_timezone,
               duration_seconds, distance_meters, distance_unit, metadata_json, visibility,
               sync_status, version, server_id, server_version, deleted_source, deleted_at_utc,
               created_at_utc, updated_at_utc
             ) VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, NULL, NULL, NULL, NULL, ?, ?)`,
            [
              clonedActivityId,
              params.activeUserId,
              clonedClientId,
              activity.sportType,
              activity.engineType,
              activity.title,
              activity.notes,
              activity.startedAtUtc,
              activity.endedAtUtc,
              activity.localDate,
              activity.localTimezone,
              activity.durationSeconds,
              activity.distanceMeters,
              activity.distanceUnit,
              JSON.stringify(activity.metadata),
              activity.visibility,
              nowUtc,
              nowUtc,
            ],
          );

          // Preserve all sport-specific child rows on the cloned workout before tombstoning old row.
          await this.cloneChildDetails(tx, activity.id, clonedActivityId, clonedSessionUuid, nowUtc);

          queuedOpUuid = generateSecureUuid();
          await this.insertQueueJob(tx, {
            opUuid: queuedOpUuid,
            userId: params.activeUserId,
            entityId: clonedActivityId,
            clientActivityId: clonedClientId,
            opType: 'create',
            payload: {
              version: 1,
              clientActivityId: clonedClientId,
              sportType: activity.sportType,
              engineType: activity.engineType,
            },
            expectedServerVersion: null,
            nowUtc,
          });

          // Only after clone + queue insert succeed, settle old conflicted activity as remote tombstone.
          await queueRepo.cancelJobsForActivity(
            params.activeUserId,
            activity.id,
            { opTypes: ['create', 'update', 'delete'], unattemptedOnly: false },
            nowUtc,
          );
          await activityRepo.markRemoteDeleted(params.activeUserId, activity.id, {
            deletedAtUtc: serverSnap?.deletedAtUtc ?? nowUtc,
            serverVersion: serverSnap?.version ?? activity.serverVersion,
            baseSnapshot: serverSnap ?? null,
            syncedAtUtc: nowUtc,
          });
          break;
        }
      }

      const resolved = await conflictRepo.markResolved(
        params.activeUserId,
        conflict.id,
        params.action,
        { resolvedAtUtc: nowUtc },
      );

      return {
        conflict: resolved,
        activityId: activity.id,
        ...(clonedActivityId ? { clonedActivityId } : {}),
        ...(queuedOpUuid ? { queuedOpUuid } : {}),
      };
    });
  }

  async dismissConflict(activeUserId: string, conflictId: string): Promise<ActivityConflictRecord> {
    const conflictRepo = new ConflictRepository(this.db);
    return conflictRepo.markDismissed(activeUserId, conflictId, {
      dismissedAtUtc: new Date(this.nowMs()).toISOString(),
    });
  }

  private async cloneChildDetails(
    tx: SqliteExecutor,
    sourceActivityId: string,
    targetActivityId: string,
    targetSessionUuid: string,
    nowUtc: string,
  ): Promise<void> {
    // GPS points
    const gpsRows = await tx.getAllAsync<{
      segment_index: number;
      seq_no: number;
      lat: number;
      lng: number;
      alt_m: number | null;
      h_acc_m: number | null;
      v_acc_m: number | null;
      speed_ms: number | null;
      heading_deg: number | null;
      recorded_at_utc: string;
      is_mocked: number;
      gap_after: number;
      accepted: number;
      rejection_reason: string | null;
    }>(`SELECT * FROM local_gps_points WHERE activity_id = ? ORDER BY segment_index ASC, seq_no ASC`, [
      sourceActivityId,
    ]);
    for (const p of gpsRows) {
      await tx.runAsync(
        `INSERT INTO local_gps_points (
           point_id, session_uuid, activity_id, segment_index, seq_no, lat, lng,
           alt_m, h_acc_m, v_acc_m, speed_ms, heading_deg, recorded_at_utc,
           is_mocked, gap_after, accepted, rejection_reason
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          generateSecureUuid(),
          targetSessionUuid,
          targetActivityId,
          p.segment_index,
          p.seq_no,
          p.lat,
          p.lng,
          p.alt_m,
          p.h_acc_m,
          p.v_acc_m,
          p.speed_ms,
          p.heading_deg,
          p.recorded_at_utc,
          p.is_mocked,
          p.gap_after,
          p.accepted,
          p.rejection_reason,
        ],
      );
    }

    // Gym exercises & sets
    const gymExercises = await tx.getAllAsync<{
      id: string;
      exercise_catalog_id: string;
      exercise_name: string;
      category: string;
      exercise_order: number;
      rest_seconds: number | null;
      notes: string | null;
    }>(`SELECT * FROM local_gym_exercises WHERE activity_id = ? ORDER BY exercise_order ASC`, [
      sourceActivityId,
    ]);
    for (const ex of gymExercises) {
      const newExId = generateSecureUuid();
      await tx.runAsync(
        `INSERT INTO local_gym_exercises (
           id, session_uuid, activity_id, exercise_catalog_id, exercise_name,
           category, exercise_order, rest_seconds, notes, created_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newExId,
          targetSessionUuid,
          targetActivityId,
          ex.exercise_catalog_id,
          ex.exercise_name,
          ex.category,
          ex.exercise_order,
          ex.rest_seconds,
          ex.notes,
          nowUtc,
        ],
      );
      const sets = await tx.getAllAsync<{
        set_order: number;
        reps: number;
        weight_kg: number;
        weight_unit: string;
        is_bodyweight: number;
        completed: number;
        notes: string | null;
        recorded_at_utc: string;
      }>(`SELECT * FROM local_gym_sets WHERE exercise_row_id = ? ORDER BY set_order ASC`, [ex.id]);
      for (const s of sets) {
        await tx.runAsync(
          `INSERT INTO local_gym_sets (
             id, exercise_row_id, session_uuid, activity_id, set_order,
             reps, weight_kg, weight_unit, is_bodyweight, completed, notes, recorded_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            generateSecureUuid(),
            newExId,
            targetSessionUuid,
            targetActivityId,
            s.set_order,
            s.reps,
            s.weight_kg,
            s.weight_unit,
            s.is_bodyweight,
            s.completed,
            s.notes,
            s.recorded_at_utc,
          ],
        );
      }
    }

    // Swimming session & laps
    const swimSession = await tx.getFirstAsync<{
      pool_length_value: number;
      pool_length_unit: string;
      pool_length_meters: number;
      entry_mode: string;
    }>(`SELECT * FROM local_swim_sessions WHERE activity_id = ?`, [sourceActivityId]);
    if (swimSession) {
      await tx.runAsync(
        `INSERT INTO local_swim_sessions (
           session_uuid, activity_id, pool_length_value, pool_length_unit,
           pool_length_meters, entry_mode, updated_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          targetSessionUuid,
          targetActivityId,
          swimSession.pool_length_value,
          swimSession.pool_length_unit,
          swimSession.pool_length_meters,
          swimSession.entry_mode,
          nowUtc,
        ],
      );
      const laps = await tx.getAllAsync<{
        lap_number: number;
        lap_duration_seconds: number;
        recorded_at_utc: string;
      }>(`SELECT * FROM local_swim_laps WHERE activity_id = ? ORDER BY lap_number ASC`, [
        sourceActivityId,
      ]);
      for (const l of laps) {
        await tx.runAsync(
          `INSERT INTO local_swim_laps (
             id, session_uuid, activity_id, lap_number, lap_duration_seconds, recorded_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            generateSecureUuid(),
            targetSessionUuid,
            targetActivityId,
            l.lap_number,
            l.lap_duration_seconds,
            l.recorded_at_utc,
          ],
        );
      }
    }
  }

  private async insertQueueJob(
    tx: SqliteExecutor,
    params: {
      opUuid: string;
      userId: string;
      entityId: string;
      clientActivityId: string;
      opType: 'create' | 'update' | 'delete';
      payload: Record<string, unknown>;
      expectedServerVersion: number | null;
      nowUtc: string;
    },
  ): Promise<void> {
    await tx.runAsync(
      `INSERT INTO sync_queue (
         op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
         payload_json, state, expected_server_version, attempt_count, created_at_utc, updated_at_utc
       ) VALUES (?, ?, 'activity', ?, ?, ?, ?, 'pending', ?, 0, ?, ?)`,
      [
        params.opUuid,
        params.userId,
        params.entityId,
        params.clientActivityId,
        params.opType,
        JSON.stringify(params.payload),
        params.expectedServerVersion,
        params.nowUtc,
        params.nowUtc,
      ],
    );
  }
}
