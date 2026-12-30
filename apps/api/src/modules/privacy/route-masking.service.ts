import { Injectable } from '@nestjs/common';
import {
  ROUTE_MASKING_RADII_METERS,
  type RouteMaskingRadiusMeters,
} from '@lft-strava/shared';
import { DatabaseService } from '../../database/database.service';
import type { QueryExecutor } from '../../database/database.types';
import { AppLoggerService } from '../../logger/app-logger.service';

export interface RouteMaskingPolicyInput {
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
}

export interface ActivityMaskingResult {
  activityId: string;
  status: 'masked' | 'suppressed' | 'unmasked' | 'no_route';
  maskRadiusAppliedM: RouteMaskingRadiusMeters | null;
}

export interface UserMaskingBatchResult {
  updatedCount: number;
  suppressedCount: number;
}

function assertValidMaskRadius(radius: number): asserts radius is RouteMaskingRadiusMeters {
  if (!(ROUTE_MASKING_RADII_METERS as readonly number[]).includes(radius)) {
    throw new Error(`Unsupported route masking radius: ${String(radius)}.`);
  }
}

/**
 * Centralized server-side PostGIS route masking engine (CONF-13, FR-PRIV-02).
 *
 * Rules:
 * - Preserves `activity_routes.raw_geom` and `activity_routes.bounding_box` untouched.
 * - Uses geodesic length (`ST_Length(raw_geom::geography)`) and trims `maskRadiusM`
 *   from BOTH the start and end using `ST_LineSubstring` in SRID 4326.
 * - Short or invalid/empty routes (`total_length <= 2 * maskRadiusM`) suppress the
 *   entire route (`masked_geom = NULL`) so zero coordinates leak.
 * - Persists the cached masked geometry in `activity_routes.masked_geom` (GiST-indexed)
 *   to avoid recomputing spatial trims on every read.
 * - Never logs GPS coordinates.
 */
@Injectable()
export class RouteMaskingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly logger: AppLoggerService,
  ) {}

  async recomputeMaskedRouteForActivity(
    activityId: string,
    policy: RouteMaskingPolicyInput,
    executor?: QueryExecutor,
  ): Promise<ActivityMaskingResult> {
    assertValidMaskRadius(policy.maskRadiusM);
    const runner = executor ?? this.database.getPool();

    if (!policy.hideRouteStartEnd) {
      const res = await runner.query(
        `UPDATE activity_routes
         SET masked_geom = NULL,
             masked_encoded_polyline = NULL,
             mask_radius_applied_m = NULL
         WHERE activity_id = $1`,
        [activityId],
      );
      return {
        activityId,
        status: (res.rowCount ?? 0) > 0 ? 'unmasked' : 'no_route',
        maskRadiusAppliedM: null,
      };
    }

    const res = await runner.query<{ has_masked: boolean }>(
      `WITH computed AS (
         SELECT
           ar.activity_id,
           CASE
             WHEN ar.raw_geom IS NULL
               OR ST_IsEmpty(ar.raw_geom)
               OR NOT ST_IsValid(ar.raw_geom)
               OR ST_NPoints(ar.raw_geom) < 2
               OR ST_SRID(ar.raw_geom) <> 4326
               THEN NULL::geometry(LineStringZ, 4326)
             WHEN ST_Length(ar.raw_geom::geography) <= ($2::DOUBLE PRECISION * 2.0)
               THEN NULL::geometry(LineStringZ, 4326)
             ELSE (
               WITH sub AS (
                 SELECT ST_SetSRID(
                   ST_LineSubstring(
                     ar.raw_geom,
                     ($2::DOUBLE PRECISION / ST_Length(ar.raw_geom::geography)),
                     (1.0 - ($2::DOUBLE PRECISION / ST_Length(ar.raw_geom::geography)))
                   ),
                   4326
                 ) AS geom
               )
               SELECT CASE
                 WHEN sub.geom IS NOT NULL
                   AND NOT ST_IsEmpty(sub.geom)
                   AND ST_GeometryType(sub.geom) = 'ST_LineString'
                   AND ST_NPoints(sub.geom) >= 2
                   AND ST_SRID(sub.geom) = 4326
                   THEN sub.geom::geometry(LineStringZ, 4326)
                 ELSE NULL::geometry(LineStringZ, 4326)
               END
               FROM sub
             )
           END AS next_masked_geom
         FROM activity_routes ar
         WHERE ar.activity_id = $1
       )
       UPDATE activity_routes ar
       SET masked_geom = c.next_masked_geom,
           masked_encoded_polyline = NULL,
           mask_radius_applied_m = $2::INTEGER
       FROM computed c
       WHERE ar.activity_id = c.activity_id
       RETURNING (ar.masked_geom IS NOT NULL) AS has_masked`,
      [activityId, policy.maskRadiusM],
    );

    const row = res.rows[0];
    if (!row) {
      return { activityId, status: 'no_route', maskRadiusAppliedM: null };
    }

    return {
      activityId,
      status: row.has_masked ? 'masked' : 'suppressed',
      maskRadiusAppliedM: policy.maskRadiusM,
    };
  }

  /**
   * Retroactively recomputes `masked_geom` across all active routes owned by `userId`
   * whenever the owner updates `hideRouteStartEnd` or `maskRadiusM` (FR-PRIV-02 edge case).
   */
  async recomputeMaskedRoutesForUser(
    userId: string,
    policy: RouteMaskingPolicyInput,
    executor?: QueryExecutor,
  ): Promise<UserMaskingBatchResult> {
    assertValidMaskRadius(policy.maskRadiusM);
    const runner = executor ?? this.database.getPool();

    if (!policy.hideRouteStartEnd) {
      const res = await runner.query(
        `UPDATE activity_routes ar
         SET masked_geom = NULL,
             masked_encoded_polyline = NULL,
             mask_radius_applied_m = NULL
         FROM activities a
         WHERE ar.activity_id = a.id
           AND a.user_id = $1
           AND a.deleted_at_utc IS NULL`,
        [userId],
      );
      const updatedCount = res.rowCount ?? 0;
      this.logger.info(
        'Cleared cached route masks for user',
        { userId, updatedCount },
        'RouteMaskingService',
      );
      return { updatedCount, suppressedCount: 0 };
    }

    const res = await runner.query<{ has_masked: boolean }>(
      `WITH computed AS (
         SELECT
           ar.activity_id,
           CASE
             WHEN ar.raw_geom IS NULL
               OR ST_IsEmpty(ar.raw_geom)
               OR NOT ST_IsValid(ar.raw_geom)
               OR ST_NPoints(ar.raw_geom) < 2
               OR ST_SRID(ar.raw_geom) <> 4326
               THEN NULL::geometry(LineStringZ, 4326)
             WHEN ST_Length(ar.raw_geom::geography) <= ($2::DOUBLE PRECISION * 2.0)
               THEN NULL::geometry(LineStringZ, 4326)
             ELSE (
               WITH sub AS (
                 SELECT ST_SetSRID(
                   ST_LineSubstring(
                     ar.raw_geom,
                     ($2::DOUBLE PRECISION / ST_Length(ar.raw_geom::geography)),
                     (1.0 - ($2::DOUBLE PRECISION / ST_Length(ar.raw_geom::geography)))
                   ),
                   4326
                 ) AS geom
               )
               SELECT CASE
                 WHEN sub.geom IS NOT NULL
                   AND NOT ST_IsEmpty(sub.geom)
                   AND ST_GeometryType(sub.geom) = 'ST_LineString'
                   AND ST_NPoints(sub.geom) >= 2
                   AND ST_SRID(sub.geom) = 4326
                   THEN sub.geom::geometry(LineStringZ, 4326)
                 ELSE NULL::geometry(LineStringZ, 4326)
               END
               FROM sub
             )
           END AS next_masked_geom
         FROM activity_routes ar
         INNER JOIN activities a ON a.id = ar.activity_id
         WHERE a.user_id = $1
           AND a.deleted_at_utc IS NULL
       )
       UPDATE activity_routes ar
       SET masked_geom = c.next_masked_geom,
           masked_encoded_polyline = NULL,
           mask_radius_applied_m = $2::INTEGER
       FROM computed c
       WHERE ar.activity_id = c.activity_id
       RETURNING (ar.masked_geom IS NOT NULL) AS has_masked`,
      [userId, policy.maskRadiusM],
    );

    const updatedCount = res.rowCount ?? 0;
    const suppressedCount = res.rows.filter((r) => !r.has_masked).length;
    this.logger.info(
      'Recomputed masked routes for user',
      { userId, maskRadiusM: policy.maskRadiusM, updatedCount, suppressedCount },
      'RouteMaskingService',
    );
    return { updatedCount, suppressedCount };
  }
}
