import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { OwnershipGuard } from './guards/ownership.guard';
import { RolesGuard } from './guards/roles.guard';
import { AuthRepository } from './repositories/auth.repository';
import {
  DefaultEmailSenderAdapter,
  EMAIL_SENDER_ADAPTER,
} from './services/email-sender.service';
import { OAUTH_VERIFIER, RemoteOAuthVerifier } from './services/oauth-verifier.service';
import { PASSWORD_HASHER, ScryptPasswordHasher } from './services/password-hasher.service';
import { TokenService } from './services/token.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthRepository,
    TokenService,
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
    {
      provide: PASSWORD_HASHER,
      useClass: ScryptPasswordHasher,
    },
    {
      provide: EMAIL_SENDER_ADAPTER,
      useClass: DefaultEmailSenderAdapter,
    },
    {
      provide: OAUTH_VERIFIER,
      useClass: RemoteOAuthVerifier,
    },
  ],
  exports: [AuthRepository, TokenService, AuthService, JwtAuthGuard, RolesGuard, OwnershipGuard],
})
export class AuthModule {}
