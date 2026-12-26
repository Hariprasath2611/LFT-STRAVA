import type { OAuthLoginRequest, OAuthProvider } from '@lft-strava/shared';

export class OAuthClientError extends Error {
  constructor(
    public readonly code: 'OAUTH_CANCELLED' | 'OAUTH_NOT_CONFIGURED' | 'OAUTH_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'OAuthClientError';
  }
}

export interface MobileOAuthAdapter {
  readonly provider: OAuthProvider;
  signIn(): Promise<OAuthLoginRequest>;
}

/**
 * Generates a URL-safe random string suitable for OAuth PKCE code_verifier or OIDC nonce.
 * Uses global crypto.getRandomValues when available in the runtime.
 */
export function generateRandomOAuthToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new OAuthClientError(
      'OAUTH_FAILED',
      'Secure random generator is unavailable in this runtime.',
    );
  }

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let result = '';
  for (const byte of bytes) {
    result += alphabet[byte % alphabet.length];
  }
  return result;
}

/**
 * Default Google OAuth adapter placeholder.
 * Real native Google Sign-In requires a custom Expo development build (`expo-dev-client`),
 * registered Android SHA-1 / iOS URL scheme, and configured developer-console client IDs.
 */
export const unconfiguredGoogleOAuthAdapter: MobileOAuthAdapter = {
  provider: 'google',
  async signIn(): Promise<OAuthLoginRequest> {
    throw new OAuthClientError(
      'OAUTH_NOT_CONFIGURED',
      'Google Sign-In requires configured OAuth client IDs and a native Expo development build. See AUTHENTICATION_IMPLEMENTATION.md.',
    );
  },
};

/**
 * Default Apple OAuth adapter placeholder.
 * Real Sign in with Apple requires iOS Capability configuration, Apple Developer Service/Bundle IDs,
 * and a native Expo development build (cannot be verified in Expo Go).
 */
export const unconfiguredAppleOAuthAdapter: MobileOAuthAdapter = {
  provider: 'apple',
  async signIn(): Promise<OAuthLoginRequest> {
    throw new OAuthClientError(
      'OAUTH_NOT_CONFIGURED',
      'Sign in with Apple requires Apple Developer credentials and a native Expo development build. See AUTHENTICATION_IMPLEMENTATION.md.',
    );
  },
};
