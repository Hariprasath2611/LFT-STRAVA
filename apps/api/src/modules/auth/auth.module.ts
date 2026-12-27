import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { OwnershipGuard } from './guards/ownership.guard';
import { RolesGuard } from './guards/roles.guard';
import { AuthRepository } from './repositories/auth.repository';
import {
  FIREBASE_TOKEN_VERIFIER,
  FirebaseAdminService,
} from './services/firebase-admin.service';
import { FirebaseIdentityService } from './services/firebase-identity.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthRepository,
    FirebaseAdminService,
    {
      provide: FIREBASE_TOKEN_VERIFIER,
      useExisting: FirebaseAdminService,
    },
    FirebaseIdentityService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
  ],
  exports: [
    AuthRepository,
    FirebaseAdminService,
    FIREBASE_TOKEN_VERIFIER,
    FirebaseIdentityService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
  ],
})
export class AuthModule {}
