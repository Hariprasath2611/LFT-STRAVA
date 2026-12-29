import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ActivitiesController } from './activities.controller';
import { ActivitySyncRepository } from './repositories/activity-sync.repository';
import { SyncIdempotencyRepository } from './repositories/sync-idempotency.repository';
import { ActivityRetentionService } from './services/activity-retention.service';
import { ActivitySyncService } from './services/activity-sync.service';

@Module({
  imports: [AuthModule],
  controllers: [ActivitiesController],
  providers: [
    ActivitySyncRepository,
    SyncIdempotencyRepository,
    ActivitySyncService,
    ActivityRetentionService,
  ],
  exports: [
    ActivitySyncRepository,
    SyncIdempotencyRepository,
    ActivitySyncService,
    ActivityRetentionService,
  ],
})
export class ActivitiesModule {}
