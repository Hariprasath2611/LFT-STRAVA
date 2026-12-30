import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  normalizeUsername,
  validateUsernameFormat,
  type ActivityType,
  type ProfileMeResponse,
  type UsernameAvailabilityResponse,
} from '@lft-strava/shared';
import { DatabaseError } from '../../database/database.errors';
import { DatabaseService } from '../../database/database.service';
import type { QueryExecutor } from '../../database/database.types';
import { UsersRepository, type UserProfileMeRow } from '../../database/repositories/users.repository';
import { AppLoggerService } from '../../logger/app-logger.service';
import { AuthRepository } from '../auth/repositories/auth.repository';
import type { UpdateProfileDto } from './dto/profile.dto';

function fallbackDisplayName(email: string): string {
  return email.split('@')[0]?.trim().slice(0, 120) || 'Athlete';
}

function fallbackUsername(userId: string): string {
  return `athlete_${userId.replaceAll('-', '').slice(0, 12).toLowerCase()}`;
}

@Injectable()
export class ProfilesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly usersRepo: UsersRepository,
    private readonly authRepo: AuthRepository,
    private readonly logger: AppLoggerService,
  ) {}

  async getMyProfile(userId: string): Promise<ProfileMeResponse> {
    const row = await this.loadOrInitializeProfileRow(userId);
    const lifetimeStats = await this.usersRepo.getLifetimeActivityStats(userId);
    return this.toProfileResponse(row, lifetimeStats);
  }

  async checkUsernameAvailability(
    userId: string,
    rawUsername: string,
  ): Promise<UsernameAvailabilityResponse> {
    const normalized = normalizeUsername(rawUsername);
    const formatError = validateUsernameFormat(normalized);
    if (formatError) {
      return {
        username: normalized,
        available: false,
        reason: 'invalid_format',
      };
    }

    const taken = await this.authRepo.isUsernameTaken(normalized, undefined, userId);
    return {
      username: normalized,
      available: !taken,
      ...(taken ? { reason: 'taken' as const } : {}),
    };
  }

  async updateMyProfile(userId: string, dto: UpdateProfileDto): Promise<ProfileMeResponse> {
    if (
      dto.displayName === undefined &&
      dto.username === undefined &&
      dto.bio === undefined &&
      dto.experienceLevel === undefined &&
      dto.preferredSports === undefined
    ) {
      throw new BadRequestException(
        'Provide at least one profile field to update.',
      );
    }

    if (dto.displayName !== undefined && dto.displayName.trim().length === 0) {
      throw new BadRequestException('Display name cannot be blank.');
    }

    const normalizedUsername =
      dto.username !== undefined ? normalizeUsername(dto.username) : undefined;
    if (normalizedUsername !== undefined) {
      const formatError = validateUsernameFormat(normalizedUsername);
      if (formatError) {
        throw new BadRequestException({
          error: 'INVALID_USERNAME',
          message: formatError,
        });
      }
    }

    try {
      const updated = await this.database.withTransaction(async (client) => {
        const current = await this.loadOrInitializeProfileRow(userId, client);

        const nextUsername = normalizedUsername ?? current.username!;
        if (
          normalizedUsername !== undefined &&
          normalizedUsername.toLowerCase() !== (current.username ?? '').toLowerCase()
        ) {
          const taken = await this.authRepo.isUsernameTaken(normalizedUsername, client, userId);
          if (taken) {
            throw new ConflictException({
              error: 'USERNAME_TAKEN',
              message: 'That username is already taken.',
            });
          }
        }

        const nextDisplayName =
          dto.displayName !== undefined ? dto.displayName.trim() : current.display_name!;
        const nextBio =
          dto.bio !== undefined
            ? dto.bio === null || dto.bio.trim().length === 0
              ? null
              : dto.bio.trim()
            : current.bio;
        const nextLevel = dto.experienceLevel ?? current.experience_level ?? 'new';
        const nextSports: ActivityType[] =
          dto.preferredSports !== undefined
            ? [...dto.preferredSports]
            : [...(current.preferred_sports ?? [])];

        await this.usersRepo.upsertProfile(
          {
            userId,
            displayName: nextDisplayName,
            username: nextUsername,
            experienceLevel: nextLevel,
            preferredSports: nextSports,
            bio: nextBio,
          },
          client,
        );

        const refreshed = await this.usersRepo.getProfileMeRow(userId, client);
        if (!refreshed) {
          throw new NotFoundException('Profile not found.');
        }
        const lifetimeStats = await this.usersRepo.getLifetimeActivityStats(userId, client);
        return { refreshed, lifetimeStats };
      });

      this.logger.info('Profile updated', { userId }, 'ProfilesService');
      return this.toProfileResponse(updated.refreshed, updated.lifetimeStats);
    } catch (error) {
      if (
        error instanceof DatabaseError &&
        error.code === 'UNIQUE_VIOLATION' &&
        (error.constraint === 'ux_user_profiles_username_lower' ||
          error.detail?.toLowerCase().includes('username'))
      ) {
        throw new ConflictException({
          error: 'USERNAME_TAKEN',
          message: 'That username is already taken.',
        });
      }
      throw error;
    }
  }

  private async loadOrInitializeProfileRow(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<UserProfileMeRow> {
    const existing = await this.usersRepo.getProfileMeRow(userId, executor);
    if (!existing) {
      throw new NotFoundException('User account not found.');
    }

    if (existing.display_name && existing.username) {
      return existing;
    }

    // Safely backfill missing profile/privacy rows for legacy accounts.
    const displayName = existing.display_name ?? fallbackDisplayName(existing.email);
    const username = existing.username ?? fallbackUsername(existing.user_id);

    await this.usersRepo.upsertProfile(
      {
        userId,
        displayName,
        username,
        experienceLevel: existing.experience_level ?? 'new',
        preferredSports: existing.preferred_sports ?? [],
        bio: existing.bio ?? null,
      },
      executor,
    );
    await this.usersRepo.getOrCreateDefaultPrivacy(userId, executor);

    const initialized = await this.usersRepo.getProfileMeRow(userId, executor);
    if (!initialized) {
      throw new NotFoundException('User profile could not be initialized.');
    }
    return initialized;
  }

  private toProfileResponse(
    row: UserProfileMeRow,
    lifetimeStats: ProfileMeResponse['lifetimeStats'],
  ): ProfileMeResponse {
    return {
      id: row.user_id,
      email: row.email,
      emailVerified: row.email_verified_at !== null,
      displayName: row.display_name ?? fallbackDisplayName(row.email),
      username: row.username ?? fallbackUsername(row.user_id),
      bio: row.bio ?? null,
      avatarUrl: row.avatar_url ?? null,
      experienceLevel: row.experience_level ?? 'new',
      preferredSports: [...(row.preferred_sports ?? [])],
      publicProfile: Boolean(row.public_profile),
      lifetimeStats,
      updatedAtUtc: row.profile_updated_at ? row.profile_updated_at.toISOString() : null,
    };
  }
}
