import { Injectable } from '@nestjs/common';
import type { ActivityType, ActivityVisibility, TrackingEngineType } from '@lft-strava/shared';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

export interface ActivityRecord {
  id: string;
  user_id: string;
  client_activity_id: string;
  sport_type: ActivityType;
  engine_type: TrackingEngineType;
  title: string;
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
}
