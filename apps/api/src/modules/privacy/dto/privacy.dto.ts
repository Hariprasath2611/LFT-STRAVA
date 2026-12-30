import { IsBoolean, IsIn, IsInt, IsOptional } from 'class-validator';
import {
  ACTIVITY_VISIBILITIES,
  ROUTE_MASKING_RADII_METERS,
  type ActivityVisibility,
  type RouteMaskingRadiusMeters,
} from '@lft-strava/shared';

export class UpdatePrivacySettingsDto {
  @IsOptional()
  @IsIn(ACTIVITY_VISIBILITIES)
  defaultVisibility?: ActivityVisibility;

  @IsOptional()
  @IsBoolean()
  hideRouteStartEnd?: boolean;

  @IsOptional()
  @IsInt()
  @IsIn(ROUTE_MASKING_RADII_METERS)
  maskRadiusM?: RouteMaskingRadiusMeters;

  @IsOptional()
  @IsBoolean()
  showOnLeaderboards?: boolean;

  @IsOptional()
  @IsBoolean()
  publicProfile?: boolean;
}
