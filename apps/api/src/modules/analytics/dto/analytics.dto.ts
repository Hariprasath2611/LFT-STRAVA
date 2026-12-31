import { IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import { PREFERENCES_LIMITS } from '@lft-strava/shared';

export class HomeSummaryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(PREFERENCES_LIMITS.TIMEZONE_MAX)
  timezone?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  weekStartUtc?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  weekEndUtc?: string;
}
