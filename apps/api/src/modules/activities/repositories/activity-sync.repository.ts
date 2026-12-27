import { Injectable } from '@nestjs/common';
import type {
  ActivityType,
  ActivityVisibility,
  SyncGpsPointDto,
  SyncGymExerciseDto,
  SyncSwimLapDto,
  TrackingEngineType,
} from '@lft-strava/shared';
import { DatabaseService } from '../../../database/database.service';
import type { QueryExecutor } from '../../../database/database.types';
import { BaseRepository } from '../../../database/repositories/base.repository';

export interface SyncedActivityRow {
  id: string;
  user_id: string;
  client_activity_id: string;
  sport_type: ActivityType;
  engine_type: TrackingEngineType;
  title: string;
  notes: string | null;
  started_at_utc: Date;
  ended_at_utc: Date;
  local_timezone: string;
  elapsed_seconds: number;
  moving_seconds: number;
  distance_meters: number;
  elevation_gain_meters: number | null;
  avg_speed_mps: number | null;
  visibility: ActivityVisibility;
  processing_status: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  payload_hash: string | null;
  gps_synced_point_count: number;
  version: number;
  deleted_at_utc: Date | null;
  updated_at: Date;
}

@Injectable()
export class ActivitySyncRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async findByClientActivityId(
    userId: string,
    clientActivityId: string,
    executor?: QueryExecutor,
  ): Promise<SyncedActivityRow | null> {
    const res = await this.execute<SyncedActivityRow>(
      `SELECT *
       FROM activities
       WHERE user_id = $1 AND client_activity_id = $2`,
      [userId, clientActivityId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findByIdForUser(
    userId: string,
    activityId: string,
    executor?: QueryExecutor,
  ): Promise<SyncedActivityRow | null> {
    const res = await this.execute<SyncedActivityRow>(
      `SELECT *
       FROM activities
       WHERE id = $1 AND user_id = $2 AND deleted_at_utc IS NULL`,
      [activityId, userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async insertActivityEnvelope(
    input: {
      userId: string;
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
      avgSpeedMps: number | null;
      visibility: ActivityVisibility;
      processingStatus: 'uploading' | 'processing' | 'ready';
      payloadHash: string;
    },
    executor?: QueryExecutor,
  ): Promise<SyncedActivityRow> {
    const res = await this.execute<SyncedActivityRow>(
      `INSERT INTO activities (
         user_id, client_activity_id, sport_type, engine_type, title, notes,
         started_at_utc, ended_at_utc, local_timezone,
         elapsed_seconds, moving_seconds, distance_meters, elevation_gain_meters,
         avg_speed_mps, visibility, processing_status, payload_hash
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING *`,
      [
        input.userId,
        input.clientActivityId,
        input.sportType,
        input.engineType,
        input.title,
        input.notes,
        input.startedAtUtc,
        input.endedAtUtc,
        input.localTimezone,
        input.elapsedSeconds,
        input.movingSeconds,
        input.distanceMeters,
        input.elevationGainMeters,
        input.avgSpeedMps,
        input.visibility,
        input.processingStatus,
        input.payloadHash,
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async insertGpsPointsBatch(
    activityId: string,
    points: readonly SyncGpsPointDto[],
    executor?: QueryExecutor,
  ): Promise<{ insertedCount: number }> {
    if (points.length === 0) {
      return { insertedCount: 0 };
    }

    let insertedCount = 0;
    for (const p of points) {
      const res = await this.execute(
        `INSERT INTO activity_gps_points (
           activity_id, point_id, segment_index, seq_no, geom,
           altitude_m, h_acc_m, v_acc_m, speed_ms, heading_deg,
           recorded_at_utc, is_mocked, gap_after
         )
         VALUES (
           $1, $2, $3, $4,
           ST_SetSRID(ST_MakePoint($5, $6, COALESCE($7, 0)), 4326),
           $7, $8, $9, $10, $11, $12, $13, $14
         )
         ON CONFLICT DO NOTHING`,
        [
          activityId,
          p.pointId,
          p.segmentIndex,
          p.sequenceNo,
          p.longitude,
          p.latitude,
          p.altitudeMeters ?? null,
          p.horizontalAccuracyMeters ?? null,
          p.verticalAccuracyMeters ?? null,
          p.speedMps ?? null,
          p.headingDeg ?? null,
          p.recordedAtUtc,
          Boolean(p.isMocked),
          Boolean(p.gapAfter),
        ],
        executor,
      );
      insertedCount += res.rowCount ?? 0;
    }

    return { insertedCount };
  }

  async recomputeRouteFromGpsPoints(
    activityId: string,
    options: {
      isFinalBatch?: boolean;
      avgHorizontalAccuracyMeters?: number | null;
      gpsGapCount?: number;
    },
    executor?: QueryExecutor,
  ): Promise<{
    totalSyncedPoints: number;
    rawLengthMeters: number | null;
    processingStatus: 'uploading' | 'processing' | 'ready';
  }> {
    const countRes = await this.execute<{ cnt: string; gap_cnt: string; avg_acc: number | null }>(
      `SELECT
         COUNT(*)::TEXT AS cnt,
         COUNT(*) FILTER (WHERE gap_after = TRUE)::TEXT AS gap_cnt,
         AVG(h_acc_m) AS avg_acc
       FROM activity_gps_points
       WHERE activity_id = $1`,
      [activityId],
      executor,
    );
    const totalSyncedPoints = Number(countRes.rows[0]?.cnt ?? 0);
    const dbGapCount = Number(countRes.rows[0]?.gap_cnt ?? 0);
    const avgAcc =
      options.avgHorizontalAccuracyMeters !== undefined
        ? options.avgHorizontalAccuracyMeters
        : countRes.rows[0]?.avg_acc !== null && countRes.rows[0]?.avg_acc !== undefined
          ? Number(countRes.rows[0].avg_acc)
          : null;
    const gapCount = Math.max(dbGapCount, options.gpsGapCount ?? 0);

    let rawLengthMeters: number | null = null;
    if (totalSyncedPoints >= 2) {
      const routeRes = await this.execute<{ raw_length_meters: number }>(
        `WITH ordered_line AS (
           SELECT ST_MakeLine(geom ORDER BY segment_index ASC, seq_no ASC) AS line_geom
           FROM activity_gps_points
           WHERE activity_id = $1
         )
         INSERT INTO activity_routes (
           activity_id, raw_geom, bounding_box, avg_horizontal_accuracy_m, gps_gap_count
         )
         SELECT
           $1,
           line_geom,
           ST_Envelope(ST_Expand(ST_Force2D(line_geom), 0.0000001)),
           $2,
           $3
         FROM ordered_line
         WHERE line_geom IS NOT NULL AND ST_NPoints(line_geom) >= 2
         ON CONFLICT (activity_id) DO UPDATE SET
           raw_geom = EXCLUDED.raw_geom,
           bounding_box = EXCLUDED.bounding_box,
           avg_horizontal_accuracy_m = COALESCE(EXCLUDED.avg_horizontal_accuracy_m, activity_routes.avg_horizontal_accuracy_m),
           gps_gap_count = EXCLUDED.gps_gap_count
         RETURNING ST_Length(raw_geom::geography) AS raw_length_meters`,
        [activityId, avgAcc, gapCount],
        executor,
      );
      if (routeRes.rows[0]) {
        rawLengthMeters = Math.round(Number(routeRes.rows[0].raw_length_meters) * 100) / 100;
      }
    }

    const processingStatus: 'uploading' | 'processing' | 'ready' = options.isFinalBatch
      ? 'ready'
      : 'uploading';

    await this.execute(
      `UPDATE activities
       SET gps_synced_point_count = $2,
           processing_status = $3
       WHERE id = $1`,
      [activityId, totalSyncedPoints, processingStatus],
      executor,
    );

    return { totalSyncedPoints, rawLengthMeters, processingStatus };
  }

  async replaceGymWorkout(
    userId: string,
    activityId: string,
    exercises: readonly SyncGymExerciseDto[],
    executor?: QueryExecutor,
  ): Promise<{ persistedExerciseCount: number; updatedAtUtc: Date }> {
    await this.execute(
      `DELETE FROM gym_session_exercises WHERE activity_id = $1`,
      [activityId],
      executor,
    );

    for (const ex of exercises) {
      const catalogId = await this.upsertUserExerciseCatalog(
        userId,
        ex.exerciseName,
        ex.category,
        executor,
      );

      const exRes = await this.execute<{ id: string }>(
        `INSERT INTO gym_session_exercises (
           activity_id, exercise_id, exercise_order, rest_seconds, notes,
           catalog_slug, exercise_name, muscle_group
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          activityId,
          catalogId,
          ex.exerciseOrder,
          ex.restSeconds ?? null,
          ex.notes ?? null,
          ex.exerciseCatalogId,
          ex.exerciseName,
          ex.category,
        ],
        executor,
      );
      const sessionExerciseId = exRes.rows[0]!.id;

      for (const s of ex.sets) {
        await this.execute(
          `INSERT INTO gym_sets (
             session_exercise_id, set_order, reps, weight_kg,
             is_bodyweight, completed, display_unit_hint, notes, recorded_at_utc
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            sessionExerciseId,
            s.setOrder,
            s.reps,
            s.isBodyweight ? 0 : s.weightKg,
            s.isBodyweight,
            s.completed,
            s.weightUnit,
            s.notes ?? null,
            s.recordedAtUtc,
          ],
          executor,
        );
      }
    }

    const updated = await this.execute<{ updated_at: Date }>(
      `UPDATE activities SET processing_status = 'ready' WHERE id = $1 RETURNING updated_at`,
      [activityId],
      executor,
    );
    return {
      persistedExerciseCount: exercises.length,
      updatedAtUtc: updated.rows[0]!.updated_at,
    };
  }

  private async upsertUserExerciseCatalog(
    userId: string,
    exerciseName: string,
    muscleGroup: string,
    executor?: QueryExecutor,
  ): Promise<string> {
    const trimmedName = exerciseName.trim().slice(0, 120);
    const existing = await this.execute<{ id: string }>(
      `SELECT id FROM exercises_catalog
       WHERE COALESCE(owner_user_id, '00000000-0000-0000-0000-000000000000'::UUID) = $1::UUID
         AND lower(name) = lower($2)
       LIMIT 1`,
      [userId, trimmedName],
      executor,
    );
    if (existing.rows[0]) {
      return existing.rows[0].id;
    }
    const inserted = await this.execute<{ id: string }>(
      `INSERT INTO exercises_catalog (owner_user_id, name, muscle_group, equipment_type)
       VALUES ($1, $2, $3, 'other')
       ON CONFLICT (COALESCE(owner_user_id, '00000000-0000-0000-0000-000000000000'::UUID), lower(name))
       DO UPDATE SET muscle_group = EXCLUDED.muscle_group
       RETURNING id`,
      [userId, trimmedName, muscleGroup.trim().slice(0, 64) || 'Full body'],
      executor,
    );
    return inserted.rows[0]!.id;
  }

  async replaceSwimSessionAndLaps(
    activityId: string,
    input: {
      poolLengthValue: number;
      poolLengthUnit: 'm' | 'yd';
      poolLengthMeters: number;
      entryMode: 'live_timer' | 'manual';
      totalDistanceMeters: number;
      avgPaceSecPer100m: number | null;
      laps: readonly SyncSwimLapDto[];
    },
    executor?: QueryExecutor,
  ): Promise<{ persistedLapCount: number; updatedAtUtc: Date }> {
    await this.execute(
      `INSERT INTO swim_sessions (
         activity_id, pool_length_value, pool_length_unit, pool_length_meters,
         lap_count, entry_mode, avg_pace_sec_per_100m
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (activity_id) DO UPDATE SET
         pool_length_value = EXCLUDED.pool_length_value,
         pool_length_unit = EXCLUDED.pool_length_unit,
         pool_length_meters = EXCLUDED.pool_length_meters,
         lap_count = EXCLUDED.lap_count,
         entry_mode = EXCLUDED.entry_mode,
         avg_pace_sec_per_100m = EXCLUDED.avg_pace_sec_per_100m`,
      [
        activityId,
        input.poolLengthValue,
        input.poolLengthUnit,
        input.poolLengthMeters,
        input.laps.length,
        input.entryMode,
        input.avgPaceSecPer100m,
      ],
      executor,
    );

    await this.execute(`DELETE FROM swim_laps WHERE activity_id = $1`, [activityId], executor);

    for (const lap of input.laps) {
      await this.execute(
        `INSERT INTO swim_laps (activity_id, lap_number, lap_duration_seconds, recorded_at_utc)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (activity_id, lap_number) DO UPDATE SET
           lap_duration_seconds = EXCLUDED.lap_duration_seconds,
           recorded_at_utc = EXCLUDED.recorded_at_utc`,
        [activityId, lap.lapNumber, lap.lapDurationSeconds, lap.recordedAtUtc],
        executor,
      );
    }

    const updated = await this.execute<{ updated_at: Date }>(
      `UPDATE activities
       SET distance_meters = $2,
           processing_status = 'ready'
       WHERE id = $1
       RETURNING updated_at`,
      [activityId, input.totalDistanceMeters],
      executor,
    );

    return {
      persistedLapCount: input.laps.length,
      updatedAtUtc: updated.rows[0]!.updated_at,
    };
  }

  async getSyncCounts(
    activityId: string,
    executor?: QueryExecutor,
  ): Promise<{ gpsPointCount: number; gymExerciseCount: number; swimLapCount: number }> {
    const res = await this.execute<{
      gps_cnt: string;
      gym_cnt: string;
      swim_cnt: string;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM activity_gps_points WHERE activity_id = $1)::TEXT AS gps_cnt,
         (SELECT COUNT(*) FROM gym_session_exercises WHERE activity_id = $1)::TEXT AS gym_cnt,
         (SELECT COUNT(*) FROM swim_laps WHERE activity_id = $1)::TEXT AS swim_cnt`,
      [activityId],
      executor,
    );
    return {
      gpsPointCount: Number(res.rows[0]?.gps_cnt ?? 0),
      gymExerciseCount: Number(res.rows[0]?.gym_cnt ?? 0),
      swimLapCount: Number(res.rows[0]?.swim_cnt ?? 0),
    };
  }
}
