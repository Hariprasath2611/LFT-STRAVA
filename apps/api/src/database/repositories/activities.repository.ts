import { Injectable } from '@nestjs/common';
import type { ActivityType, ActivityVisibility, TrackingEngineType } from '@lft-strava/shared';
import { DatabaseService } from '../database.service';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

export interface ActivityRecord {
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
  visibility: ActivityVisibility;
  processing_status: 'uploading' | 'processing' | 'ready' | 'soft_flagged';
  version: number;
  deleted_at_utc: Date | null;
  updated_at: Date;
}

export interface ActivityCursorPosition {
  mode: 'started' | 'updated';
  ts: string;
  id: string;
}

export interface ListActivitiesRepoParams {
  limit: number;
  sportType?: ActivityType;
  search?: string;
  fromDateUtc?: string;
  toDateUtc?: string;
  sortOrder?: 'asc' | 'desc';
  updatedSinceUtc?: string;
  includeDeleted?: boolean;
  cursor?: ActivityCursorPosition;
}

function escapeLikePattern(raw: string): string {
  return raw.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

export interface CreateActivityInput {
  userId: string;
  clientActivityId: string;
  sportType: ActivityType;
  engineType: TrackingEngineType;
  title: string;
  startedAtUtc: string;
  endedAtUtc: string;
  localTimezone?: string;
  elapsedSeconds?: number;
  movingSeconds?: number;
  distanceMeters?: number;
  elevationGainMeters?: number | null;
  visibility?: ActivityVisibility;
}

export interface SaveSwimSessionInput {
  activityId: string;
  poolLengthValue: number;
  poolLengthUnit: 'm' | 'yd';
  poolLengthMeters: number;
  lapCount: number;
  entryMode: 'live_timer' | 'manual';
  avgPaceSecPer100m?: number | null;
}

@Injectable()
export class ActivitiesRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async createActivity(
    input: CreateActivityInput,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord> {
    const res = await this.execute<ActivityRecord>(
      `INSERT INTO activities (
         user_id, client_activity_id, sport_type, engine_type, title,
         started_at_utc, ended_at_utc, local_timezone,
         elapsed_seconds, moving_seconds, distance_meters, elevation_gain_meters, visibility
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        input.userId,
        input.clientActivityId,
        input.sportType,
        input.engineType,
        input.title,
        input.startedAtUtc,
        input.endedAtUtc,
        input.localTimezone ?? 'UTC',
        input.elapsedSeconds ?? 0,
        input.movingSeconds ?? 0,
        input.distanceMeters ?? 0,
        input.elevationGainMeters ?? null,
        input.visibility ?? 'followers_only',
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async findByUser(
    userId: string,
    limit = 20,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord[]> {
    const res = await this.execute<ActivityRecord>(
      `SELECT *
       FROM activities
       WHERE user_id = $1 AND deleted_at_utc IS NULL
       ORDER BY started_at_utc DESC
       LIMIT $2`,
      [userId, limit],
      executor,
    );
    return res.rows;
  }

  async findLatestForUser(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord | null> {
    const res = await this.execute<ActivityRecord>(
      `SELECT *
       FROM activities
       WHERE user_id = $1
         AND deleted_at_utc IS NULL
         AND processing_status <> 'soft_flagged'
       ORDER BY started_at_utc DESC, id DESC
       LIMIT 1`,
      [userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findByIdForUser(
    userId: string,
    activityId: string,
    includeDeleted = false,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord | null> {
    const deletedClause = includeDeleted ? '' : 'AND deleted_at_utc IS NULL';
    const res = await this.execute<ActivityRecord>(
      `SELECT * FROM activities WHERE id = $1 AND user_id = $2 ${deletedClause}`,
      [activityId, userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findByClientActivityId(
    userId: string,
    clientActivityId: string,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord | null> {
    const res = await this.execute<ActivityRecord>(
      `SELECT * FROM activities WHERE user_id = $1 AND client_activity_id = $2`,
      [userId, clientActivityId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async listPaginated(
    userId: string,
    params: ListActivitiesRepoParams,
    executor?: QueryExecutor,
  ): Promise<ActivityRecord[]> {
    const conditions: string[] = ['user_id = $1'];
    const values: unknown[] = [userId];
    let idx = 2;

    if (!params.includeDeleted) {
      conditions.push('deleted_at_utc IS NULL');
    }

    if (params.sportType) {
      conditions.push(`sport_type = $${idx}`);
      values.push(params.sportType);
      idx += 1;
    }

    const trimmedSearch = params.search?.trim();
    if (trimmedSearch) {
      conditions.push(
        `(title ILIKE $${idx} ESCAPE '\\' OR COALESCE(notes, '') ILIKE $${idx} ESCAPE '\\')`,
      );
      values.push(`%${escapeLikePattern(trimmedSearch)}%`);
      idx += 1;
    }

    if (params.fromDateUtc) {
      conditions.push(`started_at_utc >= $${idx}::TIMESTAMPTZ`);
      values.push(params.fromDateUtc);
      idx += 1;
    }

    if (params.toDateUtc) {
      conditions.push(`started_at_utc <= $${idx}::TIMESTAMPTZ`);
      values.push(params.toDateUtc);
      idx += 1;
    }

    const isDelta = Boolean(params.updatedSinceUtc);
    const sortOrder: 'asc' | 'desc' = params.sortOrder === 'asc' ? 'asc' : 'desc';
    if (params.updatedSinceUtc) {
      conditions.push(`updated_at >= $${idx}::TIMESTAMPTZ`);
      values.push(params.updatedSinceUtc);
      idx += 1;
    }

    if (params.cursor) {
      if (isDelta) {
        // Ascending deterministic keyset cursor for delta sync (zero skipped boundary rows).
        conditions.push(
          `(updated_at > $${idx}::TIMESTAMPTZ OR (updated_at = $${idx}::TIMESTAMPTZ AND id > $${idx + 1}::UUID))`,
        );
      } else if (sortOrder === 'asc') {
        conditions.push(
          `(started_at_utc > $${idx}::TIMESTAMPTZ OR (started_at_utc = $${idx}::TIMESTAMPTZ AND id > $${idx + 1}::UUID))`,
        );
      } else {
        // Descending deterministic keyset cursor for chronological history.
        conditions.push(
          `(started_at_utc < $${idx}::TIMESTAMPTZ OR (started_at_utc = $${idx}::TIMESTAMPTZ AND id < $${idx + 1}::UUID))`,
        );
      }
      values.push(params.cursor.ts, params.cursor.id);
      idx += 2;
    }

    const orderBy = isDelta
      ? 'ORDER BY updated_at ASC, id ASC'
      : sortOrder === 'asc'
        ? 'ORDER BY started_at_utc ASC, id ASC'
        : 'ORDER BY started_at_utc DESC, id DESC';

    values.push(params.limit + 1);
    const res = await this.execute<ActivityRecord>(
      `SELECT *
       FROM activities
       WHERE ${conditions.join(' AND ')}
       ${orderBy}
       LIMIT $${idx}`,
      values,
      executor,
    );
    return res.rows;
  }

  async updateWithVersionCheck(
    userId: string,
    activityId: string,
    expectedVersion: number,
    patch: { title?: string; notes?: string | null; visibility?: ActivityVisibility },
    executor?: QueryExecutor,
  ): Promise<
    | { status: 'updated'; activity: ActivityRecord }
    | { status: 'conflict'; currentVersion: number }
    | { status: 'not_found' }
  > {
    const current = await this.findByIdForUser(userId, activityId, false, executor);
    if (!current) {
      return { status: 'not_found' };
    }
    if (current.version !== expectedVersion) {
      return { status: 'conflict', currentVersion: current.version };
    }

    const setClauses: string[] = ['version = version + 1'];
    const values: unknown[] = [activityId, userId, expectedVersion];

    if (patch.title !== undefined) {
      values.push(patch.title);
      setClauses.push(`title = $${values.length}`);
    }
    if (patch.notes !== undefined) {
      // Distinguishes undefined (leave untouched) from null (explicitly clear notes).
      values.push(patch.notes);
      setClauses.push(`notes = $${values.length}`);
    }
    if (patch.visibility !== undefined) {
      values.push(patch.visibility);
      setClauses.push(`visibility = $${values.length}`);
    }

    const res = await this.execute<ActivityRecord>(
      `UPDATE activities
       SET ${setClauses.join(', ')}
       WHERE id = $1 AND user_id = $2 AND version = $3 AND deleted_at_utc IS NULL
       RETURNING *`,
      values,
      executor,
    );
    if (!res.rows[0]) {
      const latest = await this.findByIdForUser(userId, activityId, false, executor);
      return latest
        ? { status: 'conflict', currentVersion: latest.version }
        : { status: 'not_found' };
    }
    return { status: 'updated', activity: res.rows[0] };
  }

  async softDeleteWithTombstone(
    userId: string,
    activityId: string,
    expectedVersion: number,
    executor?: QueryExecutor,
  ): Promise<'deleted' | 'conflict' | 'not_found'> {
    const current = await this.findByIdForUser(userId, activityId, false, executor);
    if (!current) {
      return 'not_found';
    }
    if (current.version !== expectedVersion) {
      return 'conflict';
    }
    const res = await this.execute(
      `UPDATE activities
       SET deleted_at_utc = NOW(),
           version = version + 1
       WHERE id = $1 AND user_id = $2 AND version = $3 AND deleted_at_utc IS NULL`,
      [activityId, userId, expectedVersion],
      executor,
    );
    return (res.rowCount ?? 0) > 0 ? 'deleted' : 'conflict';
  }

  async saveRouteGeometryWkt(
    activityId: string,
    rawLineStringZWkt: string,
    maskedLineStringZWkt: string | null,
    maskRadiusAppliedM: 200 | 500 | 1000 | null,
    executor?: QueryExecutor,
  ): Promise<{ rawLengthMeters: number }> {
    const res = await this.execute<{ raw_length_meters: number }>(
      `INSERT INTO activity_routes (
         activity_id, raw_geom, masked_geom, mask_radius_applied_m, bounding_box
       )
       VALUES (
         $1,
         ST_GeomFromEWKT($2),
         CASE WHEN $3::TEXT IS NULL THEN NULL ELSE ST_GeomFromEWKT($3) END,
         $4,
         ST_Envelope(ST_Expand(ST_Force2D(ST_GeomFromEWKT($2)), 0.0000001))
       )
       ON CONFLICT (activity_id) DO UPDATE SET
         raw_geom = EXCLUDED.raw_geom,
         masked_geom = EXCLUDED.masked_geom,
         mask_radius_applied_m = EXCLUDED.mask_radius_applied_m,
         bounding_box = EXCLUDED.bounding_box
       RETURNING ST_Length(raw_geom::geography) AS raw_length_meters`,
      [activityId, rawLineStringZWkt, maskedLineStringZWkt, maskRadiusAppliedM],
      executor,
    );
    return { rawLengthMeters: Number(res.rows[0]?.raw_length_meters ?? 0) };
  }

  async saveSwimSession(input: SaveSwimSessionInput, executor?: QueryExecutor): Promise<void> {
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
        input.activityId,
        input.poolLengthValue,
        input.poolLengthUnit,
        input.poolLengthMeters,
        input.lapCount,
        input.entryMode,
        input.avgPaceSecPer100m ?? null,
      ],
      executor,
    );
  }

  /**
   * Purges heavy child data (GPS points, routes, track chunks, splits, Gym exercises/sets,
   * Swim sessions/laps) and scrubs free-text metadata for activities soft-deleted longer
   * than `retentionDays`, while preserving the minimal durable tombstone row so other
   * devices still receive 410 / tombstone reconciliation.
   *
   * Already-scrubbed tombstones are excluded from the metadata UPDATE so `updated_at`
   * does not churn on subsequent daily runs.
   */
  async purgeDeletedActivityContentOlderThan(
    retentionDays: number,
    executor?: QueryExecutor,
  ): Promise<{
    deletedGpsPoints: number;
    deletedRoutes: number;
    deletedTrackChunks: number;
    deletedSplits: number;
    deletedGymExercises: number;
    deletedSwimLaps: number;
    deletedSwimSessions: number;
    scrubbedTombstones: number;
  }> {
    if (!Number.isInteger(retentionDays) || retentionDays < 1) {
      throw new Error('retentionDays must be a positive integer.');
    }

    const eligibleCte = `
      WITH expired AS (
        SELECT id
        FROM activities
        WHERE deleted_at_utc IS NOT NULL
          AND deleted_at_utc <= NOW() - make_interval(days => $1::INT)
      )
    `;

    const gpsPoints = await this.execute(
      `${eligibleCte} DELETE FROM activity_gps_points WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const routes = await this.execute(
      `${eligibleCte} DELETE FROM activity_routes WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const trackChunks = await this.execute(
      `${eligibleCte} DELETE FROM gps_track_chunks WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const splits = await this.execute(
      `${eligibleCte} DELETE FROM activity_splits WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const gymExercises = await this.execute(
      `${eligibleCte} DELETE FROM gym_session_exercises WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const swimLaps = await this.execute(
      `${eligibleCte} DELETE FROM swim_laps WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const swimSessions = await this.execute(
      `${eligibleCte} DELETE FROM swim_sessions WHERE activity_id IN (SELECT id FROM expired)`,
      [retentionDays],
      executor,
    );
    const scrubbed = await this.execute(
      `UPDATE activities
       SET title = 'Deleted activity',
           notes = NULL,
           gps_synced_point_count = 0,
           payload_hash = NULL
       WHERE deleted_at_utc IS NOT NULL
         AND deleted_at_utc <= NOW() - make_interval(days => $1::INT)
         AND (
           title <> 'Deleted activity'
           OR notes IS NOT NULL
           OR gps_synced_point_count <> 0
           OR payload_hash IS NOT NULL
         )`,
      [retentionDays],
      executor,
    );

    return {
      deletedGpsPoints: gpsPoints.rowCount ?? 0,
      deletedRoutes: routes.rowCount ?? 0,
      deletedTrackChunks: trackChunks.rowCount ?? 0,
      deletedSplits: splits.rowCount ?? 0,
      deletedGymExercises: gymExercises.rowCount ?? 0,
      deletedSwimLaps: swimLaps.rowCount ?? 0,
      deletedSwimSessions: swimSessions.rowCount ?? 0,
      scrubbedTombstones: scrubbed.rowCount ?? 0,
    };
  }
}
