import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  ActivityDetailsResponse,
  ActivityRouteResponse,
  ActivitySyncStatusResponse,
  DeleteActivityResponse,
  ListActivitiesResponse,
  SyncActivityAckResponse,
  SyncDetailsAckResponse,
  SyncGpsBatchResponse,
  UpdateActivityResponse,
} from '@lft-strava/shared';
import { ActivitiesRepository, type ActivityRecord } from '../../database/repositories/activities.repository';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrivacyAccessPolicy } from '../privacy/privacy-access.policy';
import {
  DeleteActivityQueryDto,
  ListActivitiesQueryDto,
  UpdateActivityDto,
} from './dto/activity-mutation.dto';
import {
  SyncActivityEnvelopeDto,
  SyncGpsBatchDto,
  SyncGymDetailsDto,
  SyncSwimDetailsDto,
} from './dto/activity-sync.dto';
import { ActivitySyncService } from './services/activity-sync.service';

/**
 * Ownership-scoped activity read and idempotent synchronization endpoints.
 * Client-supplied user IDs are never trusted; ownership comes strictly from verified Firebase UID mapping.
 */
@Controller('activities')
@UseGuards(JwtAuthGuard)
export class ActivitiesController {
  constructor(
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly activitySyncService: ActivitySyncService,
    private readonly privacyAccessPolicy: PrivacyAccessPolicy,
  ) {}

  @Get()
  listMyActivities(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListActivitiesQueryDto,
  ): Promise<ListActivitiesResponse> {
    return this.activitySyncService.listActivities(user.id, query);
  }

  @Patch(':activityId')
  @HttpCode(HttpStatus.OK)
  updateActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body() dto: UpdateActivityDto,
  ): Promise<UpdateActivityResponse> {
    return this.activitySyncService.updateActivity(
      user.id,
      activityId,
      idempotencyKey,
      ifMatch,
      dto,
    );
  }

  @Delete(':activityId')
  @HttpCode(HttpStatus.OK)
  deleteActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Query() query: DeleteActivityQueryDto,
  ): Promise<DeleteActivityResponse> {
    return this.activitySyncService.deleteActivity(
      user.id,
      activityId,
      idempotencyKey,
      ifMatch,
      query.expectedVersion,
    );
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

  @Get(':activityId/route')
  @Header('Cache-Control', 'no-store')
  getActivityRoute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
  ): Promise<ActivityRouteResponse> {
    return this.privacyAccessPolicy.getAuthorizedActivityRoute(user.id, activityId);
  }

  @Get(':activityId/details')
  getActivityDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', new ParseUUIDPipe({ version: '4' })) activityId: string,
  ): Promise<ActivityDetailsResponse> {
    return this.activitySyncService.getActivityDetails(user.id, activityId);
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
