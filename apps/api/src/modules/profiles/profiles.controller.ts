import { Body, Controller, Get, Header, Patch, Query, UseGuards } from '@nestjs/common';
import type {
  PreferencesResponse,
  ProfileMeResponse,
  UsernameAvailabilityResponse,
} from '@lft-strava/shared';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdatePreferencesDto } from './dto/preferences.dto';
import { UpdateProfileDto, UsernameAvailabilityQueryDto } from './dto/profile.dto';
import { ProfilesService } from './profiles.service';

/**
 * Authenticated own-profile endpoints.
 * Client-supplied user IDs are never trusted; identity comes strictly from verified Firebase Auth mapping.
 */
@Controller('profiles')
@UseGuards(JwtAuthGuard)
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  getMyProfile(@CurrentUser() user: AuthenticatedUser): Promise<ProfileMeResponse> {
    return this.profilesService.getMyProfile(user.id);
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileMeResponse> {
    return this.profilesService.updateMyProfile(user.id, dto);
  }

  @Get('me/preferences')
  @Header('Cache-Control', 'no-store')
  getMyPreferences(@CurrentUser() user: AuthenticatedUser): Promise<PreferencesResponse> {
    return this.profilesService.getMyPreferences(user.id);
  }

  @Patch('me/preferences')
  @Header('Cache-Control', 'no-store')
  updateMyPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<PreferencesResponse> {
    return this.profilesService.updateMyPreferences(user.id, dto);
  }

  @Get('username-availability')
  @Header('Cache-Control', 'no-store')
  checkUsernameAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: UsernameAvailabilityQueryDto,
  ): Promise<UsernameAvailabilityResponse> {
    return this.profilesService.checkUsernameAvailability(user.id, query.username);
  }
}
