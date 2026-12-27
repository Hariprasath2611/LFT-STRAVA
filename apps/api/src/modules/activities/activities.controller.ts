import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  ActivitySyncStatusResponse,
  SyncActivityAckResponse,
  SyncDetailsAckResponse,
  SyncGpsBatchResponse,
} from '@lft-strava/shared';
import { ActivitiesRepository, type ActivityRecord } from '../../database/repositories/activities.repository';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  SyncActivityEnvelopeDto,
  SyncGpsBatchDto,
  SyncGymDetailsDto,
  SyncSwimDetailsDto,
} from './dto/activity-sync.dto';
import { ActivitySyncService } from './services/activity-sync.service';

/**
 * Ownership-scoped activity read and idempotent synchronization endpoints.
 * Client-supplied user IDs are never trusted; ownership comes strictly from JWT.
 */
@Controller('activities')
@UseGuards(JwtAuthGuard)
export class ActivitiesController {
  constructor(
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly activitySyncService: ActivitySyncService,
  ) {}

  @Get()
  listMyActivities(@CurrentUser() user: AuthenticatedUser): Promise<ActivityRecord[]> {
    return this.activitiesRepository.findByUser(user.id, 50);
  }

  @Post('sync')
  async syncActivityEnvelope(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SyncActivityEnvelopeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SyncActivityAckResponse> {
    const result = await this.activitySyncService.upsertActivityEnvelope(user.id, dto);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.response;
  }

  @Post(':activityId/gps/batch')
  @HttpCode(HttpStatus.OK)
  uploadGpsBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
    @Body() dto: SyncGpsBatchDto,
  ): Promise<SyncGpsBatchResponse> {
    return this.activitySyncService.uploadGpsBatch(user.id, activityId, dto);
  }

  @Put(':activityId/gym')
  syncGymDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
    @Body() dto: SyncGymDetailsDto,
  ): Promise<SyncDetailsAckResponse> {
    return this.activitySyncService.syncGymDetails(user.id, activityId, dto);
  }

  @Put(':activityId/swimming')
  syncSwimDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
    @Body() dto: SyncSwimDetailsDto,
  ): Promise<SyncDetailsAckResponse> {
    return this.activitySyncService.syncSwimDetails(user.id, activityId, dto);
  }

  @Get(':activityId/sync-status')
  getSyncStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
  ): Promise<ActivitySyncStatusResponse> {
    return this.activitySyncService.getActivitySyncStatus(user.id, activityId);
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
