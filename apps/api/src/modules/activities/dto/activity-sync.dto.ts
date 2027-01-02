import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ACTIVITY_VISIBILITIES,
  ALL_ACTIVITIES,
  SYNC_LIMITS,
  type ActivityType,
  type ActivityVisibility,
  type MassUnit,
  type SwimPoolUnit,
  type TrackingEngineType,
} from '@lft-strava/shared';

const TRACKING_ENGINES: readonly TrackingEngineType[] = ['outdoor_gps', 'indoor_manual'];
const MASS_UNITS: readonly MassUnit[] = ['kg', 'lb'];
const SWIM_UNITS: readonly SwimPoolUnit[] = ['m', 'yd'];

export class SyncActivityEnvelopeDto {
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

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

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

  @IsOptional()
  @IsInt()
  @Min(0)
  movingSeconds?: number;

  @IsNumber()
  @Min(0)
  distanceMeters!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  elevationGainMeters?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  avgSpeedMps?: number | null;

  @IsOptional()
  @IsIn(ACTIVITY_VISIBILITIES)
  visibility?: ActivityVisibility;

  @IsInt()
  @Min(1)
  clientVersion!: number;
}

export class SyncGpsPointItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  pointId!: string;

  @IsInt()
  @Min(0)
  segmentIndex!: number;

  @IsInt()
  @Min(0)
  sequenceNo!: number;

  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @IsOptional()
  @IsNumber()
  @Min(-500)
  @Max(10000)
  altitudeMeters?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  horizontalAccuracyMeters?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  verticalAccuracyMeters?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  speedMps?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(360)
  headingDeg?: number | null;

  @IsISO8601()
  recordedAtUtc!: string;

  @IsOptional()
  @IsBoolean()
  isMocked?: boolean;

  @IsOptional()
  @IsBoolean()
  gapAfter?: boolean;
}

export class SyncGpsBatchDto {
  @IsArray()
  @ArrayMaxSize(SYNC_LIMITS.MAX_GPS_BATCH_SIZE)
  @ValidateNested({ each: true })
  @Type(() => SyncGpsPointItemDto)
  points!: SyncGpsPointItemDto[];

  @IsOptional()
  @IsBoolean()
  isFinalBatch?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  avgHorizontalAccuracyMeters?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  gpsGapCount?: number;
}

export class SyncGymSetItemDto {
  @IsInt()
  @Min(1)
  setOrder!: number;

  @IsInt()
  @Min(0)
  reps!: number;

  @IsNumber()
  @Min(0)
  weightKg!: number;

  @IsIn(MASS_UNITS)
  weightUnit!: MassUnit;

  @IsBoolean()
  isBodyweight!: boolean;

  @IsBoolean()
  completed!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsISO8601()
  recordedAtUtc!: string;
}

export class SyncGymExerciseItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  exerciseCatalogId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  exerciseName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  category!: string;

  @IsInt()
  @Min(1)
  exerciseOrder!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  restSeconds?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsArray()
  @ArrayMaxSize(SYNC_LIMITS.MAX_GYM_SETS_PER_EXERCISE)
  @ValidateNested({ each: true })
  @Type(() => SyncGymSetItemDto)
  sets!: SyncGymSetItemDto[];
}

export class SyncGymDetailsDto {
  @IsArray()
  @ArrayMaxSize(SYNC_LIMITS.MAX_GYM_EXERCISES)
  @ValidateNested({ each: true })
  @Type(() => SyncGymExerciseItemDto)
  exercises!: SyncGymExerciseItemDto[];
}

export class SyncSwimLapItemDto {
  @IsInt()
  @Min(1)
  lapNumber!: number;

  @IsInt()
  @Min(0)
  lapDurationSeconds!: number;

  @IsISO8601()
  recordedAtUtc!: string;
}

export class SyncSwimDetailsDto {
  @IsNumber()
  @Min(5)
  @Max(100)
  poolLengthValue!: number;

  @IsIn(SWIM_UNITS)
  poolLengthUnit!: SwimPoolUnit;

  @IsIn(['live_timer', 'manual'])
  entryMode!: 'live_timer' | 'manual';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  manualLapCount?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  manualDistanceMeters?: number | null;

  @IsArray()
  @ArrayMaxSize(SYNC_LIMITS.MAX_SWIM_LAPS)
  @ValidateNested({ each: true })
  @Type(() => SyncSwimLapItemDto)
  laps!: SyncSwimLapItemDto[];
}
