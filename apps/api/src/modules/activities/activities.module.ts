import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ActivitiesController } from './activities.controller';
import { ActivitySyncRepository } from './repositories/activity-sync.repository';
import { ActivitySyncService } from './services/activity-sync.service';

@Module({
  imports: [AuthModule],
  controllers: [ActivitiesController],
  providers: [ActivitySyncRepository, ActivitySyncService],
  exports: [ActivitySyncRepository, ActivitySyncService],
})
export class ActivitiesModule {}
