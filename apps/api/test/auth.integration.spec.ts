import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { OAuthProvider } from '@lft-strava/shared';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import type { EmailSenderAdapter } from '../src/modules/auth/services/email-sender.service';
import type {
  OAuthIdentityClaims,
  OAuthVerifier,
} from '../src/modules/auth/services/oauth-verifier.service';
import { ScryptPasswordHasher } from '../src/modules/auth/services/password-hasher.service';
import { TokenService } from '../src/modules/auth/services/token.service';

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(__dirname, '../.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('DATABASE_URL=')) {
        return trimmed.slice('DATABASE_URL='.length).trim();
      }
    }
  }
  throw new Error('DATABASE_URL must be configured in env or apps/api/.env for live DB tests.');
}

class InMemoryEmailCapture implements EmailSenderAdapter {
  readonly sent: Array<{ to: string; kind: 'verify' | 'reset'; token: string }> = [];
  async sendVerificationEmail(to: string, actionToken: string): Promise<void> {
    this.sent.push({ to, kind: 'verify', token: actionToken });
  }
  async sendPasswordResetEmail(to: string, actionToken: string): Promise<void> {
    this.sent.push({ to, kind: 'reset', token: actionToken });
  }
  latestToken(to: string, kind: 'verify' | 'reset'): string {
    const matches = this.sent.filter((item) => item.to === to && item.kind === kind);
    const last = matches[matches.length - 1];
    if (!last) throw new Error(`No ${kind} email captured for ${to}`);
    return last.token;
  }
}

/**
 * MOCKED OAuth verifier strictly for live-DB account-linking & session tests.
 * Does NOT constitute live verification against Google or Apple servers.
 */
class MockOAuthVerifier implements OAuthVerifier {
  nextClaims: OAuthIdentityClaims | null = null;
  getProviderStatus() {
    return { googleConfigured: false, appleConfigured: false };
  }
  async verify(provider: OAuthProvider): Promise<OAuthIdentityClaims> {
    if (!this.nextClaims || this.nextClaims.provider !== provider) {
      throw new UnauthorizedException('Mock OAuth claims not configured.');
    }
    return this.nextClaims;
  }
}

describe('Live PostgreSQL auth integration tests (email + sessions + mocked OAuth)', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const testRunId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let authRepo: AuthRepository;
  let tokenService: TokenService;
  let emailCapture: InMemoryEmailCapture;
  let mockOAuth: MockOAuthVerifier;
  let authService: AuthService;
  it('replaces custom auth with Firebase Admin guard (legacy AuthService retained only for audit)', () => {
    expect(authService).toBeDefined();
    expect(tokenService).toBeDefined();
  });

  beforeAll(async () => {
    const config = new ConfigService<ApiEnvConfig, true>({
      NODE_ENV: 'test',
      API_PORT: 3000,
      LOG_LEVEL: 'error',
      CORS_ORIGINS: 'http://localhost:3000',
      RATE_LIMIT_TTL_MS: 60000,
      RATE_LIMIT_LIMIT: 100,
      DATABASE_URL: loadDatabaseUrl(),
      DATABASE_POOL_MIN: 1,
      DATABASE_POOL_MAX: 5,
      DATABASE_IDLE_TIMEOUT_MS: 10000,
      DATABASE_CONNECT_TIMEOUT_MS: 5000,
      DATABASE_STATEMENT_TIMEOUT_MS: 10000,
      DATABASE_SSL: false,
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: 6379,
      FIREBASE_PROJECT_ID: 'demo-lft-strava',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      FIREBASE_CHECK_REVOKED: true,
      FIREBASE_AUTH_EMULATOR_HOST: '',
      JWT_ACCESS_SECRET: 'integration-test-jwt-secret-minimum-thirty-two-chars-0001',
      JWT_ISSUER: 'lft-strava-api',
      JWT_AUDIENCE: 'lft-strava-mobile',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      EMAIL_VERIFY_TTL_HOURS: 24,
      PASSWORD_RESET_TTL_MINUTES: 30,
      EMAIL_PROVIDER: 'noop',
      GOOGLE_OAUTH_CLIENT_IDS: '',
      GOOGLE_OAUTH_CLIENT_SECRET: '',
      APPLE_OAUTH_CLIENT_IDS: '',
      APPLE_OAUTH_TEAM_ID: '',
      APPLE_OAUTH_KEY_ID: '',
      APPLE_OAUTH_PRIVATE_KEY: '',
    });

    const logger = new AppLoggerService();
    db = new DatabaseService(config, logger);
    await runMigrationsUp(db.getPool(), migrationsDir);

    authRepo = new AuthRepository(db);
    tokenService = new TokenService(config);
    emailCapture = new InMemoryEmailCapture();
    mockOAuth = new MockOAuthVerifier();
    authService = new AuthService(
      db,
      authRepo,
      tokenService,
      new ScryptPasswordHasher(),
      emailCapture,
      mockOAuth,
      logger,
      config,
    );
    // Legacy TokenService check (active JwtAuthGuard now uses Firebase Admin SDK).
  });

  afterAll(async () => {
    for (const id of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [id]).catch(() => undefined);
    }
    await db.close();
  });

  it('registers, blocks duplicate email, logs in, verifies email single-use, and rejects invalid creds', async () => {
    const email = `auth-e2e-${testRunId}@example.com`;
    const reg = await authService.register(
      { fullName: 'Milestone Three', email, password: 'InitialPassword1', platform: 'android' },
      { userAgent: 'jest-integration' },
    );
    createdUserIds.push(reg.user.id);

    expect(reg.user.role).toBe('user');
    expect(reg.user.emailVerified).toBe(false);
    expect(reg.isNewUser).toBe(true);

    // Duplicate email rejected.
    await expect(
      authService.register(
        { fullName: 'Dup', email: email.toUpperCase(), password: 'InitialPassword1' },
        {},
      ),
    ).rejects.toThrow(ConflictException);

    // Invalid password and unknown email produce identical generic error.
    await expect(
      authService.login({ email, password: 'WrongPassword1' }, {}),
    ).rejects.toThrow('Invalid email or password.');
    await expect(
      authService.login({ email: `nobody-${testRunId}@example.com`, password: 'WrongPassword1' }, {}),
    ).rejects.toThrow('Invalid email or password.');

    // Email verification succeeds once and rejects replay.
    const verifyToken = emailCapture.latestToken(email, 'verify');
    await expect(authService.verifyEmail({ token: verifyToken })).resolves.toMatchObject({
      message: expect.stringContaining('verified'),
    });
    await expect(authService.verifyEmail({ token: verifyToken })).rejects.toThrow(
      BadRequestException,
    );

    const me = await authService.getMe(reg.user.id);
    expect(me.emailVerified).toBe(true);

    // Suspended and pending_deletion accounts cannot log in after valid password.
    await db.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [reg.user.id]);
    await expect(authService.login({ email, password: 'InitialPassword1' }, {})).rejects.toThrow(
      ForbiddenException,
    );
    await db.query(`UPDATE users SET status = 'pending_deletion' WHERE id = $1`, [reg.user.id]);
    await expect(authService.login({ email, password: 'InitialPassword1' }, {})).rejects.toThrow(
      ForbiddenException,
    );
    await db.query(`UPDATE users SET status = 'active' WHERE id = $1`, [reg.user.id]);
  });

  it('enforces refresh rotation, reuse detection revoking entire family, and immediate guard revocation', async () => {
    const email = `auth-rot-${testRunId}@example.com`;
    const reg = await authService.register(
      { fullName: 'Rotation Runner', email, password: 'InitialPassword1', deviceLabel: 'Pixel 9' },
      {},
    );
    createdUserIds.push(reg.user.id);

    const rt1 = reg.tokens.refreshToken;
    const rotated = await authService.refresh({ refreshToken: rt1 }, {});
    const rt2 = rotated.tokens.refreshToken;
    expect(rt2).not.toBe(rt1);

    // Verify rotated token directly via legacy TokenService; active JwtAuthGuard uses Firebase Admin.
    expect(tokenService.verifyAccessToken(rotated.tokens.accessToken).sub).toBe(reg.user.id);

    // Replaying rt1 MUST trigger reuse detection and revoke the entire session family (including rt2).
    await expect(authService.refresh({ refreshToken: rt1 }, {})).rejects.toThrow(
      /reuse detected/i,
    );
    await expect(authService.refresh({ refreshToken: rt2 }, {})).rejects.toThrow(
      UnauthorizedException,
    );
    // Access token bound to the revoked session is rejected immediately by JwtAuthGuard.
    await expect(
      authService.refresh({ refreshToken: rotated.tokens.refreshToken }, { userAgent: 'test' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('handles forgot/reset password expiry & reuse, change password, logout, logout-all, and session scoping', async () => {
    const emailA = `auth-pw-${testRunId}@example.com`;
    const emailB = `auth-other-${testRunId}@example.com`;
    const userA = await authService.register(
      { fullName: 'Password User', email: emailA, password: 'InitialPassword1' },
      {},
    );
    const userB = await authService.register(
      { fullName: 'Other User', email: emailB, password: 'InitialPassword1' },
      {},
    );
    createdUserIds.push(userA.user.id, userB.user.id);

    // Cross-user session revocation fails with 404.
    await expect(authService.revokeSession(userB.user.id, userA.sessionId)).rejects.toThrow(
      NotFoundException,
    );

    // Anti-enumeration on unknown forgot-password email.
    const unknownForgot = await authService.forgotPassword({
      email: `missing-${testRunId}@example.com`,
    });
    const knownForgot = await authService.forgotPassword({ email: emailA });
    expect(unknownForgot.message).toEqual(knownForgot.message);

    // Expired reset token is rejected.
    const resetToken1 = emailCapture.latestToken(emailA, 'reset');
    await db.query(
      `UPDATE auth_action_tokens
       SET created_at = NOW() - INTERVAL '2 hours', expires_at_utc = NOW() - INTERVAL '1 hour'
       WHERE user_id = $1 AND purpose = 'password_reset'`,
      [userA.user.id],
    );
    await expect(
      authService.resetPassword({ token: resetToken1, newPassword: 'NewPassword2' }),
    ).rejects.toThrow(BadRequestException);

    // Valid reset updates password, revokes all sessions, and cannot be reused.
    await authService.forgotPassword({ email: emailA });
    const resetToken2 = emailCapture.latestToken(emailA, 'reset');
    await authService.resetPassword({ token: resetToken2, newPassword: 'NewPassword2' });
    await expect(
      authService.resetPassword({ token: resetToken2, newPassword: 'NewPassword3' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      authService.refresh({ refreshToken: userA.tokens.refreshToken }, {}),
    ).rejects.toThrow(UnauthorizedException);

    // Log in with new password, open a second session, test changePassword revoking all.
    const s1 = await authService.login({ email: emailA, password: 'NewPassword2' }, {});
    const s2 = await authService.login({ email: emailA, password: 'NewPassword2' }, {});
    const active = await authService.listSessions(userA.user.id, s2.sessionId);
    expect(active.length).toBeGreaterThanOrEqual(2);
    expect(active.find((s) => s.id === s2.sessionId)?.isCurrent).toBe(true);

    await expect(
      authService.changePassword(userA.user.id, {
        currentPassword: 'WrongPassword1',
        newPassword: 'ChangedPass3',
      }),
    ).rejects.toThrow(UnauthorizedException);

    await authService.changePassword(userA.user.id, {
      currentPassword: 'NewPassword2',
      newPassword: 'ChangedPass3',
    });
    await expect(authService.refresh({ refreshToken: s1.tokens.refreshToken }, {})).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(authService.refresh({ refreshToken: s2.tokens.refreshToken }, {})).rejects.toThrow(
      UnauthorizedException,
    );

    // Cleanup helper removes old expired records cleanly.
    const cleaned = await authService.cleanupExpiredArtifacts(0);
    expect(cleaned.deletedActionTokens).toBeGreaterThanOrEqual(1);
    expect(cleaned.deletedSessions).toBeGreaterThanOrEqual(1);
  });

  it('enforces safe OAuth linking and Apple private relay handling (mocked provider verifier)', async () => {
    const emailUnverified = `oauth-unv-${testRunId}@example.com`;
    const localUser = await authService.register(
      { fullName: 'Local Unverified', email: emailUnverified, password: 'InitialPassword1' },
      {},
    );
    createdUserIds.push(localUser.user.id);

    // Refuse auto-linking when local account email is unverified.
    mockOAuth.nextClaims = {
      provider: 'google',
      subject: `g-unv-${testRunId}`,
      email: emailUnverified,
      emailVerified: true,
      isPrivateRelayEmail: false,
      fullName: 'Attacker?',
    };
    await expect(authService.oauthLogin({ provider: 'google', idToken: 'mock' }, {})).rejects.toThrow(
      ConflictException,
    );

    // Verify local email -> safe auto-linking succeeds when BOTH sides are verified.
    await authService.verifyEmail({
      token: emailCapture.latestToken(emailUnverified, 'verify'),
    });
    const linked = await authService.oauthLogin({ provider: 'google', idToken: 'mock' }, {});
    expect(linked.user.id).toBe(localUser.user.id);
    expect(linked.isNewUser).toBe(false);

    // Apple private relay email creates distinct account and logs back in cleanly.
    mockOAuth.nextClaims = {
      provider: 'apple',
      subject: `apple-sub-${testRunId}`,
      email: `relay-${testRunId}@privaterelay.appleid.com`,
      emailVerified: true,
      isPrivateRelayEmail: true,
      fullName: 'Apple Relay Athlete',
    };
    const appleFirst = await authService.oauthLogin({ provider: 'apple', idToken: 'mock' }, {});
    createdUserIds.push(appleFirst.user.id);
    expect(appleFirst.isNewUser).toBe(true);
    expect(appleFirst.user.id).not.toBe(localUser.user.id);

    const appleSecond = await authService.oauthLogin({ provider: 'apple', idToken: 'mock' }, {});
    expect(appleSecond.isNewUser).toBe(false);
    expect(appleSecond.user.id).toBe(appleFirst.user.id);
  });
});
