import type { ActivityType, ExperienceLevel } from './domain';

export const PROFILE_LIMITS = {
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 120,
  USERNAME_MIN: 3,
  USERNAME_MAX: 40,
  BIO_MAX: 500,
} as const;

export const USERNAME_PATTERN = /^[a-z0-9._-]+$/i;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsernameFormat(raw: string): string | null {
  const normalized = normalizeUsername(raw);
  if (normalized.length < PROFILE_LIMITS.USERNAME_MIN) {
    return `Username must be at least ${PROFILE_LIMITS.USERNAME_MIN} characters.`;
  }
  if (normalized.length > PROFILE_LIMITS.USERNAME_MAX) {
    return `Username must be at most ${PROFILE_LIMITS.USERNAME_MAX} characters.`;
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    return 'Username can only contain letters, numbers, dots, underscores, and hyphens.';
  }
  return null;
}

export interface ProfileLifetimeStats {
  totalActivities: number;
  totalActiveSeconds: number;
  totalDistanceMeters: number;
  runningDistanceMeters: number;
  walkingDistanceMeters: number;
  cyclingDistanceMeters: number;
  hikingDistanceMeters: number;
  gymSessions: number;
  swimmingDistanceMeters: number;
}

export interface ProfileMeResponse {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  username: string;
  bio: string | null;
  avatarUrl: string | null;
  experienceLevel: ExperienceLevel;
  preferredSports: ActivityType[];
  publicProfile: boolean;
  lifetimeStats: ProfileLifetimeStats;
  updatedAtUtc: string | null;
}

export interface UpdateProfileRequest {
  displayName?: string;
  username?: string;
  bio?: string | null;
  experienceLevel?: ExperienceLevel;
  preferredSports?: ActivityType[];
}

export interface UsernameAvailabilityResponse {
  username: string;
  available: boolean;
  reason?: 'invalid_format' | 'taken';
}
