import type { DistanceUnit, ElevationUnit, MassUnit } from './units';

export const DISTANCE_UNITS = ['km', 'mi'] as const;
export const ELEVATION_UNITS = ['m', 'ft'] as const;
export const MASS_UNITS = ['kg', 'lb'] as const;

export const PREFERENCES_LIMITS = {
  TIMEZONE_MAX: 100,
} as const;

/**
 * Backend-synced user preferences contract matching PostgreSQL `user_preferences`.
 * Privacy settings (`hideRouteStartEnd`, `maskRadiusM`) belong to Phase 11.4 Privacy API
 * and are intentionally excluded from this backend contract.
 */
export interface UserPreferencesValues {
  distanceUnit: DistanceUnit;
  elevationUnit: ElevationUnit;
  gymMassUnit: MassUnit;
  reduceMotion: boolean;
  notificationsEnabled: boolean;
  timezone: string;
}

export interface PreferencesResponse extends UserPreferencesValues {
  updatedAtUtc: string;
}

export interface UpdatePreferencesRequest {
  distanceUnit?: DistanceUnit;
  elevationUnit?: ElevationUnit;
  gymMassUnit?: MassUnit;
  reduceMotion?: boolean;
  notificationsEnabled?: boolean;
  timezone?: string;
}

export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferencesValues> = {
  distanceUnit: 'km',
  elevationUnit: 'm',
  gymMassUnit: 'kg',
  reduceMotion: false,
  notificationsEnabled: true,
  timezone: 'UTC',
};
