import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IamRole } from '@lft-strava/shared';
import type { ApiEnvConfig } from '../../../config/env';

export type PersistedRole = Exclude<IamRole, 'guest'>;

export interface AccessTokenClaims {
  sub: string;
  role: PersistedRole;
  sid: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface SignedAccessToken {
  token: string;
  expiresInSeconds: number;
  claims: AccessTokenClaims;
}

const CLOCK_SKEW_SECONDS = 30;
const VALID_ROLES: ReadonlySet<string> = new Set(['user', 'moderator', 'admin']);

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

@Injectable()
export class TokenService {
  private readonly secret: Buffer;
  private readonly issuer: string;
  private readonly audience: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;

  constructor(config: ConfigService<ApiEnvConfig, true>) {
    const rawSecret = config.get('JWT_ACCESS_SECRET', { infer: true });
    if (!rawSecret || rawSecret.length < 32) {
      throw new Error('JWT_ACCESS_SECRET must be at least 32 characters long.');
    }
    this.secret = Buffer.from(rawSecret, 'utf8');
    this.issuer = config.get('JWT_ISSUER', { infer: true });
    this.audience = config.get('JWT_AUDIENCE', { infer: true });
    this.accessTtlSeconds = config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    this.refreshTtlDays = config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
  }

  getRefreshTokenTtlDays(): number {
    return this.refreshTtlDays;
  }

  getAccessTokenTtlSeconds(): number {
    return this.accessTtlSeconds;
  }

  signAccessToken(
    userId: string,
    role: PersistedRole,
    sessionId: string,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): SignedAccessToken {
    const header = { alg: 'HS256', typ: 'JWT' };
    const claims: AccessTokenClaims = {
      sub: userId,
      role,
      sid: sessionId,
      iss: this.issuer,
      aud: this.audience,
      iat: nowSeconds,
      exp: nowSeconds + this.accessTtlSeconds,
      jti: randomUUID(),
    };

    const headerPart = base64UrlEncode(JSON.stringify(header));
    const payloadPart = base64UrlEncode(JSON.stringify(claims));
    const signingInput = `${headerPart}.${payloadPart}`;
    const signature = createHmac('sha256', this.secret).update(signingInput).digest('base64url');

    return {
      token: `${signingInput}.${signature}`,
      expiresInSeconds: this.accessTtlSeconds,
      claims,
    };
  }

  verifyAccessToken(
    token: string,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): AccessTokenClaims {
    const segments = token.split('.');
    if (segments.length !== 3) {
      throw new UnauthorizedException('Invalid access token format.');
    }

    const [headerPart, payloadPart, signaturePart] = segments as [string, string, string];
    let header: { alg?: unknown; typ?: unknown };
    try {
      header = JSON.parse(base64UrlDecode(headerPart).toString('utf8')) as {
        alg?: unknown;
        typ?: unknown;
      };
    } catch {
      throw new UnauthorizedException('Invalid access token header.');
    }

    if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
      throw new UnauthorizedException('Unsupported access token algorithm.');
    }

    const signingInput = `${headerPart}.${payloadPart}`;
    const expectedSig = createHmac('sha256', this.secret).update(signingInput).digest();
    const providedSig = base64UrlDecode(signaturePart);
    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      throw new UnauthorizedException('Invalid access token signature.');
    }

    let claims: Partial<AccessTokenClaims>;
    try {
      claims = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as Partial<AccessTokenClaims>;
    } catch {
      throw new UnauthorizedException('Invalid access token payload.');
    }

    if (claims.iss !== this.issuer) {
      throw new UnauthorizedException('Invalid access token issuer.');
    }
    if (claims.aud !== this.audience) {
      throw new UnauthorizedException('Invalid access token audience.');
    }
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SECONDS <= nowSeconds) {
      throw new UnauthorizedException('Access token has expired.');
    }
    if (typeof claims.iat !== 'number' || claims.iat - CLOCK_SKEW_SECONDS > nowSeconds) {
      throw new UnauthorizedException('Access token issued-at time is invalid.');
    }
    if (typeof claims.sub !== 'string' || !claims.sub) {
      throw new UnauthorizedException('Access token missing subject.');
    }
    if (typeof claims.sid !== 'string' || !claims.sid) {
      throw new UnauthorizedException('Access token missing session identifier.');
    }
    if (typeof claims.role !== 'string' || !VALID_ROLES.has(claims.role)) {
      throw new UnauthorizedException('Access token contains invalid role.');
    }

    return claims as AccessTokenClaims;
  }

  generateOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashOpaqueToken(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }
}
