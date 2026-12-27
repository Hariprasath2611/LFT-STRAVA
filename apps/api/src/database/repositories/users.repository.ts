import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database.service';
import type {
  ActivityVisibility,
  DistanceUnit,
  ElevationUnit,
  ExperienceLevel,
  IamRole,
  MassUnit,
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
  timezone?: string;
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

  async upsertPreferences(input: UpsertPreferencesInput, executor?: QueryExecutor): Promise<void> {
    await this.execute(
      `INSERT INTO user_preferences (user_id, distance_unit, elevation_unit, gym_mass_unit, timezone)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET
         distance_unit = EXCLUDED.distance_unit,
         elevation_unit = EXCLUDED.elevation_unit,
         gym_mass_unit = EXCLUDED.gym_mass_unit,
         timezone = EXCLUDED.timezone`,
      [
        input.userId,
        input.distanceUnit ?? 'km',
        input.elevationUnit ?? 'm',
        input.gymMassUnit ?? 'kg',
        input.timezone ?? 'UTC',
      ],
      executor,
    );
  }

  async getOrCreateDefaultPrivacy(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<PrivacySettingsRecord> {
    const res = await this.execute<PrivacySettingsRecord>(
      `INSERT INTO privacy_settings (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING *`,
      [userId],
      executor,
    );
    return res.rows[0]!;
  }
}
