import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createPublicKey,
  timingSafeEqual,
  verify as cryptoVerify,
  type JsonWebKey,
} from 'node:crypto';
import type { OAuthProvider } from '@lft-strava/shared';
import type { ApiEnvConfig } from '../../../config/env';

export interface OAuthVerifyInput {
  idToken?: string;
  authorizationCode?: string;
  codeVerifier?: string;
  redirectUri?: string;
  nonce?: string;
  fullName?: string;
}

export interface OAuthIdentityClaims {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  isPrivateRelayEmail: boolean;
  fullName: string | null;
}

export interface JwkKey {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
}

interface JwksResponse {
  keys?: JwkKey[];
}

export interface JwtVerificationOptions {
  allowedIssuers: readonly string[];
  allowedAudiences: readonly string[];
  expectedNonce?: string;
  nowSeconds?: number;
  providerLabel: string;
}

export interface VerifiedJwtPayload {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
}

const CLOCK_SKEW_SECONDS = 60;
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
const ALLOWED_ASYMMETRIC_ALGS = new Set(['RS256', 'ES256']);

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function constantTimeEqualsString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function matchesExpectedNonce(claimNonce: string | undefined, expectedRawNonce: string): boolean {
  if (!claimNonce) {
    return false;
  }
  if (constantTimeEqualsString(claimNonce, expectedRawNonce)) {
    return true;
  }
  // Apple Sign In hashes raw client nonce with SHA-256 hex inside the identity token.
  const hashedHex = createHash('sha256').update(expectedRawNonce, 'utf8').digest('hex');
  return constantTimeEqualsString(claimNonce.toLowerCase(), hashedHex.toLowerCase());
}

function parseEmailVerified(raw: boolean | string | undefined): boolean {
  return raw === true || raw === 'true';
}

export function isApplePrivateRelayEmail(email: string | null): boolean {
  if (!email) return false;
  return email.toLowerCase().endsWith('@privaterelay.appleid.com');
}

export function verifyOAuthJwtWithKey(
  token: string,
  keys: readonly JwkKey[],
  options: JwtVerificationOptions,
): VerifiedJwtPayload {
  const segments = token.split('.');
  if (segments.length !== 3) {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} ID token format.`);
  }

  const [headerPart, payloadPart, signaturePart] = segments as [string, string, string];
  let header: { alg?: string; kid?: string };
  try {
    header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
  } catch {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token header.`);
  }

  if (!header.alg || !ALLOWED_ASYMMETRIC_ALGS.has(header.alg)) {
    throw new UnauthorizedException(`Unsupported ${options.providerLabel} token algorithm.`);
  }

  const matchingKey = header.kid
    ? keys.find((key) => key.kid === header.kid)
    : keys.length === 1
      ? keys[0]
      : undefined;

  if (!matchingKey) {
    throw new UnauthorizedException(`Unable to match signing key for ${options.providerLabel} token.`);
  }

  let verified: boolean;
  try {
    const publicKey = createPublicKey({
      key: matchingKey as unknown as JsonWebKey,
      format: 'jwk',
    });
    const signingInput = Buffer.from(`${headerPart}.${payloadPart}`, 'utf8');
    const signature = Buffer.from(signaturePart, 'base64url');
    verified =
      header.alg === 'ES256'
        ? cryptoVerify('sha256', signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
        : cryptoVerify('sha256', signingInput, publicKey, signature);
  } catch {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token signature.`);
  }

  if (!verified) {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token signature.`);
  }

  let payload: VerifiedJwtPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as VerifiedJwtPayload;
  } catch {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token payload.`);
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!payload.iss || !options.allowedIssuers.includes(payload.iss)) {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token issuer.`);
  }

  const audiences = Array.isArray(payload.aud)
    ? payload.aud
    : typeof payload.aud === 'string'
      ? [payload.aud]
      : [];
  const hasAllowedAudience = audiences.some((aud) => options.allowedAudiences.includes(aud));
  if (!hasAllowedAudience) {
    throw new UnauthorizedException(`Invalid ${options.providerLabel} token audience.`);
  }

  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS <= nowSeconds) {
    throw new UnauthorizedException(`${options.providerLabel} token has expired.`);
  }
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw new UnauthorizedException(`${options.providerLabel} token is not yet valid.`);
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new UnauthorizedException(`${options.providerLabel} token missing subject.`);
  }
  if (options.expectedNonce && !matchesExpectedNonce(payload.nonce, options.expectedNonce)) {
    throw new UnauthorizedException(`${options.providerLabel} token nonce verification failed.`);
  }

  return payload;
}

class JwksClient {
  private readonly cache = new Map<string, { keys: JwkKey[]; fetchedAt: number }>();

  async getKeys(jwksUri: string, forceRefresh = false): Promise<JwkKey[]> {
    const cached = this.cache.get(jwksUri);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
      return cached.keys;
    }

    let response: Response;
    try {
      response = await fetch(jwksUri, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException('Unable to reach OAuth provider signing keys.');
    }

    if (!response.ok) {
      throw new ServiceUnavailableException('OAuth provider signing key endpoint returned an error.');
    }

    const body = (await response.json()) as JwksResponse;
    if (!Array.isArray(body.keys) || body.keys.length === 0) {
      throw new ServiceUnavailableException('OAuth provider returned an empty JWKS.');
    }

    this.cache.set(jwksUri, { keys: body.keys, fetchedAt: Date.now() });
    return body.keys;
  }
}

export interface OAuthVerifier {
  verify(provider: OAuthProvider, input: OAuthVerifyInput): Promise<OAuthIdentityClaims>;
  getProviderStatus(): { googleConfigured: boolean; appleConfigured: boolean };
}

export const OAUTH_VERIFIER = Symbol('OAUTH_VERIFIER');

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'] as const;
const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';

const APPLE_ISSUERS = ['https://appleid.apple.com'] as const;
const APPLE_JWKS_URI = 'https://appleid.apple.com/auth/keys';

@Injectable()
export class RemoteOAuthVerifier implements OAuthVerifier {
  private readonly googleClientIds: string[];
  private readonly googleClientSecret: string;
  private readonly appleClientIds: string[];
  private readonly appleTeamId: string;
  private readonly appleKeyId: string;
  private readonly applePrivateKey: string;
  private readonly jwksClient = new JwksClient();

  constructor(config: ConfigService<ApiEnvConfig, true>) {
    this.googleClientIds = parseCsv(config.get('GOOGLE_OAUTH_CLIENT_IDS', { infer: true }));
    this.googleClientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true });
    this.appleClientIds = parseCsv(config.get('APPLE_OAUTH_CLIENT_IDS', { infer: true }));
    this.appleTeamId = config.get('APPLE_OAUTH_TEAM_ID', { infer: true });
    this.appleKeyId = config.get('APPLE_OAUTH_KEY_ID', { infer: true });
    this.applePrivateKey = config.get('APPLE_OAUTH_PRIVATE_KEY', { infer: true });
  }

  getProviderStatus(): { googleConfigured: boolean; appleConfigured: boolean } {
    return {
      googleConfigured: this.googleClientIds.length > 0,
      appleConfigured: this.appleClientIds.length > 0,
    };
  }

  async verify(provider: OAuthProvider, input: OAuthVerifyInput): Promise<OAuthIdentityClaims> {
    if (provider === 'google') {
      return this.verifyGoogle(input);
    }
    return this.verifyApple(input);
  }

  private async verifyGoogle(input: OAuthVerifyInput): Promise<OAuthIdentityClaims> {
    if (this.googleClientIds.length === 0) {
      throw new ServiceUnavailableException(
        'Google OAuth is not configured on this server. Set GOOGLE_OAUTH_CLIENT_IDS.',
      );
    }

    let idToken = input.idToken;
    if (!idToken && input.authorizationCode) {
      idToken = await this.exchangeGoogleAuthorizationCode(input);
    }
    if (!idToken) {
      throw new BadRequestException('Google sign-in requires an idToken or authorizationCode.');
    }

    const payload = await this.verifyWithCachedJwks(idToken, GOOGLE_JWKS_URI, {
      allowedIssuers: GOOGLE_ISSUERS,
      allowedAudiences: this.googleClientIds,
      expectedNonce: input.nonce,
      providerLabel: 'Google',
    });

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : null;
    return {
      provider: 'google',
      subject: payload.sub!,
      email,
      emailVerified: parseEmailVerified(payload.email_verified),
      isPrivateRelayEmail: false,
      fullName: typeof payload.name === 'string' ? payload.name.trim() : input.fullName?.trim() || null,
    };
  }

  private async exchangeGoogleAuthorizationCode(input: OAuthVerifyInput): Promise<string> {
    if (!input.codeVerifier || !input.redirectUri) {
      throw new BadRequestException(
        'Google authorizationCode exchange requires PKCE codeVerifier and redirectUri.',
      );
    }

    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.authorizationCode!,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
      client_id: this.googleClientIds[0]!,
    });
    if (this.googleClientSecret) {
      params.set('client_secret', this.googleClientSecret);
    }

    let response: Response;
    try {
      response = await fetch(GOOGLE_TOKEN_URI, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException('Unable to reach Google token exchange endpoint.');
    }

    if (!response.ok) {
      throw new UnauthorizedException('Google authorization code exchange failed or expired.');
    }

    const body = (await response.json()) as { id_token?: string };
    if (!body.id_token) {
      throw new UnauthorizedException('Google token response did not include an id_token.');
    }
    return body.id_token;
  }

  private async verifyApple(input: OAuthVerifyInput): Promise<OAuthIdentityClaims> {
    if (this.appleClientIds.length === 0) {
      throw new ServiceUnavailableException(
        'Apple OAuth is not configured on this server. Set APPLE_OAUTH_CLIENT_IDS.',
      );
    }

    if (!input.idToken) {
      if (input.authorizationCode && (!this.appleTeamId || !this.appleKeyId || !this.applePrivateKey)) {
        throw new ServiceUnavailableException(
          'Apple authorizationCode exchange requires APPLE_OAUTH_TEAM_ID, APPLE_OAUTH_KEY_ID, and APPLE_OAUTH_PRIVATE_KEY.',
        );
      }
      throw new BadRequestException('Apple sign-in requires a verified identity idToken.');
    }

    const payload = await this.verifyWithCachedJwks(input.idToken, APPLE_JWKS_URI, {
      allowedIssuers: APPLE_ISSUERS,
      allowedAudiences: this.appleClientIds,
      expectedNonce: input.nonce,
      providerLabel: 'Apple',
    });

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : null;
    return {
      provider: 'apple',
      subject: payload.sub!,
      email,
      emailVerified: parseEmailVerified(payload.email_verified),
      isPrivateRelayEmail: isApplePrivateRelayEmail(email),
      // Apple only sends the user's name on the very first authorization via the native client payload.
      fullName: input.fullName?.trim() || null,
    };
  }

  private async verifyWithCachedJwks(
    token: string,
    jwksUri: string,
    options: JwtVerificationOptions,
  ): Promise<VerifiedJwtPayload> {
    const keys = await this.jwksClient.getKeys(jwksUri, false);
    try {
      return verifyOAuthJwtWithKey(token, keys, options);
    } catch (error) {
      if (
        error instanceof UnauthorizedException &&
        error.message.includes('Unable to match signing key')
      ) {
        const refreshedKeys = await this.jwksClient.getKeys(jwksUri, true);
        return verifyOAuthJwtWithKey(token, refreshedKeys, options);
      }
      throw error;
    }
  }
}
