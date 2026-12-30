import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ALL_ACTIVITIES,
  EXPERIENCE_LEVELS,
  PROFILE_LIMITS,
  USERNAME_PATTERN,
  type ActivityType,
  type ExperienceLevel,
} from '@lft-strava/shared';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(PROFILE_LIMITS.DISPLAY_NAME_MIN)
  @MaxLength(PROFILE_LIMITS.DISPLAY_NAME_MAX)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MinLength(PROFILE_LIMITS.USERNAME_MIN)
  @MaxLength(PROFILE_LIMITS.USERNAME_MAX)
  @Matches(USERNAME_PATTERN, {
    message: 'Username can only contain letters, numbers, dots, underscores, and hyphens.',
  })
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(PROFILE_LIMITS.BIO_MAX)
  bio?: string | null;

  @IsOptional()
  @IsIn(EXPERIENCE_LEVELS)
  experienceLevel?: ExperienceLevel;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(ALL_ACTIVITIES.length)
  @IsIn(ALL_ACTIVITIES, { each: true })
  preferredSports?: ActivityType[];
}

export class UsernameAvailabilityQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PROFILE_LIMITS.USERNAME_MAX)
  username!: string;
}
