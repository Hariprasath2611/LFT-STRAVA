import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateApiEnv, type ApiEnvConfig } from './config/env';
import { DatabaseModule } from './database/database.module';
import { LoggerModule } from './logger/logger.module';
import { ActivitiesModule } from './modules/activities/activities.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChallengesModule } from './modules/challenges/challenges.module';
import { ExploreModule } from './modules/explore/explore.module';
import { GoalsModule } from './modules/goals/goals.module';
import { GpsModule } from './modules/gps/gps.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PrivacyModule } from './modules/privacy/privacy.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { SocialModule } from './modules/social/social.module';
import { SwimmingModule } from './modules/swimming/swimming.module';
import { UsersModule } from './modules/users/users.module';
import { WorkoutsModule } from './modules/workouts/workouts.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateApiEnv,
      envFilePath: ['.env.local', '.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnvConfig, true>) => [
        {
          ttl: config.get('RATE_LIMIT_TTL_MS', { infer: true }),
          limit: config.get('RATE_LIMIT_LIMIT', { infer: true }),
        },
      ],
    }),
    LoggerModule,
    DatabaseModule,
    // 15 architectural domain module boundaries
    HealthModule,
    AuthModule,
    UsersModule,
    ProfilesModule,
    ActivitiesModule,
    GpsModule,
    WorkoutsModule,
    SwimmingModule,
    GoalsModule,
    AnalyticsModule,
    SocialModule,
    ExploreModule,
    ChallengesModule,
    NotificationsModule,
    PrivacyModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
