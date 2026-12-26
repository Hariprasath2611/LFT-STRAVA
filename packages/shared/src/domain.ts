/**
 * Approved Hybrid MVP activity types and tracking engine taxonomy.
 * Mirrors planning/FINAL_PRODUCT_BASELINE.md (CONF-01, CONF-02).
 */

export const OUTDOOR_GPS_ACTIVITIES = ['running', 'walking', 'cycling', 'hiking'] as const;
export const INDOOR_MANUAL_ACTIVITIES = ['gym', 'swimming'] as const;
export const ALL_ACTIVITIES = [...OUTDOOR_GPS_ACTIVITIES, ...INDOOR_MANUAL_ACTIVITIES] as const;

export type OutdoorGpsActivity = (typeof OUTDOOR_GPS_ACTIVITIES)[number];
export type IndoorManualActivity = (typeof INDOOR_MANUAL_ACTIVITIES)[number];
export type ActivityType = (typeof ALL_ACTIVITIES)[number];

export type TrackingEngineType = 'outdoor_gps' | 'indoor_manual';

/**
 * Authorization roles (IAM) — strictly 4 roles per ADR-008 & REC-04.
 */
export const IAM_ROLES = ['guest', 'user', 'moderator', 'admin'] as const;
export type IamRole = (typeof IAM_ROLES)[number];

/**
 * Non-privileged profile experience tiers (personalization only).
 */
export const EXPERIENCE_LEVELS = ['new', 'mid', 'pro'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

/**
 * Privacy visibility tiers and approved route masking radii (CONF-13).
 */
export const ACTIVITY_VISIBILITIES = ['only_me', 'followers_only', 'everyone'] as const;
export type ActivityVisibility = (typeof ACTIVITY_VISIBILITIES)[number];

export const ROUTE_MASKING_RADII_METERS = [200, 500, 1000] as const;
export type RouteMaskingRadiusMeters = (typeof ROUTE_MASKING_RADII_METERS)[number];
export const DEFAULT_ROUTE_MASKING_RADIUS_METERS: RouteMaskingRadiusMeters = 500;

export function getTrackingEngineForActivity(activity: ActivityType): TrackingEngineType {
  return (OUTDOOR_GPS_ACTIVITIES as readonly string[]).includes(activity)
    ? 'outdoor_gps'
    : 'indoor_manual';
}
