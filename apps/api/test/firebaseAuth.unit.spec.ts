jest.mock('firebase-admin/app', () => ({
  getApps: () => [],
  initializeApp: jest.fn(),
  cert: jest.fn(),
  applicationDefault: jest.fn(),
}));
jest.mock('firebase-admin/auth', () => ({
  getAuth: jest.fn(),
}));

import { GoneException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import {
  AuthController,
  hasValidGoogleOAuthClientIds,
} from '../src/modules/auth/auth.controller';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard';
import {
  FirebaseAdminService,
  type FirebaseTokenVerifier,
  type VerifiedFirebaseToken,
} from '../src/modules/auth/services/firebase-admin.service';
import type { FirebaseIdentityService } from '../src/modules/auth/services/firebase-identity.service';
import type { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { validateApiEnv } from '../src/config/env';
import { AppLoggerService } from '../src/logger/app-logger.service';

function makeExecutionContext(
  headers: Record<string, string | undefined>,
  isPublic = false,
): { ctx: ExecutionContext; request: { headers: Record<string, string | undefined>; user?: unknown } } {
  const request: { headers: Record<string, string | undefined>; user?: unknown } = { headers };
  const ctx = {
    getHandler: () => ({ isPublic }),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

describe('Firebase Auth backend guard & retired endpoint unit tests', () => {
  it('requires FIREBASE_PROJECT_ID in staging/production', () => {
    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
        FIREBASE_PROJECT_ID: '',
      }),
    ).toThrow(/FIREBASE_PROJECT_ID/);

    const ok = validateApiEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
      FIREBASE_PROJECT_ID: 'lft-strava-prod',
    });
    expect(ok.FIREBASE_CHECK_REVOKED).toBe(true);
  });

  it('accepts valid Firebase ID token, maps UID to internal user, and rejects missing/expired/revoked tokens', async () => {
    const validClaims: VerifiedFirebaseToken = {
      uid: 'fb-uid-123',
      email: 'athlete@lft.test',
      emailVerified: true,
      displayName: 'LFT Athlete',
      signInProvider: 'password',
      audience: 'lft-strava-test',
      issuer: 'https://securetoken.google.com/lft-strava-test',
    };

    const verifier: FirebaseTokenVerifier = {
      isConfigured: () => true,
      checkRevokedPolicy: () => true,
      verifyIdToken: async (token: string) => {
        if (token === 'valid.jwt.token') return validClaims;
        if (token === 'expired.jwt.token') throw new UnauthorizedException('Authentication token has expired.');
        if (token === 'revoked.jwt.token') throw new UnauthorizedException('Authentication token has been revoked.');
        throw new UnauthorizedException('Invalid authentication token.');
      },
      revokeRefreshTokens: async () => undefined,
      deleteFirebaseUser: async () => undefined,
    };

    const identityService = {
      resolveOrProvisionUser: async () => ({
        user: {
          id: 'internal-uuid-1',
          firebase_uid: 'fb-uid-123',
          email: 'athlete@lft.test',
          password_hash: null,
          email_verified_at: new Date(),
          role: 'user' as const,
          status: 'active' as const,
          display_name: 'LFT Athlete',
          username: 'lft_athlete',
          experience_level: 'new' as const,
          created_at: new Date(),
          updated_at: new Date(),
        },
        isNewUser: false,
      }),
    } as unknown as FirebaseIdentityService;

    const reflector = {
      getAllAndOverride: () => false,
    } as unknown as Reflector;

    const guard = new JwtAuthGuard(reflector, verifier, identityService);

    // Missing token -> 401
    await expect(guard.canActivate(makeExecutionContext({}).ctx)).rejects.toThrow(
      UnauthorizedException,
    );

    // Expired token -> 401
    await expect(
      guard.canActivate(makeExecutionContext({ authorization: 'Bearer expired.jwt.token' }).ctx),
    ).rejects.toThrow(/expired/i);

    // Revoked token -> 401
    await expect(
      guard.canActivate(makeExecutionContext({ authorization: 'Bearer revoked.jwt.token' }).ctx),
    ).rejects.toThrow(/revoked/i);

    // Wrong/invalid token -> 401
    await expect(
      guard.canActivate(makeExecutionContext({ authorization: 'Bearer bad.jwt.token' }).ctx),
    ).rejects.toThrow(UnauthorizedException);

    // Valid token -> maps internal users.id UUID
    const { ctx, request } = makeExecutionContext({ authorization: 'Bearer valid.jwt.token' });
    expect(await guard.canActivate(ctx)).toBe(true);
    expect(request.user).toMatchObject({
      id: 'internal-uuid-1',
      firebaseUid: 'fb-uid-123',
      role: 'user',
      emailVerified: true,
    });
  });

  it('retires legacy custom password/JWT endpoints with 410 Gone and reports Firebase provider status', () => {
    const verifier: FirebaseTokenVerifier = {
      isConfigured: () => false,
      checkRevokedPolicy: () => true,
      verifyIdToken: async () => {
        throw new UnauthorizedException();
      },
      revokeRefreshTokens: async () => undefined,
      deleteFirebaseUser: async () => undefined,
    };
    const makeConfig = (googleClientIds = '') =>
      ({
        get: (key: string) => (key === 'GOOGLE_OAUTH_CLIENT_IDS' ? googleClientIds : ''),
      }) as unknown as ConfigService<import('../src/config/env').ApiEnvConfig, true>;

    const controller = new AuthController(verifier, {} as AuthRepository, makeConfig(''));
    expect(controller.getProviders()).toEqual({
      provider: 'firebase',
      firebaseConfigured: false,
      emailPasswordEnabled: true,
      googleConfigured: false,
      appleConfigured: false,
    });

    // Valid client ID alone is NOT enough when Firebase Admin is unconfigured.
    const validClientId = '66569827658-q8kc6esb3d8r9q7nocam35cbvk7ed6rj.apps.googleusercontent.com';
    const partialController = new AuthController(
      verifier,
      {} as AuthRepository,
      makeConfig(validClientId),
    );
    expect(partialController.getProviders().googleConfigured).toBe(false);

    // Invalid/unrelated client ID string MUST report googleConfigured: false even when Firebase is configured.
    const configuredVerifier: FirebaseTokenVerifier = {
      ...verifier,
      isConfigured: () => true,
    };
    const invalidClientController = new AuthController(
      configuredVerifier,
      {} as AuthRepository,
      makeConfig('not-a-google-client-id'),
    );
    expect(invalidClientController.getProviders().googleConfigured).toBe(false);
    expect(hasValidGoogleOAuthClientIds('')).toBe(false);
    expect(hasValidGoogleOAuthClientIds('foo, bar')).toBe(false);

    // Truthful googleConfigured: true when BOTH Firebase Admin AND valid Google OAuth client ID exist (no value leaked).
    const googleReadyController = new AuthController(
      configuredVerifier,
      {} as AuthRepository,
      makeConfig(validClientId),
    );
    const providerPayload = googleReadyController.getProviders();
    expect(providerPayload).toEqual({
      provider: 'firebase',
      firebaseConfigured: true,
      emailPasswordEnabled: true,
      googleConfigured: true,
      appleConfigured: false,
    });
    expect(JSON.stringify(providerPayload)).not.toContain(validClientId);

    expect(() => controller.retiredRegister()).toThrow(GoneException);
    expect(() => controller.retiredLogin()).toThrow(GoneException);
    expect(() => controller.retiredOAuth()).toThrow(GoneException);
    expect(() => controller.retiredRefresh()).toThrow(GoneException);
    expect(() => controller.retiredResetPassword()).toThrow(GoneException);
    expect(() => controller.retiredChangePassword()).toThrow(GoneException);

    // Keep unused import sanity check
    expect(ConfigService).toBeDefined();
  });

  it('redacts tokens, passwords, authorization headers, and private keys in structured logs', () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const logger = new AppLoggerService();
      logger.info(
        'Sensitive test log',
        {
          idToken: 'secret-id-token',
          accessToken: 'secret-access-token',
          refreshToken: 'secret-refresh-token',
          authorization: 'Bearer secret',
          password: 'SuperSecretPassword1',
          privateKey: '-----BEGIN PRIVATE KEY-----',
          safeField: 'visible',
        },
        'SecurityTest',
      );
      expect(spy).toHaveBeenCalledTimes(1);
      const emitted = String(spy.mock.calls[0]?.[0] ?? '');
      expect(emitted).not.toContain('secret-id-token');
      expect(emitted).not.toContain('secret-access-token');
      expect(emitted).not.toContain('secret-refresh-token');
      expect(emitted).not.toContain('Bearer secret');
      expect(emitted).not.toContain('SuperSecretPassword1');
      expect(emitted).not.toContain('BEGIN PRIVATE KEY');
      expect(emitted).toContain('[REDACTED]');
      expect(emitted).toContain('visible');
    } finally {
      spy.mockRestore();
    }
  });

  it('initializes FirebaseAdminService when GOOGLE_APPLICATION_CREDENTIALS is supplied via ConfigService', () => {
    const prevCreds = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    try {
      const cfg = {
        get: (key: string) => {
          if (key === 'FIREBASE_PROJECT_ID') return 'lft-strava-test';
          if (key === 'FIREBASE_SERVICE_ACCOUNT_JSON') return '';
          if (key === 'GOOGLE_APPLICATION_CREDENTIALS') return 'C:\\secrets\\fake-admin.json';
          if (key === 'FIREBASE_AUTH_EMULATOR_HOST') return '';
          if (key === 'FIREBASE_CHECK_REVOKED') return true;
          return '';
        },
      } as unknown as ConfigService;
      const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLoggerService;
      const svc = new FirebaseAdminService(cfg as never, logger);
      expect(svc.isConfigured()).toBe(true);
      expect(process.env.GOOGLE_APPLICATION_CREDENTIALS).toBe('C:\\secrets\\fake-admin.json');
    } finally {
      if (prevCreds === undefined) {
        delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
      } else {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = prevCreds;
      }
    }
  });
});
