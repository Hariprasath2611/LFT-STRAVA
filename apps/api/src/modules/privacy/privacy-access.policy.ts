import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_PRIVACY_SETTINGS,
  type ActivityRouteResponse,
  type ActivityVisibility,
  type RouteBoundingBox,
  type RouteGeoJsonLineString,
  type RouteMaskingRadiusMeters,
} from '@lft-strava/shared';
import { DatabaseService } from '../../database/database.service';
import type { QueryExecutor } from '../../database/database.types';

export interface RouteAccessContext {
  viewerId: string;
  ownerId: string;
  activityVisibility: ActivityVisibility;
  ownerHideRouteStartEnd: boolean;
  ownerMaskRadiusM: RouteMaskingRadiusMeters;
  isAcceptedFollower: boolean;
  isBlocked: boolean;
}

export type RouteAccessDecision =
  | {
      allowed: false;
      reason: 'not_found';
    }
  | {
      allowed: true;
      isOwner: boolean;
      shouldMask: boolean;
      maskRadiusM: RouteMaskingRadiusMeters | null;
    };

/**
 * Pure, centralized authorization rule for activity route reads (FR-DET-03, FR-PRIV-02).
 *
 * - Owner always accesses their own unmasked route.
 * - Blocked relationships (either direction), `only_me`, and non-follower `followers_only`
 *   requests return `allowed: false` (`404` externally — never leak existence).
 * - Authorized non-owners receive masked geometry whenever `ownerHideRouteStartEnd` is true
 *   (fail-closed default = true, radius = 500 m).
 */
export function evaluateActivityRouteAccess(ctx: RouteAccessContext): RouteAccessDecision {
  if (ctx.viewerId === ctx.ownerId) {
    return {
      allowed: true,
      isOwner: true,
      shouldMask: false,
      maskRadiusM: null,
    };
  }

  if (ctx.isBlocked) {
    return { allowed: false, reason: 'not_found' };
  }

  if (ctx.activityVisibility === 'only_me') {
    return { allowed: false, reason: 'not_found' };
  }

  if (ctx.activityVisibility === 'followers_only' && !ctx.isAcceptedFollower) {
    return { allowed: false, reason: 'not_found' };
  }

  if (ctx.ownerHideRouteStartEnd) {
    return {
      allowed: true,
      isOwner: false,
      shouldMask: true,
      maskRadiusM: ctx.ownerMaskRadiusM,
    };
  }

  return {
    allowed: true,
    isOwner: false,
    shouldMask: false,
    maskRadiusM: null,
  };
}

interface RouteAccessRow {
  activity_id: string;
  owner_id: string;
  visibility: ActivityVisibility;
  hide_route_start_end: boolean | null;
  mask_radius_m: RouteMaskingRadiusMeters | null;
  is_accepted_follower: boolean;
  is_blocked: boolean;
}

interface RouteGeometryQueryRow {
  has_route_row: boolean;
  has_raw_route: boolean;
  geojson: string | null;
  min_lng: number | null;
  min_lat: number | null;
  max_lng: number | null;
  max_lat: number | null;
  updated_at: Date | null;
}

function parseGeoJsonLineString(raw: string | null): RouteGeoJsonLineString | null {
  if (!raw) {
    return null;
  }
  const parsed = JSON.parse(raw) as unknown;
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as { type?: unknown }).type !== 'LineString' ||
    !Array.isArray((parsed as { coordinates?: unknown }).coordinates)
  ) {
    return null;
  }
  const coords = (parsed as { coordinates: unknown[] }).coordinates;
  if (coords.length < 2) {
    return null;
  }
  return parsed as RouteGeoJsonLineString;
}

function parseBoundingBox(row: RouteGeometryQueryRow): RouteBoundingBox | null {
  if (
    row.min_lng === null ||
    row.min_lat === null ||
    row.max_lng === null ||
    row.max_lat === null
  ) {
    return null;
  }
  const values: RouteBoundingBox = [
    Number(row.min_lng),
    Number(row.min_lat),
    Number(row.max_lng),
    Number(row.max_lat),
  ];
  return values.every((n) => Number.isFinite(n)) ? values : null;
}

@Injectable()
export class PrivacyAccessPolicy {
  constructor(private readonly database: DatabaseService) {}

  async getAuthorizedActivityRoute(
    viewerId: string,
    activityId: string,
    executor?: QueryExecutor,
  ): Promise<ActivityRouteResponse> {
    const runner = executor ?? this.database.getPool();

    const accessRes = await runner.query<RouteAccessRow>(
      `SELECT
         a.id AS activity_id,
         a.user_id AS owner_id,
         a.visibility,
         ps.hide_route_start_end,
         ps.mask_radius_m,
         EXISTS (
           SELECT 1
           FROM follows f
           WHERE f.follower_id = $1
             AND f.followee_id = a.user_id
             AND f.status = 'accepted'
         ) AS is_accepted_follower,
         EXISTS (
           SELECT 1
           FROM user_blocks b
           WHERE (b.blocker_id = a.user_id AND b.blocked_id = $1)
              OR (b.blocker_id = $1 AND b.blocked_id = a.user_id)
         ) AS is_blocked
       FROM activities a
       LEFT JOIN privacy_settings ps ON ps.user_id = a.user_id
       WHERE a.id = $2
         AND a.deleted_at_utc IS NULL`,
      [viewerId, activityId],
    );

    const accessRow = accessRes.rows[0];
    if (!accessRow) {
      throw new NotFoundException('Activity not found.');
    }

    const decision = evaluateActivityRouteAccess({
      viewerId,
      ownerId: accessRow.owner_id,
      activityVisibility: accessRow.visibility,
      // Fail-closed safe fallback when privacy_settings row is absent
      ownerHideRouteStartEnd:
        accessRow.hide_route_start_end ?? DEFAULT_PRIVACY_SETTINGS.hideRouteStartEnd,
      ownerMaskRadiusM: accessRow.mask_radius_m ?? DEFAULT_PRIVACY_SETTINGS.maskRadiusM,
      isAcceptedFollower: Boolean(accessRow.is_accepted_follower),
      isBlocked: Boolean(accessRow.is_blocked),
    });

    if (!decision.allowed) {
      // Uniform 404 prevents leaking existence of private/restricted/blocked activities
      throw new NotFoundException('Activity not found.');
    }

    if (decision.shouldMask) {
      // Non-owner masked query NEVER selects `raw_geom`, `raw_encoded_polyline`,
      // `bounding_box` (derived from raw_geom), or `avg_horizontal_accuracy_m`.
      const maskedRes = await runner.query<RouteGeometryQueryRow>(
        `SELECT
           TRUE AS has_route_row,
           (ar.raw_geom IS NOT NULL) AS has_raw_route,
           CASE
             WHEN ar.masked_geom IS NOT NULL AND NOT ST_IsEmpty(ar.masked_geom)
               THEN ST_AsGeoJSON(ar.masked_geom, 6)
             ELSE NULL
           END AS geojson,
           CASE WHEN ar.masked_geom IS NOT NULL THEN ST_XMin(ar.masked_geom) ELSE NULL END AS min_lng,
           CASE WHEN ar.masked_geom IS NOT NULL THEN ST_YMin(ar.masked_geom) ELSE NULL END AS min_lat,
           CASE WHEN ar.masked_geom IS NOT NULL THEN ST_XMax(ar.masked_geom) ELSE NULL END AS max_lng,
           CASE WHEN ar.masked_geom IS NOT NULL THEN ST_YMax(ar.masked_geom) ELSE NULL END AS max_lat,
           ar.updated_at
         FROM activity_routes ar
         WHERE ar.activity_id = $1`,
        [activityId],
      );

      const routeRow = maskedRes.rows[0];
      const geometry = routeRow ? parseGeoJsonLineString(routeRow.geojson) : null;
      const boundingBox = geometry && routeRow ? parseBoundingBox(routeRow) : null;
      const routeSuppressed = Boolean(routeRow?.has_raw_route) && geometry === null;

      return {
        activityId: accessRow.activity_id,
        visibility: accessRow.visibility,
        isOwner: false,
        isMasked: true,
        maskRadiusAppliedM: decision.maskRadiusM,
        routeSuppressed,
        srid: 4326,
        geometry,
        boundingBox,
        updatedAtUtc: routeRow?.updated_at ? routeRow.updated_at.toISOString() : null,
      };
    }

    // Owner OR explicitly authorized non-owner with owner's `hide_route_start_end = false`
    const fullRes = await runner.query<RouteGeometryQueryRow>(
      `SELECT
         TRUE AS has_route_row,
         (ar.raw_geom IS NOT NULL) AS has_raw_route,
         CASE
           WHEN ar.raw_geom IS NOT NULL AND NOT ST_IsEmpty(ar.raw_geom)
             THEN ST_AsGeoJSON(ar.raw_geom, 6)
           ELSE NULL
         END AS geojson,
         CASE WHEN ar.raw_geom IS NOT NULL THEN ST_XMin(ar.raw_geom) ELSE NULL END AS min_lng,
         CASE WHEN ar.raw_geom IS NOT NULL THEN ST_YMin(ar.raw_geom) ELSE NULL END AS min_lat,
         CASE WHEN ar.raw_geom IS NOT NULL THEN ST_XMax(ar.raw_geom) ELSE NULL END AS max_lng,
         CASE WHEN ar.raw_geom IS NOT NULL THEN ST_YMax(ar.raw_geom) ELSE NULL END AS max_lat,
         ar.updated_at
       FROM activity_routes ar
       WHERE ar.activity_id = $1`,
      [activityId],
    );

    const routeRow = fullRes.rows[0];
    const geometry = routeRow ? parseGeoJsonLineString(routeRow.geojson) : null;
    const boundingBox = geometry && routeRow ? parseBoundingBox(routeRow) : null;

    return {
      activityId: accessRow.activity_id,
      visibility: accessRow.visibility,
      isOwner: decision.isOwner,
      isMasked: false,
      maskRadiusAppliedM: null,
      routeSuppressed: false,
      srid: 4326,
      geometry,
      boundingBox,
      updatedAtUtc: routeRow?.updated_at ? routeRow.updated_at.toISOString() : null,
    };
  }
}
