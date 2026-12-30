import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  DISTANCE_UNITS,
  ELEVATION_UNITS,
  MASS_UNITS,
  PREFERENCES_LIMITS,
  type DistanceUnit,
  type ElevationUnit,
  type MassUnit,
} from '@lft-strava/shared';

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(DISTANCE_UNITS)
  distanceUnit?: DistanceUnit;

  @IsOptional()
  @IsIn(ELEVATION_UNITS)
  elevationUnit?: ElevationUnit;

  @IsOptional()
  @IsIn(MASS_UNITS)
  gymMassUnit?: MassUnit;

  @IsOptional()
  @IsBoolean()
  reduceMotion?: boolean;

  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(PREFERENCES_LIMITS.TIMEZONE_MAX)
  timezone?: string;
}
