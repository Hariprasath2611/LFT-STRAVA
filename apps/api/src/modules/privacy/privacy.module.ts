import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrivacyAccessPolicy } from './privacy-access.policy';
import { PrivacyController } from './privacy.controller';
import { PrivacyService } from './privacy.service';
import { RouteMaskingService } from './route-masking.service';

/**
 * Centralized privacy settings, PostGIS route masking (200 m / 500 m / 1 km, default 500 m),
 * and server-side route access enforcement.
 */
@Module({
  imports: [AuthModule],
  controllers: [PrivacyController],
  providers: [PrivacyService, RouteMaskingService, PrivacyAccessPolicy],
  exports: [PrivacyService, RouteMaskingService, PrivacyAccessPolicy],
})
export class PrivacyModule {}
