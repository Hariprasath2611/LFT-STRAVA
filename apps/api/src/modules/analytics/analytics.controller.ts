import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type { HomeSummaryResponse } from '@lft-strava/shared';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { HomeSummaryQueryDto } from './dto/analytics.dto';
import { AnalyticsService } from './analytics.service';

/**
 * Authenticated own-dashboard aggregation endpoints.
 * Client-supplied user IDs are never trusted; identity comes strictly from verified Firebase Auth mapping.
 */
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('home-summary')
  @Header('Cache-Control', 'no-store')
  getHomeSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: HomeSummaryQueryDto,
  ): Promise<HomeSummaryResponse> {
    return this.analyticsService.getHomeSummary(user.id, query);
  }
}
