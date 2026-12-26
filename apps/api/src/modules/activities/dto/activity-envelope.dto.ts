import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ACTIVITY_VISIBILITIES,
  ALL_ACTIVITIES,
  type ActivityType,
  type ActivityVisibility,
  type TrackingEngineType,
} from '@lft-strava/shared';

const TRACKING_ENGINES: readonly TrackingEngineType[] = ['outdoor_gps', 'indoor_manual'];

/**
 * Foundational activity envelope DTO contract for subsequent sync/recording milestones.
 * GPS ingestion and indoor workout detail endpoints are NOT implemented in Milestone 05.
 */
export class ActivityEnvelopeContractDto {
  @IsUUID('4')
  clientActivityId!: string;

  @IsIn(ALL_ACTIVITIES)
  sportType!: ActivityType;

  @IsIn(TRACKING_ENGINES)
  engineType!: TrackingEngineType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsISO8601()
  startedAtUtc!: string;

  @IsISO8601()
  endedAtUtc!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  localTimezone?: string;

  @IsInt()
  @Min(0)
  durationSeconds!: number;

  @IsNumber()
  @Min(0)
  distanceMeters!: number;

  @IsOptional()
  @IsIn(ACTIVITY_VISIBILITIES)
  visibility?: ActivityVisibility;
}
