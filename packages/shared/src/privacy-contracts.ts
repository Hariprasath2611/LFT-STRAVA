import {
  DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  type ActivityVisibility,
  type RouteMaskingRadiusMeters,
} from './domain';

/**
 * Approved privacy settings contract matching PostgreSQL `privacy_settings`.
 * Route masking defaults and allowed radii come from CONF-13 (200 m / 500 m / 1 km, default 500 m).
 */
export interface PrivacySettingsValues {
  defaultVisibility: ActivityVisibility;
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
  showOnLeaderboards: boolean;
  publicProfile: boolean;
}

export interface PrivacySettingsResponse extends PrivacySettingsValues {
  updatedAtUtc: string;
}

export interface UpdatePrivacySettingsRequest {
  defaultVisibility?: ActivityVisibility;
  hideRouteStartEnd?: boolean;
  maskRadiusM?: RouteMaskingRadiusMeters;
  showOnLeaderboards?: boolean;
  publicProfile?: boolean;
}

export const DEFAULT_PRIVACY_SETTINGS: Readonly<PrivacySettingsValues> = {
  defaultVisibility: 'followers_only',
  hideRouteStartEnd: true,
  maskRadiusM: DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  showOnLeaderboards: true,
  publicProfile: false,
};

/**
 * GeoJSON LineString strictly in WGS84 (SRID 4326) as [lng, lat] or [lng, lat, alt].
 */
export interface RouteGeoJsonLineString {
  type: 'LineString';
  coordinates: ([number, number] | [number, number, number])[];
}

/**
 * Bounding box derived strictly from the returned (authorized) route geometry:
 * [minLng, minLat, maxLng, maxLat]. Never derived from `raw_geom` for masked viewers.
 */
export type RouteBoundingBox = [number, number, number, number];

export interface ActivityRouteResponse {
  activityId: string;
  visibility: ActivityVisibility;
  isOwner: boolean;
  isMasked: boolean;
  maskRadiusAppliedM: RouteMaskingRadiusMeters | null;
  routeSuppressed: boolean;
  srid: 4326;
  geometry: RouteGeoJsonLineString | null;
  boundingBox: RouteBoundingBox | null;
  updatedAtUtc: string | null;
}
