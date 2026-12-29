import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import type { ApiEnvConfig } from '../../../config/env';
import { AppLoggerService } from '../../../logger/app-logger.service';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  signInProvider: string | null;
  audience: string;
  issuer: string;
}

export interface FirebaseTokenVerifier {
  isConfigured(): boolean;
  checkRevokedPolicy(): boolean;
  verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken>;
  revokeRefreshTokens(uid: string): Promise<void>;
  deleteFirebaseUser(uid: string): Promise<void>;
}

export const FIREBASE_TOKEN_VERIFIER = Symbol('FIREBASE_TOKEN_VERIFIER');

function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

/**
 * Centralized singleton Firebase Admin SDK wrapper.
 * - Initializes Firebase Admin exactly once (`getApps()` guard).
 * - Never logs service-account private keys or raw ID tokens.
 * - Rejects invalid, malformed, expired, revoked, wrong-audience, and disabled tokens.
 */
@Injectable()
export class FirebaseAdminService implements FirebaseTokenVerifier {
  private readonly projectId: string;
  private readonly serviceAccountJson: string;
  private readonly credentialsPath: string;
  private readonly emulatorHost: string;
  private readonly checkRevoked: boolean;
  private app: App | null = null;
  private auth: Auth | null = null;
  private initAttempted = false;
  private configured = false;

  constructor(
    config: ConfigService<ApiEnvConfig, true>,
    private readonly logger: AppLoggerService,
  ) {
    this.projectId = config.get('FIREBASE_PROJECT_ID', { infer: true }).trim();
    this.serviceAccountJson = config.get('FIREBASE_SERVICE_ACCOUNT_JSON', { infer: true }).trim();
    this.credentialsPath = (config.get('GOOGLE_APPLICATION_CREDENTIALS', { infer: true }) ?? '').trim();
    this.emulatorHost = config.get('FIREBASE_AUTH_EMULATOR_HOST', { infer: true }).trim();
    this.checkRevoked = config.get('FIREBASE_CHECK_REVOKED', { infer: true });

    this.ensureInitialized();
  }

  isConfigured(): boolean {
    return this.configured;
  }

  checkRevokedPolicy(): boolean {
    return this.checkRevoked;
  }

  private ensureInitialized(): void {
    if (this.initAttempted) {
      return;
    }
    this.initAttempted = true;

    const existing = getApps();
    if (existing.length > 0) {
      this.app = existing[0]!;
      this.auth = getAuth(this.app);
      this.configured = true;
      return;
    }

    if (this.emulatorHost && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = this.emulatorHost;
    }

    if (this.credentialsPath && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      process.env.GOOGLE_APPLICATION_CREDENTIALS = this.credentialsPath;
    }

    const hasEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST || this.emulatorHost);
    const hasAdcPath = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || this.credentialsPath);

    if (!this.serviceAccountJson && !hasAdcPath && !hasEmulator) {
      this.logger.warn(
        'Firebase Admin SDK credentials not configured; protected endpoints will return 503 until configured.',
        'FirebaseAdminService',
      );
      return;
    }

    try {
      if (this.serviceAccountJson) {
        const parsed = JSON.parse(this.serviceAccountJson) as ServiceAccount;
        const resolvedProjectId = this.projectId || parsed.projectId;
        this.app = initializeApp({
          credential: cert(parsed),
          ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        });
      } else if (hasEmulator) {
        this.app = initializeApp({
          projectId: this.projectId || 'demo-lft-strava',
        });
      } else {
        this.app = initializeApp({
          credential: applicationDefault(),
          ...(this.projectId ? { projectId: this.projectId } : {}),
        });
      }

      this.auth = getAuth(this.app);
      this.configured = true;
      this.logger.info(
        'Firebase Admin SDK initialized',
        {
          projectIdConfigured: Boolean(this.projectId),
          emulatorMode: hasEmulator,
          checkRevoked: this.checkRevoked,
        },
        'FirebaseAdminService',
      );
    } catch {
      // Never log raw JSON/private key material from failed credential parsing.
      this.configured = false;
      this.logger.error(
        'Firebase Admin SDK initialization failed; verify credential configuration.',
        undefined,
        'FirebaseAdminService',
      );
    }
  }

  private getAuthOrThrow(): Auth {
    if (!this.configured || !this.auth) {
      throw new ServiceUnavailableException(
        'Firebase Admin SDK is not configured on this server.',
      );
    }
    return this.auth;
  }

  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
    const auth = this.getAuthOrThrow();
    if (!idToken || idToken.split('.').length !== 3) {
      throw new UnauthorizedException('Malformed authentication token.');
    }

    try {
      const decoded = await auth.verifyIdToken(idToken, this.checkRevoked);
      if (this.projectId) {
        if (decoded.aud !== this.projectId) {
          throw new UnauthorizedException('Token project audience mismatch.');
        }
        const expectedIssuer = `https://securetoken.google.com/${this.projectId}`;
        if (decoded.iss !== expectedIssuer) {
          throw new UnauthorizedException('Token issuer mismatch.');
        }
      }

      return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: Boolean(decoded.email_verified),
        displayName:
          typeof decoded.name === 'string' && decoded.name.trim()
            ? decoded.name.trim()
            : null,
        signInProvider: decoded.firebase?.sign_in_provider ?? null,
        audience: decoded.aud,
        issuer: decoded.iss,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ServiceUnavailableException) {
        throw error;
      }
      const code = extractFirebaseErrorCode(error);
      if (code === 'auth/id-token-revoked') {
        throw new UnauthorizedException('Authentication token has been revoked.');
      }
      if (code === 'auth/id-token-expired') {
        throw new UnauthorizedException('Authentication token has expired.');
      }
      if (code === 'auth/user-disabled') {
        throw new UnauthorizedException('This account has been disabled.');
      }
      throw new UnauthorizedException('Invalid authentication token.');
    }
  }

  async revokeRefreshTokens(uid: string): Promise<void> {
    if (!this.configured || !this.auth) {
      return;
    }
    try {
      await this.auth.revokeRefreshTokens(uid);
    } catch {
      this.logger.warn(
        'Failed to revoke Firebase refresh tokens during logout',
        'FirebaseAdminService',
      );
    }
  }

  async deleteFirebaseUser(uid: string): Promise<void> {
    const auth = this.getAuthOrThrow();
    await auth.deleteUser(uid);
  }
}
