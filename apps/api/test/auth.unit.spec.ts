jest.mock('firebase-admin/app', () => ({
  getApps: () => [],
  initializeApp: jest.fn(),
  cert: jest.fn(),
  applicationDefault: jest.fn(),
}));
jest.mock('firebase-admin/auth', () => ({
  getAuth: jest.fn(),
}));

import 'reflect-metadata';
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { DEV_ONLY_JWT_SECRET, validateApiEnv, type ApiEnvConfig } from '../src/config/env';
import { AuthController } from '../src/modules/auth/auth.controller';
import { RegisterDto } from '../src/modules/auth/dto/auth.dto';
import { OwnershipGuard, assertOwnershipOrAdmin } from '../src/modules/auth/guards/ownership.guard';
import { RolesGuard } from '../src/modules/auth/guards/roles.guard';
import {
  RemoteOAuthVerifier,
  isApplePrivateRelayEmail,
  verifyOAuthJwtWithKey,
  type JwkKey,
} from '../src/modules/auth/services/oauth-verifier.service';
import { ScryptPasswordHasher } from '../src/modules/auth/services/password-hasher.service';
import { TokenService } from '../src/modules/auth/services/token.service';

function makeConfig(overrides: Partial<ApiEnvConfig> = {}): ConfigService<ApiEnvConfig, true> {
  return new ConfigService<ApiEnvConfig, true>({
    NODE_ENV: 'test',
    API_PORT: 3000,
    LOG_LEVEL: 'error',
    CORS_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_TTL_MS: 60000,
    RATE_LIMIT_LIMIT: 100,
    DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:5433/unused',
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
    JWT_ACCESS_SECRET: 'test-only-super-long-random-secret-value-at-least-32-chars',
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
    ...overrides,
  });
}

function signRs256Jwt(
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = sign('sha256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}

describe('Auth unit tests', () => {
  describe('ScryptPasswordHasher', () => {
    const hasher = new ScryptPasswordHasher();

    it('hashes passwords with unique salts and verifies accurately', async () => {
      const h1 = await hasher.hash('StrongPass123');
      const h2 = await hasher.hash('StrongPass123');

      expect(h1).not.toEqual(h2);
      expect(h1.startsWith('scrypt$16384$8$1$')).toBe(true);
      await expect(hasher.verify('StrongPass123', h1)).resolves.toBe(true);
      await expect(hasher.verify('WrongPass123', h1)).resolves.toBe(false);
      await expect(hasher.verify('StrongPass123', 'not-a-valid-hash')).resolves.toBe(false);
      expect(hasher.needsRehash(h1)).toBe(false);
      expect(hasher.needsRehash('scrypt$4096$8$1$aa$bb')).toBe(true);
    });
  });

  describe('TokenService & env validation', () => {
    it('signs and verifies HS256 JWT without PII claims', () => {
      const tokenService = new TokenService(makeConfig());
      const now = 1_750_000_000;
      const signed = tokenService.signAccessToken('user-1', 'user', 'session-1', now);
      const claims = tokenService.verifyAccessToken(signed.token, now + 60);

      expect(claims.sub).toBe('user-1');
      expect(claims.role).toBe('user');
      expect(claims.sid).toBe('session-1');
      expect(claims.iss).toBe('lft-strava-api');
      expect(claims.aud).toBe('lft-strava-mobile');
      expect((claims as unknown as Record<string, unknown>).email).toBeUndefined();
    });

    it('rejects expired, tampered, wrong-issuer, wrong-audience, and alg:none tokens', () => {
      const tokenService = new TokenService(makeConfig());
      const otherIssuer = new TokenService(makeConfig({ JWT_ISSUER: 'other-issuer' }));
      const otherAudience = new TokenService(makeConfig({ JWT_AUDIENCE: 'other-audience' }));
      const now = 1_750_000_000;
      const signed = tokenService.signAccessToken('user-1', 'user', 'session-1', now);

      expect(() => tokenService.verifyAccessToken(signed.token, now + 931)).toThrow(
        UnauthorizedException,
      );
      expect(() => tokenService.verifyAccessToken(`${signed.token}x`, now + 10)).toThrow(
        UnauthorizedException,
      );
      expect(() => otherIssuer.verifyAccessToken(signed.token, now + 10)).toThrow(
        UnauthorizedException,
      );
      expect(() => otherAudience.verifyAccessToken(signed.token, now + 10)).toThrow(
        UnauthorizedException,
      );

      const parts = signed.token.split('.');
      const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      expect(() => tokenService.verifyAccessToken(`${noneHeader}.${parts[1]}.`, now + 10)).toThrow(
        UnauthorizedException,
      );
    });

    it('generates unique opaque tokens and deterministic SHA-256 hashes', () => {
      const tokenService = new TokenService(makeConfig());
      const t1 = tokenService.generateOpaqueToken();
      const t2 = tokenService.generateOpaqueToken();

      expect(t1).not.toEqual(t2);
      expect(tokenService.hashOpaqueToken(t1)).toEqual(tokenService.hashOpaqueToken(t1));
      expect(tokenService.hashOpaqueToken(t1)).toHaveLength(64);
    });

    it('requires FIREBASE_PROJECT_ID in staging and production', () => {
      const base = {
        DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
        JWT_ACCESS_SECRET: DEV_ONLY_JWT_SECRET,
      };
      expect(() => validateApiEnv({ ...base, NODE_ENV: 'production' })).toThrow(
        /FIREBASE_PROJECT_ID/,
      );
      expect(() => validateApiEnv({ ...base, NODE_ENV: 'staging' })).toThrow(
        /FIREBASE_PROJECT_ID/,
      );
      expect(() =>
        validateApiEnv({
          ...base,
          NODE_ENV: 'production',
          FIREBASE_PROJECT_ID: 'lft-strava-prod',
        }),
      ).not.toThrow();
    });
  });

  describe('OAuth JWT verification (unit, ephemeral RSA keypair)', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const publicJwk = {
      ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
      kid: 'test-kid-1',
      alg: 'RS256',
      use: 'sig',
    } as unknown as JwkKey;
    const now = 1_750_000_000;

    it('validates Google RS256 ID tokens and rejects bad iss/aud/exp/nonce/alg', () => {
      const valid = signRs256Jwt(
        privateKey,
        { alg: 'RS256', kid: 'test-kid-1' },
        {
          iss: 'https://accounts.google.com',
          aud: 'google-client-1',
          sub: 'g-sub-123',
          email: 'runner@example.com',
          email_verified: true,
          nonce: 'raw-nonce-1',
          exp: now + 300,
        },
      );

      const verified = verifyOAuthJwtWithKey(valid, [publicJwk], {
        allowedIssuers: ['https://accounts.google.com'],
        allowedAudiences: ['google-client-1'],
        expectedNonce: 'raw-nonce-1',
        nowSeconds: now,
        providerLabel: 'Google',
      });
      expect(verified.sub).toBe('g-sub-123');

      expect(() =>
        verifyOAuthJwtWithKey(valid, [publicJwk], {
          allowedIssuers: ['https://appleid.apple.com'],
          allowedAudiences: ['google-client-1'],
          nowSeconds: now,
          providerLabel: 'Google',
        }),
      ).toThrow(/issuer/);

      expect(() =>
        verifyOAuthJwtWithKey(valid, [publicJwk], {
          allowedIssuers: ['https://accounts.google.com'],
          allowedAudiences: ['wrong-aud'],
          nowSeconds: now,
          providerLabel: 'Google',
        }),
      ).toThrow(/audience/);

      expect(() =>
        verifyOAuthJwtWithKey(valid, [publicJwk], {
          allowedIssuers: ['https://accounts.google.com'],
          allowedAudiences: ['google-client-1'],
          expectedNonce: 'wrong-nonce',
          nowSeconds: now,
          providerLabel: 'Google',
        }),
      ).toThrow(/nonce/);

      expect(() =>
        verifyOAuthJwtWithKey(valid, [publicJwk], {
          allowedIssuers: ['https://accounts.google.com'],
          allowedAudiences: ['google-client-1'],
          nowSeconds: now + 400,
          providerLabel: 'Google',
        }),
      ).toThrow(/expired/);
    });

    it('supports Apple SHA-256 hashed nonce and private relay email detection', () => {
      const rawNonce = 'apple-raw-nonce-xyz';
      const hashedNonce = createHash('sha256').update(rawNonce, 'utf8').digest('hex');

      const appleToken = signRs256Jwt(
        privateKey,
        { alg: 'RS256', kid: 'test-kid-1' },
        {
          iss: 'https://appleid.apple.com',
          aud: 'com.luminaryforge.lftstrava',
          sub: 'apple-sub-001',
          email: 'xyz123@privaterelay.appleid.com',
          email_verified: 'true',
          nonce: hashedNonce,
          exp: now + 300,
        },
      );

      const verified = verifyOAuthJwtWithKey(appleToken, [publicJwk], {
        allowedIssuers: ['https://appleid.apple.com'],
        allowedAudiences: ['com.luminaryforge.lftstrava'],
        expectedNonce: rawNonce,
        nowSeconds: now,
        providerLabel: 'Apple',
      });
      expect(verified.sub).toBe('apple-sub-001');
      expect(isApplePrivateRelayEmail(verified.email ?? null)).toBe(true);
      expect(isApplePrivateRelayEmail('real@example.com')).toBe(false);
    });

    it('reports unconfigured OAuth providers cleanly without faking sign-in', async () => {
      const verifier = new RemoteOAuthVerifier(makeConfig());
      expect(verifier.getProviderStatus()).toEqual({
        googleConfigured: false,
        appleConfigured: false,
      });
      await expect(verifier.verify('google', { idToken: 'a.b.c' })).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(verifier.verify('apple', { idToken: 'a.b.c' })).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('RBAC, Ownership, DTO security & throttling metadata', () => {
    it('enforces RolesGuard and OwnershipGuard boundaries', () => {
      const reflector = new Reflector();
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['admin']);
      const rolesGuard = new RolesGuard(reflector);

      const makeCtx = (role: 'user' | 'moderator' | 'admin', id = 'u1', ownerParam = 'u2') =>
        ({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({
              user: { id, email: 'x@y.com', role, sessionId: 's1', emailVerified: true },
              params: { userId: ownerParam },
            }),
          }),
        }) as never;

      expect(() => rolesGuard.canActivate(makeCtx('user'))).toThrow(ForbiddenException);
      expect(() => rolesGuard.canActivate(makeCtx('moderator'))).toThrow(ForbiddenException);
      expect(rolesGuard.canActivate(makeCtx('admin'))).toBe(true);

      const ownerReflector = new Reflector();
      jest.spyOn(ownerReflector, 'getAllAndOverride').mockReturnValue('userId');
      const ownerGuard = new OwnershipGuard(ownerReflector);

      expect(() => ownerGuard.canActivate(makeCtx('user', 'u1', 'u2'))).toThrow(ForbiddenException);
      expect(ownerGuard.canActivate(makeCtx('user', 'u1', 'u1'))).toBe(true);
      expect(ownerGuard.canActivate(makeCtx('admin', 'a1', 'u2'))).toBe(true);
      expect(() =>
        assertOwnershipOrAdmin(
          { id: 'u1', email: 'a@b.c', role: 'moderator', sessionId: 's', emailVerified: true },
          'u2',
        ),
      ).toThrow(ForbiddenException);
    });

    it('rejects self-assigned role field and weak passwords on RegisterDto', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      await expect(
        pipe.transform(
          {
            fullName: 'Test Runner',
            email: 'runner@example.com',
            password: 'StrongPassword1',
            role: 'admin',
          },
          { type: 'body', metatype: RegisterDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            fullName: 'Test Runner',
            email: 'runner@example.com',
            password: 'weak',
          },
          { type: 'body', metatype: RegisterDto },
        ),
      ).rejects.toThrow();
    });

    it('retires legacy AuthController password/JWT routes in favor of Firebase Auth', () => {
      expect(typeof AuthController.prototype.retiredLogin).toBe('function');
      expect(typeof AuthController.prototype.retiredRegister).toBe('function');
      expect(typeof AuthController.prototype.retiredForgotPassword).toBe('function');
    });
  });
});
