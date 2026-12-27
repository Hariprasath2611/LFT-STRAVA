import type { OAuthProvider } from '@lft-strava/shared';
import { FirebaseAuthServiceError } from './firebaseErrors';

export interface FirebaseOAuthCredentialInput {
  provider: OAuthProvider;
  idToken: string;
  accessToken?: string;
  rawNonce?: string;
}

export interface FirebaseMobileOAuthAdapter {
  readonly provider: OAuthProvider;
  readonly isConfigured: boolean;
  signIn(): Promise<FirebaseOAuthCredentialInput>;
}

/**
 * Expo Go / unconfigured Google OAuth boundary.
 * Replace once Google OAuth client IDs + redirect URIs are configured in Firebase Console.
 */
export const unconfiguredGoogleFirebaseOAuthAdapter: FirebaseMobileOAuthAdapter = {
  provider: 'google',
  isConfigured: false,
  async signIn(): Promise<FirebaseOAuthCredentialInput> {
    throw new FirebaseAuthServiceError(
      'PROVIDER_NOT_CONFIGURED',
      'Google Sign-In is not configured yet. Enable Google in Firebase Console and configure Expo OAuth client IDs.',
    );
  },
};

/**
 * Expo Go / unconfigured Apple OAuth boundary.
 * Replace once Apple Developer Services ID + Firebase Apple provider are configured.
 */
export const unconfiguredAppleFirebaseOAuthAdapter: FirebaseMobileOAuthAdapter = {
  provider: 'apple',
  isConfigured: false,
  async signIn(): Promise<FirebaseOAuthCredentialInput> {
    throw new FirebaseAuthServiceError(
      'PROVIDER_NOT_CONFIGURED',
      'Apple Sign-In is not configured yet. Enable Apple in Firebase Console and configure the Apple Services ID.',
    );
  },
};
