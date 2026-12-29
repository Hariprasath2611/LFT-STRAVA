import type { ActivityDetailsResponse } from '@lft-strava/shared';
import { validatePoolLength } from '../../features/indoor/swimmingDomain';
import { generateSecureUuid } from '../random';
import { LocalActivityRepository } from '../storage/localActivityRepository';
import type { SqliteExecutor } from '../storage/sqlite';
import type { ActivitySyncApi } from './activitySyncApi';

const METERS_PER_YARD = 0.9144;

export interface HydrationResult {
  hydrated: boolean;
  source: 'already_present' | 'fetched' | 'skipped_local_only' | 'skipped_missing';
  persistedCount: number;
}

/**
 * Lazily hydrates sport-specific detail rows (GPS points, Gym exercises/sets, Swimming pool/laps)
 * for activities imported onto a second device via delta pull.
 *
 * Safety rules:
 * - Never overwrites existing local detail rows (only hydrates when local child count is 0).
 * - Never modifies local activity metadata (`title`, `notes`, `visibility`) or `sync_queue`.
 * - Strictly checks `userId` ownership before reading or writing.
 */
export class ActivityDetailHydrationService {
  constructor(
    private readonly db: SqliteExecutor,
    private readonly api: ActivitySyncApi,
  ) {}

  async hydrateIfMissing(userId: string, activityId: string): Promise<HydrationResult> {
    const activityRepo = new LocalActivityRepository(this.db);
    const activity = await activityRepo.getActivityById(userId, activityId);
    if (!activity) {
      return { hydrated: false, source: 'skipped_missing', persistedCount: 0 };
    }
    if (!activity.serverId) {
      return { hydrated: false, source: 'skipped_local_only', persistedCount: 0 };
    }

    const existingCount = await this.countLocalDetails(activity.id, activity.sportType, activity.engineType);
    if (existingCount > 0) {
      return { hydrated: false, source: 'already_present', persistedCount: existingCount };
    }

    const details = await this.api.getActivityDetails(activity.serverId);
    if (details.activityId !== activity.serverId || details.sportType !== activity.sportType) {
      throw new Error('Server detail payload does not match the requested activity.');
    }

    const persistedCount = await this.persistDetails(activity.id, details);
    return { hydrated: persistedCount > 0, source: 'fetched', persistedCount };
  }

  private async countLocalDetails(
    activityId: string,
    sportType: string,
    engineType: string,
  ): Promise<number> {
    if (engineType === 'outdoor_gps') {
      const row = await this.db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_gps_points WHERE activity_id = ?`,
        [activityId],
      );
      return Number(row?.cnt ?? 0);
    }
    if (sportType === 'gym') {
      const row = await this.db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_gym_exercises WHERE activity_id = ?`,
        [activityId],
      );
      return Number(row?.cnt ?? 0);
    }
    const row = await this.db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM local_swim_sessions WHERE activity_id = ?`,
      [activityId],
    );
    return Number(row?.cnt ?? 0);
  }

  private async persistDetails(
    activityId: string,
    details: ActivityDetailsResponse,
  ): Promise<number> {
    const sessionUuid = generateSecureUuid();
    const nowUtc = new Date().toISOString();

    return this.db.withTransactionAsync(async (tx) => {
      if (details.engineType === 'outdoor_gps' && details.gpsPoints?.length) {
        let count = 0;
        for (const p of details.gpsPoints) {
          const res = await tx.runAsync(
            `INSERT OR IGNORE INTO local_gps_points (
               point_id, session_uuid, activity_id, segment_index, seq_no, lat, lng,
               alt_m, h_acc_m, v_acc_m, speed_ms, heading_deg, recorded_at_utc,
               is_mocked, gap_after, accepted
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [
              p.pointId,
              sessionUuid,
              activityId,
              p.segmentIndex,
              p.sequenceNo,
              p.latitude,
              p.longitude,
              p.altitudeMeters ?? null,
              p.horizontalAccuracyMeters ?? null,
              p.verticalAccuracyMeters ?? null,
              p.speedMps ?? null,
              p.headingDeg ?? null,
              p.recordedAtUtc,
              p.isMocked ? 1 : 0,
              p.gapAfter ? 1 : 0,
            ],
          );
          count += res.changes;
        }
        return count;
      }

      if (details.sportType === 'gym' && details.gymExercises?.length) {
        for (const ex of details.gymExercises) {
          const exId = generateSecureUuid();
          await tx.runAsync(
            `INSERT INTO local_gym_exercises (
               id, session_uuid, activity_id, exercise_catalog_id, exercise_name,
               category, exercise_order, rest_seconds, notes, created_at_utc
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              exId,
              sessionUuid,
              activityId,
              ex.exerciseCatalogId,
              ex.exerciseName,
              ex.category,
              ex.exerciseOrder,
              ex.restSeconds ?? null,
              ex.notes ?? null,
              nowUtc,
            ],
          );
          for (const s of ex.sets) {
            await tx.runAsync(
              `INSERT INTO local_gym_sets (
                 id, exercise_row_id, session_uuid, activity_id, set_order,
                 reps, weight_kg, weight_unit, is_bodyweight, completed, notes, recorded_at_utc
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                generateSecureUuid(),
                exId,
                sessionUuid,
                activityId,
                s.setOrder,
                s.reps,
                s.isBodyweight ? 0 : s.weightKg,
                s.weightUnit,
                s.isBodyweight ? 1 : 0,
                s.completed ? 1 : 0,
                s.notes ?? null,
                s.recordedAtUtc,
              ],
            );
          }
        }
        return details.gymExercises.length;
      }

      if (details.sportType === 'swimming' && details.swimSession) {
        const s = details.swimSession;
        let poolLengthMeters: number;
        try {
          poolLengthMeters = validatePoolLength(s.poolLengthValue, s.poolLengthUnit);
        } catch {
          poolLengthMeters =
            s.poolLengthUnit === 'yd' ? s.poolLengthValue * METERS_PER_YARD : s.poolLengthValue;
        }
        await tx.runAsync(
          `INSERT INTO local_swim_sessions (
             session_uuid, activity_id, pool_length_value, pool_length_unit,
             pool_length_meters, entry_mode, updated_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            sessionUuid,
            activityId,
            s.poolLengthValue,
            s.poolLengthUnit,
            poolLengthMeters,
            s.entryMode,
            nowUtc,
          ],
        );
        for (const lap of s.laps) {
          await tx.runAsync(
            `INSERT OR IGNORE INTO local_swim_laps (
               id, session_uuid, activity_id, lap_number, lap_duration_seconds, recorded_at_utc
             ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
              generateSecureUuid(),
              sessionUuid,
              activityId,
              lap.lapNumber,
              Math.max(0, Math.round(lap.lapDurationSeconds)),
              lap.recordedAtUtc,
            ],
          );
        }
        return Math.max(1, s.laps.length);
      }

      return 0;
    });
  }
}
