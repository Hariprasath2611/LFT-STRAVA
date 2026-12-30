import { Body, Controller, Get, Header, Patch, UseGuards } from '@nestjs/common';
import type { PrivacySettingsResponse } from '@lft-strava/shared';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdatePrivacySettingsDto } from './dto/privacy.dto';
import { PrivacyService } from './privacy.service';

/**
 * Authenticated own-privacy-settings endpoints.
 * Identity is derived strictly from the verified Firebase Auth mapping; client-supplied user IDs are ignored.
 */
@Controller('privacy')
@UseGuards(JwtAuthGuard)
export class PrivacyController {
  constructor(private readonly privacyService: PrivacyService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  getMyPrivacySettings(@CurrentUser() user: AuthenticatedUser): Promise<PrivacySettingsResponse> {
    return this.privacyService.getMyPrivacySettings(user.id);
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  updateMyPrivacySettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePrivacySettingsDto,
  ): Promise<PrivacySettingsResponse> {
    return this.privacyService.updateMyPrivacySettings(user.id, dto);
  }
}
