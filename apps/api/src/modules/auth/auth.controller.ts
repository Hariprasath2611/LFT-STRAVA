import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  GoneException,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthProviderStatusResponse,
  AuthUserSummary,
  FirebaseProfileSyncRequest,
  GenericAuthMessageResponse,
} from '@lft-strava/shared';
import type { ApiEnvConfig } from '../../config/env';
import { CurrentUser, type AuthenticatedUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { AuthRepository } from './repositories/auth.repository';
import {
  FIREBASE_TOKEN_VERIFIER,
  type FirebaseTokenVerifier,
} from './services/firebase-admin.service';
import { toAuthUserSummary } from './services/firebase-identity.service';

const RETIRED_AUTH_MESSAGE =
  'Custom password/JWT authentication has been retired. Use Firebase Authentication.';

const GOOGLE_OAUTH_CLIENT_ID_PATTERN = /^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i;

/**
 * Validates that GOOGLE_OAUTH_CLIENT_IDS contains at least one syntactically valid
 * Google OAuth client ID (never exposes the raw value in API responses).
 */
export function hasValidGoogleOAuthClientIds(raw: string | undefined): boolean {
  if (!raw || !raw.trim()) {
    return false;
  }
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .some((entry) => GOOGLE_OAUTH_CLIENT_ID_PATTERN.test(entry));
}

/**
 * Firebase Authentication controller (sole active auth system).
 * - Protected routes verify Firebase ID tokens exclusively through Firebase Admin SDK.
 * - Legacy custom registration/login/JWT refresh endpoints return 410 Gone.
 * - Never trusts client-provided userId, firebaseUid, or role.
 */
@Controller('auth')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuthController {
  constructor(
    @Inject(FIREBASE_TOKEN_VERIFIER) private readonly tokenVerifier: FirebaseTokenVerifier,
    private readonly authRepository: AuthRepository,
    private readonly config: ConfigService<ApiEnvConfig, true>,
  ) {}

  @Public()
  @Get('providers')
  @Header('Cache-Control', 'no-store')
  getProviders(): AuthProviderStatusResponse {
    const firebaseConfigured = this.tokenVerifier.isConfigured();
    const rawGoogleClientIds = this.config.get('GOOGLE_OAUTH_CLIENT_IDS', { infer: true });
    const googleConfigured =
      firebaseConfigured && hasValidGoogleOAuthClientIds(rawGoogleClientIds);
    return {
      provider: 'firebase',
      firebaseConfigured,
      emailPasswordEnabled: true,
      googleConfigured,
      appleConfigured: false,
    };
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async getMe(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserSummary> {
    const row = await this.authRepository.findUserById(user.id);
    if (!row) {
      throw new BadRequestException('Authenticated profile not found.');
    }
    return toAuthUserSummary(row);
  }

  @Post('sync-profile')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async syncProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: FirebaseProfileSyncRequest,
  ): Promise<AuthUserSummary> {
    if (body?.displayName && body.displayName.trim().length >= 1) {
      const updated = await this.authRepository.updateDisplayName(user.id, body.displayName);
      return toAuthUserSummary(updated);
    }
    const row = await this.authRepository.findUserById(user.id);
    if (!row) {
      throw new BadRequestException('Authenticated profile not found.');
    }
    return toAuthUserSummary(row);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async logout(@CurrentUser() user: AuthenticatedUser): Promise<GenericAuthMessageResponse> {
    if (user.firebaseUid) {
      await this.tokenVerifier.revokeRefreshTokens(user.firebaseUid);
    }
    return { message: 'Signed out and Firebase refresh tokens revoked.' };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async logoutAll(@CurrentUser() user: AuthenticatedUser): Promise<GenericAuthMessageResponse> {
    if (user.firebaseUid) {
      await this.tokenVerifier.revokeRefreshTokens(user.firebaseUid);
    }
    return { message: 'Signed out from all devices.' };
  }

  @Delete('account')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async deleteAccount(@CurrentUser() user: AuthenticatedUser): Promise<GenericAuthMessageResponse> {
    await this.authRepository.markAccountPendingDeletion(user.id);
    if (user.firebaseUid) {
      await this.tokenVerifier.revokeRefreshTokens(user.firebaseUid);
      try {
        await this.tokenVerifier.deleteFirebaseUser(user.firebaseUid);
      } catch {
        // Local account is already flagged pending_deletion so further requests are blocked.
      }
    }
    return { message: 'Account marked for deletion and sign-in disabled.' };
  }

  // ---- Retired legacy custom auth endpoints (410 Gone) ----

  @Public()
  @Post('register')
  retiredRegister(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('login')
  retiredLogin(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('oauth')
  retiredOAuth(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('refresh')
  retiredRefresh(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('verify-email')
  retiredVerifyEmail(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('resend-verification')
  retiredResendVerification(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('forgot-password')
  retiredForgotPassword(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Public()
  @Post('reset-password')
  retiredResetPassword(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }

  @Post('change-password')
  retiredChangePassword(): never {
    throw new GoneException(RETIRED_AUTH_MESSAGE);
  }
}
