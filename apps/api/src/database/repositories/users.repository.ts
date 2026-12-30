import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database.service';
import type {
  ActivityType,
  ActivityVisibility,
  DistanceUnit,
  ElevationUnit,
  ExperienceLevel,
  IamRole,
  MassUnit,
  ProfileLifetimeStats,
  RouteMaskingRadiusMeters,
} from '@lft-strava/shared';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

export interface UserRecord {
  id: string;
  email: string;
  role: Exclude<IamRole, 'guest'>;
  status: 'active' | 'pending_deletion' | 'suspended';
  created_at: Date;
  updated_at: Date;
}

export interface UserProfileRecord {
  user_id: string;
  display_name: string;
  username: string;
  experience_level: ExperienceLevel;
  preferred_sports: string[];
  bio: string | null;
  avatar_url: string | null;
  updated_at: Date;
}

export interface UserProfileMeRow {
  user_id: string;
  email: string;
  email_verified_at: Date | null;
  status: 'active' | 'pending_deletion' | 'suspended';
  display_name: string | null;
  username: string | null;
  experience_level: ExperienceLevel | null;
  preferred_sports: ActivityType[] | null;
  bio: string | null;
  avatar_url: string | null;
  public_profile: boolean | null;
  profile_updated_at: Date | null;
}

export interface ProfileLifetimeStatsRow {
  total_activities: number;
  total_active_seconds: number;
  total_distance_meters: number;
  running_distance_meters: number;
  walking_distance_meters: number;
  cycling_distance_meters: number;
  hiking_distance_meters: number;
  gym_sessions: number;
  swimming_distance_meters: number;
}
export interface UserPreferencesRecord {
  user_id: string;
  distance_unit: DistanceUnit;
  elevation_unit: ElevationUnit;
  gym_mass_unit: MassUnit;
  reduce_motion: boolean;
  notifications_enabled: boolean;
  timezone: string;
  updated_at: Date;
}

export interface PrivacySettingsRecord {
  user_id: string;
  default_visibility: ActivityVisibility;
  hide_route_start_end: boolean;
  mask_radius_m: RouteMaskingRadiusMeters;
  show_on_leaderboards: boolean;
  public_profile: boolean;
  updated_at: Date;
}

export interface CreateUserInput {
  email: string;
  role?: Exclude<IamRole, 'guest'>;
}

export interface UpsertProfileInput {
  userId: string;
  displayName: string;
  username: string;
  experienceLevel?: ExperienceLevel;
  preferredSports?: string[];
  bio?: string | null;
}

export interface UpsertPreferencesInput {
  userId: string;
  distanceUnit?: DistanceUnit;
  elevationUnit?: ElevationUnit;
  gymMassUnit?: MassUnit;
  reduceMotion?: boolean;
  notificationsEnabled?: boolean;
  timezone?: string;
}

export interface UpsertPrivacySettingsInput {
  userId: string;
  defaultVisibility?: ActivityVisibility;
  hideRouteStartEnd?: boolean;
  maskRadiusM?: RouteMaskingRadiusMeters;
  showOnLeaderboards?: boolean;
  publicProfile?: boolean;
}

@Injectable()
export class UsersRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async createUser(input: CreateUserInput, executor?: QueryExecutor): Promise<UserRecord> {
    const res = await this.execute<UserRecord>(
      `INSERT INTO users (email, role)
       VALUES ($1, $2)
       RETURNING id, email, role, status, created_at, updated_at`,
      [input.email, input.role ?? 'user'],
      executor,
    );
    return res.rows[0]!;
  }

  async findById(id: string, executor?: QueryExecutor): Promise<UserRecord | null> {
    const res = await this.execute<UserRecord>(
      `SELECT id, email, role, status, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [id],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async upsertProfile(
    input: UpsertProfileInput,
    executor?: QueryExecutor,
  ): Promise<UserProfileRecord> {
    const res = await this.execute<UserProfileRecord>(
      `INSERT INTO user_profiles (user_id, display_name, username, experience_level, preferred_sports, bio)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         username = EXCLUDED.username,
         experience_level = EXCLUDED.experience_level,
         preferred_sports = EXCLUDED.preferred_sports,
         bio = EXCLUDED.bio
       RETURNING *`,
      [
        input.userId,
        input.displayName,
        input.username,
        input.experienceLevel ?? 'new',
        input.preferredSports ?? [],
        input.bio ?? null,
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async getPreferences(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<UserPreferencesRecord | null> {
    const res = await this.execute<UserPreferencesRecord>(
      `SELECT user_id, distance_unit, elevation_unit, gym_mass_unit,
              reduce_motion, notifications_enabled, timezone, updated_at
       FROM user_preferences
       WHERE user_id = $1`,
      [userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async getOrCreateDefaultPreferences(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<UserPreferencesRecord> {
    const res = await this.execute<UserPreferencesRecord>(
      `INSERT INTO user_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING user_id, distance_unit, elevation_unit, gym_mass_unit,
                 reduce_motion, notifications_enabled, timezone, updated_at`,
      [userId],
      executor,
    );
    return res.rows[0]!;
  }

  async upsertPreferences(
    input: UpsertPreferencesInput,
    executor?: QueryExecutor,
  ): Promise<UserPreferencesRecord> {
    const res = await this.execute<UserPreferencesRecord>(
      `INSERT INTO user_preferences (
         user_id,
         distance_unit,
         elevation_unit,
         gym_mass_unit,
         reduce_motion,
         notifications_enabled,
         timezone
       )
       VALUES (
         $1,
         COALESCE($2::TEXT, 'km'),
         COALESCE($3::TEXT, 'm'),
         COALESCE($4::TEXT, 'kg'),
         COALESCE($5::BOOLEAN, FALSE),
         COALESCE($6::BOOLEAN, TRUE),
         COALESCE($7::TEXT, 'UTC')
       )
       ON CONFLICT (user_id) DO UPDATE SET
         distance_unit = COALESCE($2::TEXT, user_preferences.distance_unit),
         elevation_unit = COALESCE($3::TEXT, user_preferences.elevation_unit),
         gym_mass_unit = COALESCE($4::TEXT, user_preferences.gym_mass_unit),
         reduce_motion = COALESCE($5::BOOLEAN, user_preferences.reduce_motion),
         notifications_enabled = COALESCE($6::BOOLEAN, user_preferences.notifications_enabled),
         timezone = COALESCE($7::TEXT, user_preferences.timezone)
       RETURNING user_id, distance_unit, elevation_unit, gym_mass_unit,
                 reduce_motion, notifications_enabled, timezone, updated_at`,
      [
        input.userId,
        input.distanceUnit ?? null,
        input.elevationUnit ?? null,
        input.gymMassUnit ?? null,
        input.reduceMotion ?? null,
        input.notificationsEnabled ?? null,
        input.timezone ?? null,
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async getPrivacySettings(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<PrivacySettingsRecord | null> {
    const res = await this.execute<PrivacySettingsRecord>(
      `SELECT user_id, default_visibility, hide_route_start_end, mask_radius_m,
              show_on_leaderboards, public_profile, updated_at
       FROM privacy_settings
       WHERE user_id = $1`,
      [userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async getOrCreateDefaultPrivacy(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<PrivacySettingsRecord> {
    const res = await this.execute<PrivacySettingsRecord>(
      `INSERT INTO privacy_settings (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING user_id, default_visibility, hide_route_start_end, mask_radius_m,
                 show_on_leaderboards, public_profile, updated_at`,
      [userId],
      executor,
    );
    return res.rows[0]!;
  }

  async upsertPrivacySettings(
    input: UpsertPrivacySettingsInput,
    executor?: QueryExecutor,
  ): Promise<PrivacySettingsRecord> {
    const res = await this.execute<PrivacySettingsRecord>(
      `INSERT INTO privacy_settings (
         user_id,
         default_visibility,
         hide_route_start_end,
         mask_radius_m,
         show_on_leaderboards,
         public_profile
       )
       VALUES (
         $1,
         COALESCE($2::TEXT, 'followers_only'),
         COALESCE($3::BOOLEAN, TRUE),
         COALESCE($4::INTEGER, 500),
         COALESCE($5::BOOLEAN, TRUE),
         COALESCE($6::BOOLEAN, FALSE)
       )
       ON CONFLICT (user_id) DO UPDATE SET
         default_visibility = COALESCE($2::TEXT, privacy_settings.default_visibility),
         hide_route_start_end = COALESCE($3::BOOLEAN, privacy_settings.hide_route_start_end),
         mask_radius_m = COALESCE($4::INTEGER, privacy_settings.mask_radius_m),
         show_on_leaderboards = COALESCE($5::BOOLEAN, privacy_settings.show_on_leaderboards),
         public_profile = COALESCE($6::BOOLEAN, privacy_settings.public_profile)
       RETURNING user_id, default_visibility, hide_route_start_end, mask_radius_m,
                 show_on_leaderboards, public_profile, updated_at`,
      [
        input.userId,
        input.defaultVisibility ?? null,
        input.hideRouteStartEnd ?? null,
        input.maskRadiusM ?? null,
        input.showOnLeaderboards ?? null,
        input.publicProfile ?? null,
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async getProfileMeRow(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<UserProfileMeRow | null> {
    const res = await this.execute<UserProfileMeRow>(
      `SELECT
         u.id AS user_id,
         u.email,
         u.email_verified_at,
         u.status,
         p.display_name,
         p.username,
         p.experience_level,
         p.preferred_sports,
         p.bio,
         p.avatar_url,
         ps.public_profile,
         p.updated_at AS profile_updated_at
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN privacy_settings ps ON ps.user_id = u.id
       WHERE u.id = $1`,
      [userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async getLifetimeActivityStats(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<ProfileLifetimeStats> {
    const res = await this.execute<ProfileLifetimeStatsRow>(
      `SELECT
         COUNT(*)::INT AS total_activities,
         COALESCE(SUM(moving_seconds), 0)::INT AS total_active_seconds,
         COALESCE(SUM(CASE WHEN sport_type <> 'gym' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS total_distance_meters,
         COALESCE(SUM(CASE WHEN sport_type = 'running' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS running_distance_meters,
         COALESCE(SUM(CASE WHEN sport_type = 'walking' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS walking_distance_meters,
         COALESCE(SUM(CASE WHEN sport_type = 'cycling' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS cycling_distance_meters,
         COALESCE(SUM(CASE WHEN sport_type = 'hiking' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS hiking_distance_meters,
         COUNT(*) FILTER (WHERE sport_type = 'gym')::INT AS gym_sessions,
         COALESCE(SUM(CASE WHEN sport_type = 'swimming' THEN distance_meters ELSE 0 END), 0)::DOUBLE PRECISION AS swimming_distance_meters
       FROM activities
       WHERE user_id = $1
         AND deleted_at_utc IS NULL
         AND processing_status <> 'soft_flagged'`,
      [userId],
      executor,
    );
    const row = res.rows[0];
    return {
      totalActivities: Number(row?.total_activities ?? 0),
      totalActiveSeconds: Number(row?.total_active_seconds ?? 0),
      totalDistanceMeters: Number(row?.total_distance_meters ?? 0),
      runningDistanceMeters: Number(row?.running_distance_meters ?? 0),
      walkingDistanceMeters: Number(row?.walking_distance_meters ?? 0),
      cyclingDistanceMeters: Number(row?.cycling_distance_meters ?? 0),
      hikingDistanceMeters: Number(row?.hiking_distance_meters ?? 0),
      gymSessions: Number(row?.gym_sessions ?? 0),
      swimmingDistanceMeters: Number(row?.swimming_distance_meters ?? 0),
    };
  }
}
