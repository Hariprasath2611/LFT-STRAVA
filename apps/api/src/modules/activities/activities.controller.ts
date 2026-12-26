import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ActivitiesRepository, type ActivityRecord } from '../../database/repositories/activities.repository';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

/**
 * Read-only activity foundation controller.
 * GPS ingestion, analytics, social feed, and challenge mutations belong to later milestones.
 */
@Controller('activities')
@UseGuards(JwtAuthGuard)
export class ActivitiesController {
  constructor(private readonly activitiesRepository: ActivitiesRepository) {}

  @Get()
  listMyActivities(@CurrentUser() user: AuthenticatedUser): Promise<ActivityRecord[]> {
    return this.activitiesRepository.findByUser(user.id, 50);
  }

  @Get(':activityId')
  async getMyActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
  ): Promise<ActivityRecord> {
    const record = await this.activitiesRepository.findByIdForUser(user.id, activityId);
    if (!record) {
      throw new NotFoundException('Activity not found.');
    }
    return record;
  }
}
