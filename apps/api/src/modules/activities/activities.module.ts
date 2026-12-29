import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ActivitiesController } from './activities.controller';
import { ActivitySyncRepository } from './repositories/activity-sync.repository';
import { SyncIdempotencyRepository } from './repositories/sync-idempotency.repository';
import { ActivitySyncService } from './services/activity-sync.service';

@Module({
  imports: [AuthModule],
  controllers: [ActivitiesController],
  providers: [ActivitySyncRepository, SyncIdempotencyRepository, ActivitySyncService],
  exports: [ActivitySyncRepository, SyncIdempotencyRepository, ActivitySyncService],
})
export class ActivitiesModule {}
