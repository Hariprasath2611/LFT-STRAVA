import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type {
  AuthSessionResponse,
  AuthUserSummary,
  ClientPlatform,
  GenericAuthMessageResponse,
  SessionInfo,
} from '@lft-strava/shared';
import type { ApiEnvConfig } from '../../config/env';
import { DatabaseError } from '../../database/database.errors';
import { DatabaseService } from '../../database/database.service';
import type { QueryExecutor } from '../../database/database.types';
import { AppLoggerService } from '../../logger/app-logger.service';
import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  OAuthLoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { AuthRepository, type AuthUserRow } from './repositories/auth.repository';
import {
  EMAIL_SENDER_ADAPTER,
  type EmailSenderAdapter,
} from './services/email-sender.service';
import { OAUTH_VERIFIER, type OAuthVerifier } from './services/oauth-verifier.service';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from './services/password-hasher.service';
import { TokenService } from './services/token.service';

export interface RequestClientMeta {
  deviceLabel?: string | null;
  platform?: ClientPlatform | null;
  userAgent?: string | null;
}

const GENERIC_LOGIN_ERROR = 'Invalid email or password.';
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account matches that email, a password reset link has been sent.';
const GENERIC_RESEND_VERIFICATION_MESSAGE =
  'If the account exists and is unverified, a verification email has been sent.';

function toUserSummary(user: AuthUserRow): AuthUserSummary {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.email_verified_at !== null,
    role: user.role,
    status: user.status,
    displayName: user.display_name,
    username: user.username,
    experienceLevel: user.experience_level,
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function slugifyUsernameBase(seed: string): string {
  const cleaned = seed
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '_')
    .replaceAll(/^_+|_+$/g, '');
  if (cleaned.length >= 3) {
    return cleaned.slice(0, 28);
  }
  return `athlete_${cleaned || 'lft'}`;
}

@Injectable()
export class AuthService {
  private readonly verifyTtlHours: number;
  private readonly resetTtlMinutes: number;
  private readonly dummyHashPromise: Promise<string>;

  constructor(
    private readonly database: DatabaseService,
    private readonly authRepository: AuthRepository,
    private readonly tokenService: TokenService,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(EMAIL_SENDER_ADAPTER) private readonly emailSender: EmailSenderAdapter,
    @Inject(OAUTH_VERIFIER) private readonly oauthVerifier: OAuthVerifier,
    private readonly logger: AppLoggerService,
    config: ConfigService<ApiEnvConfig, true>,
  ) {
    this.verifyTtlHours = config.get('EMAIL_VERIFY_TTL_HOURS', { infer: true });
    this.resetTtlMinutes = config.get('PASSWORD_RESET_TTL_MINUTES', { infer: true });
    this.dummyHashPromise = this.passwordHasher.hash(randomBytes(24).toString('base64url'));
  }

  getOAuthProviderStatus(): { googleConfigured: boolean; appleConfigured: boolean } {
    return this.oauthVerifier.getProviderStatus();
  }

  async register(dto: RegisterDto, meta: RequestClientMeta): Promise<AuthSessionResponse> {
    const email = normalizeEmail(dto.email);
    const existing = await this.authRepository.findUserByEmail(email);
    if (existing) {
      throw new ConflictException('An account with this email already exists.');
    }

    const passwordHash = await this.passwordHasher.hash(dto.password);
    const verificationToken = this.tokenService.generateOpaqueToken();
    const verificationHash = this.tokenService.hashOpaqueToken(verificationToken);
    const verificationExpires = new Date(Date.now() + this.verifyTtlHours * 60 * 60 * 1000);

    let result: { user: AuthUserRow; sessionResponse: AuthSessionResponse };
    try {
      result = await this.database.withTransaction(async (client) => {
        const username = await this.generateUniqueUsername(dto.fullName || email.split('@')[0]!, client);
        const user = await this.authRepository.createEmailUser(
          {
            email,
            passwordHash,
            displayName: dto.fullName.trim(),
            username,
          },
          client,
        );

        await this.authRepository.createActionToken(
          user.id,
          'email_verification',
          verificationHash,
          verificationExpires,
          client,
        );

        const sessionResponse = await this.issueNewSession(
          user,
          {
            deviceLabel: dto.deviceLabel ?? meta.deviceLabel,
            platform: dto.platform ?? meta.platform,
            userAgent: meta.userAgent,
          },
          true,
          client,
        );

        return { user, sessionResponse };
      });
    } catch (error) {
      if (error instanceof DatabaseError && error.code === 'UNIQUE_VIOLATION') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }

    await this.emailSender.sendVerificationEmail(email, verificationToken, verificationExpires);
    this.logger.info('User registered via email', { userId: result.user.id }, 'AuthService');
    return result.sessionResponse;
  }

  async login(dto: LoginDto, meta: RequestClientMeta): Promise<AuthSessionResponse> {
    const email = normalizeEmail(dto.email);
    const user = await this.authRepository.findUserByEmail(email);

    if (!user || !user.password_hash) {
      // Mitigate timing side-channel for nonexistent or OAuth-only accounts.
      await this.passwordHasher.verify(dto.password, await this.dummyHashPromise);
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const validPassword = await this.passwordHasher.verify(dto.password, user.password_hash);
    if (!validPassword) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    this.assertAccountActive(user);

    if (this.passwordHasher.needsRehash(user.password_hash)) {
      const upgradedHash = await this.passwordHasher.hash(dto.password);
      await this.authRepository.updatePasswordHash(user.id, upgradedHash);
    }

    const response = await this.issueNewSession(user, {
      deviceLabel: dto.deviceLabel ?? meta.deviceLabel,
      platform: dto.platform ?? meta.platform,
      userAgent: meta.userAgent,
    }, false);

    this.logger.info('User logged in via email', { userId: user.id }, 'AuthService');
    return response;
  }

  async oauthLogin(dto: OAuthLoginDto, meta: RequestClientMeta): Promise<AuthSessionResponse> {
    const claims = await this.oauthVerifier.verify(dto.provider, {
      idToken: dto.idToken,
      authorizationCode: dto.authorizationCode,
      codeVerifier: dto.codeVerifier,
      redirectUri: dto.redirectUri,
      nonce: dto.nonce,
      fullName: dto.fullName,
    });

    const outcome = await this.database.withTransaction(async (client) => {
      const existingIdentity = await this.authRepository.findIdentity(
        claims.provider,
        claims.subject,
        client,
      );

      if (existingIdentity) {
        const user = await this.authRepository.findUserById(existingIdentity.user_id, client);
        if (!user) {
          throw new UnauthorizedException('Linked account no longer exists.');
        }
        this.assertAccountActive(user);
        return this.issueNewSession(
          user,
          {
            deviceLabel: dto.deviceLabel ?? meta.deviceLabel,
            platform: dto.platform ?? meta.platform,
            userAgent: meta.userAgent,
          },
          false,
          client,
        );
      }

      if (!claims.email) {
        throw new BadRequestException(
          `${claims.provider} did not supply an email address required to create an account.`,
        );
      }

      const existingEmailUser = await this.authRepository.findUserByEmail(claims.email, client);
      if (existingEmailUser) {
        // Prevent account takeover: only auto-link when email is verified on BOTH sides
        // and not an Apple private relay address colliding with a standard email account.
        const safeToLink =
          claims.emailVerified &&
          existingEmailUser.email_verified_at !== null &&
          !claims.isPrivateRelayEmail;

        if (!safeToLink) {
          throw new ConflictException(
            'An account with this email already exists. Sign in with your existing method before linking this provider.',
          );
        }

        this.assertAccountActive(existingEmailUser);
        await this.authRepository.linkIdentity(
          existingEmailUser.id,
          claims.provider,
          claims.subject,
          client,
        );
        return this.issueNewSession(
          existingEmailUser,
          {
            deviceLabel: dto.deviceLabel ?? meta.deviceLabel,
            platform: dto.platform ?? meta.platform,
            userAgent: meta.userAgent,
          },
          false,
          client,
        );
      }

      const displayName =
        claims.fullName?.trim() ||
        dto.fullName?.trim() ||
        claims.email.split('@')[0] ||
        'Athlete';
      const username = await this.generateUniqueUsername(displayName, client);

      const newUser = await this.authRepository.createOAuthUser(
        {
          email: claims.email,
          emailVerified: claims.emailVerified,
          displayName: displayName.slice(0, 120),
          username,
          provider: claims.provider,
          providerSubject: claims.subject,
        },
        client,
      );

      return this.issueNewSession(
        newUser,
        {
          deviceLabel: dto.deviceLabel ?? meta.deviceLabel,
          platform: dto.platform ?? meta.platform,
          userAgent: meta.userAgent,
        },
        true,
        client,
      );
    });

    this.logger.info(
      'User authenticated via OAuth',
      {
        provider: claims.provider,
        userId: outcome.user.id,
        isNewUser: outcome.isNewUser,
        isPrivateRelayEmail: claims.isPrivateRelayEmail,
      },
      'AuthService',
    );
    return outcome;
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<GenericAuthMessageResponse> {
    const tokenHash = this.tokenService.hashOpaqueToken(dto.token);
    const consumed = await this.database.withTransaction(async (client) => {
      const record = await this.authRepository.consumeActionToken(
        tokenHash,
        'email_verification',
        client,
      );
      if (!record) {
        return null;
      }
      await this.authRepository.markEmailVerified(record.user_id, client);
      return record;
    });

    if (!consumed) {
      throw new BadRequestException('Verification token is invalid or has expired.');
    }

    this.logger.info('Email verified', { userId: consumed.user_id }, 'AuthService');
    return { message: 'Email address verified successfully.' };
  }

  async resendVerification(
    dto: ResendVerificationDto,
    authenticatedUserId?: string,
  ): Promise<GenericAuthMessageResponse> {
    const user = authenticatedUserId
      ? await this.authRepository.findUserById(authenticatedUserId)
      : dto.email
        ? await this.authRepository.findUserByEmail(normalizeEmail(dto.email))
        : null;

    if (user && user.status === 'active' && user.email_verified_at === null) {
      const rawToken = this.tokenService.generateOpaqueToken();
      const tokenHash = this.tokenService.hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + this.verifyTtlHours * 60 * 60 * 1000);
      await this.authRepository.createActionToken(
        user.id,
        'email_verification',
        tokenHash,
        expiresAt,
      );
      await this.emailSender.sendVerificationEmail(user.email, rawToken, expiresAt);
    }

    return { message: GENERIC_RESEND_VERIFICATION_MESSAGE };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<GenericAuthMessageResponse> {
    const email = normalizeEmail(dto.email);
    const user = await this.authRepository.findUserByEmail(email);

    if (user && user.status === 'active') {
      const rawToken = this.tokenService.generateOpaqueToken();
      const tokenHash = this.tokenService.hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + this.resetTtlMinutes * 60 * 1000);
      await this.authRepository.createActionToken(
        user.id,
        'password_reset',
        tokenHash,
        expiresAt,
      );
      await this.emailSender.sendPasswordResetEmail(user.email, rawToken, expiresAt);
    }

    return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<GenericAuthMessageResponse> {
    const tokenHash = this.tokenService.hashOpaqueToken(dto.token);
    const nextPasswordHash = await this.passwordHasher.hash(dto.newPassword);

    const outcome = await this.database.withTransaction(async (client) => {
      const consumed = await this.authRepository.consumeActionToken(
        tokenHash,
        'password_reset',
        client,
      );
      if (!consumed) {
        return null;
      }
      await this.authRepository.updatePasswordHash(consumed.user_id, nextPasswordHash, client);
      await this.authRepository.revokeAllUserSessions(
        consumed.user_id,
        'password_reset',
        undefined,
        client,
      );
      return consumed;
    });

    if (!outcome) {
      throw new BadRequestException('Password reset token is invalid or has expired.');
    }

    this.logger.info('Password reset completed; all sessions revoked', { userId: outcome.user_id }, 'AuthService');
    return { message: 'Password updated successfully. Please sign in again.' };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<GenericAuthMessageResponse> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new UnauthorizedException('Account not found.');
    }
    this.assertAccountActive(user);

    if (!user.password_hash) {
      throw new BadRequestException(
        'This account uses social sign-in and does not currently have a password set.',
      );
    }

    const currentValid = await this.passwordHasher.verify(dto.currentPassword, user.password_hash);
    if (!currentValid) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password.');
    }

    const nextPasswordHash = await this.passwordHasher.hash(dto.newPassword);
    await this.database.withTransaction(async (client) => {
      await this.authRepository.updatePasswordHash(user.id, nextPasswordHash, client);
      await this.authRepository.revokeAllUserSessions(
        user.id,
        'password_changed',
        undefined,
        client,
      );
    });

    this.logger.info('Password changed; all sessions revoked', { userId: user.id }, 'AuthService');
    return { message: 'Password changed successfully. Please sign in again.' };
  }

  async refresh(dto: RefreshTokenDto, meta: RequestClientMeta): Promise<AuthSessionResponse> {
    const tokenHash = this.tokenService.hashOpaqueToken(dto.refreshToken);

    // Return union from transaction so family revocations COMMIT even when we reject with 401.
    const txResult = await this.database.withTransaction<
      | { ok: true; response: AuthSessionResponse }
      | { ok: false; reason: 'invalid' | 'reuse_detected' | 'revoked' | 'expired' | 'inactive'; familyId?: string; userId?: string }
    >(async (client) => {
      const session = await this.authRepository.findRefreshSessionByHash(tokenHash, true, client);
      if (!session) {
        return { ok: false, reason: 'invalid' };
      }

      if (session.revoked_at_utc !== null) {
        if (session.revoked_reason === 'rotated' || session.revoked_reason === 'token_reuse_detected') {
          await this.authRepository.revokeSessionFamily(
            session.family_id,
            'token_reuse_detected',
            client,
          );
          return {
            ok: false,
            reason: 'reuse_detected',
            familyId: session.family_id,
            userId: session.user_id,
          };
        }
        return { ok: false, reason: 'revoked' };
      }

      if (session.expires_at_utc.getTime() <= Date.now()) {
        await this.authRepository.revokeSessionById(session.id, session.user_id, 'expired', client);
        return { ok: false, reason: 'expired' };
      }

      const user = await this.authRepository.findUserById(session.user_id, client);
      if (!user || user.status !== 'active') {
        await this.authRepository.revokeAllUserSessions(
          session.user_id,
          'account_inactive',
          undefined,
          client,
        );
        return { ok: false, reason: 'inactive' };
      }

      const newRefreshToken = this.tokenService.generateOpaqueToken();
      const newRefreshHash = this.tokenService.hashOpaqueToken(newRefreshToken);
      const newExpiresAt = this.computeRefreshExpiry();

      const nextSession = await this.authRepository.rotateRefreshSession(
        session.id,
        {
          userId: user.id,
          familyId: session.family_id,
          tokenHash: newRefreshHash,
          expiresAtUtc: newExpiresAt,
          deviceLabel: meta.deviceLabel ?? session.device_label,
          platform: meta.platform ?? session.platform,
          userAgent: meta.userAgent ?? session.user_agent,
        },
        client,
      );

      const access = this.tokenService.signAccessToken(user.id, user.role, nextSession.id);
      return {
        ok: true,
        response: {
          user: toUserSummary(user),
          sessionId: nextSession.id,
          isNewUser: false,
          tokens: {
            accessToken: access.token,
            accessTokenExpiresInSeconds: access.expiresInSeconds,
            refreshToken: newRefreshToken,
            refreshTokenExpiresAt: newExpiresAt.toISOString(),
            tokenType: 'Bearer',
          },
        },
      };
    });

    if (!txResult.ok) {
      if (txResult.reason === 'reuse_detected') {
        this.logger.warn(
          'Refresh token reuse detected; entire session family revoked',
          'AuthService',
        );
        throw new UnauthorizedException('Refresh token reuse detected. Please sign in again.');
      }
      if (txResult.reason === 'expired') {
        throw new UnauthorizedException('Refresh token has expired. Please sign in again.');
      }
      throw new UnauthorizedException('Session is invalid or has been revoked.');
    }

    return txResult.response;
  }

  async logout(userId: string, sessionId: string): Promise<GenericAuthMessageResponse> {
    await this.authRepository.revokeSessionById(sessionId, userId, 'logout');
    this.logger.info('User logged out', { userId, sessionId }, 'AuthService');
    return { message: 'Signed out successfully.' };
  }

  async logoutAll(userId: string): Promise<GenericAuthMessageResponse> {
    const revokedCount = await this.authRepository.revokeAllUserSessions(userId, 'logout_all');
    this.logger.info('User logged out from all devices', { userId, revokedCount }, 'AuthService');
    return { message: `Signed out from ${revokedCount} active session(s).` };
  }

  async listSessions(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const rows = await this.authRepository.listActiveSessions(userId);
    return rows.map((row) => ({
      id: row.id,
      deviceLabel: row.device_label,
      platform: row.platform,
      createdAt: row.created_at.toISOString(),
      lastUsedAt: row.last_used_at_utc ? row.last_used_at_utc.toISOString() : null,
      expiresAt: row.expires_at_utc.toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<GenericAuthMessageResponse> {
    const revoked = await this.authRepository.revokeSessionById(sessionId, userId, 'user_revoked');
    if (!revoked) {
      throw new NotFoundException('Active session not found.');
    }
    return { message: 'Session revoked successfully.' };
  }

  async getMe(userId: string): Promise<AuthUserSummary> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new UnauthorizedException('Account not found.');
    }
    this.assertAccountActive(user);
    return toUserSummary(user);
  }

  async cleanupExpiredArtifacts(
    retentionDays = 7,
  ): Promise<{ deletedSessions: number; deletedActionTokens: number }> {
    return this.authRepository.cleanupExpiredArtifacts(retentionDays);
  }

  private assertAccountActive(user: AuthUserRow): void {
    if (user.status === 'suspended') {
      throw new ForbiddenException('This account has been suspended.');
    }
    if (user.status === 'pending_deletion') {
      throw new ForbiddenException('This account is scheduled for deletion and cannot sign in.');
    }
  }

  private computeRefreshExpiry(): Date {
    const days = this.tokenService.getRefreshTokenTtlDays();
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private async issueNewSession(
    user: AuthUserRow,
    meta: RequestClientMeta,
    isNewUser: boolean,
    executor?: QueryExecutor,
  ): Promise<AuthSessionResponse> {
    const refreshToken = this.tokenService.generateOpaqueToken();
    const refreshHash = this.tokenService.hashOpaqueToken(refreshToken);
    const expiresAt = this.computeRefreshExpiry();

    const session = await this.authRepository.createRefreshSession(
      {
        userId: user.id,
        tokenHash: refreshHash,
        expiresAtUtc: expiresAt,
        deviceLabel: meta.deviceLabel?.slice(0, 120) ?? null,
        platform: meta.platform ?? 'unknown',
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
      executor,
    );

    const access = this.tokenService.signAccessToken(user.id, user.role, session.id);

    return {
      user: toUserSummary(user),
      sessionId: session.id,
      isNewUser,
      tokens: {
        accessToken: access.token,
        accessTokenExpiresInSeconds: access.expiresInSeconds,
        refreshToken,
        refreshTokenExpiresAt: expiresAt.toISOString(),
        tokenType: 'Bearer',
      },
    };
  }

  private async generateUniqueUsername(seed: string, executor?: QueryExecutor): Promise<string> {
    const base = slugifyUsernameBase(seed);
    if (!(await this.authRepository.isUsernameTaken(base, executor))) {
      return base;
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = randomBytes(3).toString('hex');
      const candidate = `${base.slice(0, 33)}_${suffix}`;
      if (!(await this.authRepository.isUsernameTaken(candidate, executor))) {
        return candidate;
      }
    }

    return `athlete_${randomBytes(6).toString('hex')}`;
  }
}
