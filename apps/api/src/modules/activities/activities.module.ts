import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ActivitiesController } from './activities.controller';

@Module({
  imports: [AuthModule],
  controllers: [ActivitiesController],
})
export class ActivitiesModule {}
