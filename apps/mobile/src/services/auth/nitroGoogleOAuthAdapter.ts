import { Platform } from 'react-native';
import { FirebaseAuthServiceError } from './firebaseErrors';
import type {
  FirebaseMobileOAuthAdapter,
  FirebaseOAuthCredentialInput,
} from './firebaseOAuthAdapters';

interface NitroGoogleSignInConfig {
  webClientId: string;
  iosClientId?: string;
}

export function getGoogleOAuthEnvConfig(): {
  webClientId: string;
  androidClientId: string;
  iosClientId: string;
  iosUrlScheme: string;
} {
  return {
    webClientId: String(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim(),
    androidClientId: String(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '').trim(),
    iosClientId: String(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '').trim(),
    iosUrlScheme: String(process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME ?? '').trim(),
  };
}

interface NitroGoogleModuleShape {
  GoogleOneTapSignIn: {
    configure(params: NitroGoogleSignInConfig): void;
    checkPlayServices(showErrorResolutionDialog?: boolean): Promise<void>;
    presentExplicitSignIn(): Promise<{
      type: string;
      data?: { idToken?: string | null } | null;
    }>;
    signOut(): Promise<void>;
  };
  statusCodes: {
    SIGN_IN_CANCELLED: string;
    PLAY_SERVICES_NOT_AVAILABLE: string;
    DEVELOPER_ERROR: string;
    IN_PROGRESS: string;
  };
  isCancelledResponse(response: { type: string }): boolean;
  isSuccessResponse(response: { type: string; data?: { idToken?: string | null } | null }): boolean;
  isErrorWithCode(error: unknown): error is { code: string; message: string };
}

function loadNitroGoogleModule(): NitroGoogleModuleShape | null {
  try {
    // Lazy require keeps Expo Go and Jest from crashing when the native Nitro module isn't linked.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-nitro-google-signin') as NitroGoogleModuleShape;
    return mod?.GoogleOneTapSignIn ? mod : null;
  } catch {
    return null;
  }
}

export function createNitroGoogleOAuthAdapter(
  options: {
    webClientId?: string;
    iosClientId?: string;
    moduleLoader?: () => NitroGoogleModuleShape | null;
  } = {},
): FirebaseMobileOAuthAdapter & { signOutNative(): Promise<void> } {
  const env = getGoogleOAuthEnvConfig();
  const webClientId = (options.webClientId ?? env.webClientId).trim();
  const iosClientId = (options.iosClientId ?? env.iosClientId).trim() || undefined;
  const loadMod = options.moduleLoader ?? loadNitroGoogleModule;

  let configured = false;

  const isConfigured = Boolean(webClientId);

  return {
    provider: 'google',
    isConfigured,

    async signIn(): Promise<FirebaseOAuthCredentialInput> {
      if (!webClientId) {
        throw new FirebaseAuthServiceError(
          'PROVIDER_NOT_CONFIGURED',
          'Google Sign-In requires EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in apps/mobile/.env.',
        );
      }

      const mod = loadMod();
      if (!mod) {
        throw new FirebaseAuthServiceError(
          'PROVIDER_NOT_CONFIGURED',
          'Native Google Sign-In requires an Expo development build (not Expo Go).',
        );
      }

      try {
        if (!configured) {
          mod.GoogleOneTapSignIn.configure({
            webClientId,
            ...(Platform.OS === 'ios' && iosClientId ? { iosClientId } : {}),
          });
          configured = true;
        }

        if (Platform.OS === 'android') {
          await mod.GoogleOneTapSignIn.checkPlayServices(true);
        }

        const response = await mod.GoogleOneTapSignIn.presentExplicitSignIn();
        if (mod.isCancelledResponse(response)) {
          throw new FirebaseAuthServiceError('OAUTH_CANCELLED', 'Google Sign-In was cancelled.');
        }

        if (!mod.isSuccessResponse(response)) {
          throw new FirebaseAuthServiceError(
            'UNKNOWN',
            'No Google account credential was selected.',
          );
        }

        const idToken = response.data?.idToken?.trim();
        if (!idToken) {
          throw new FirebaseAuthServiceError(
            'MISSING_ID_TOKEN',
            'Google did not return an ID token. Verify EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is the Web OAuth client ID.',
          );
        }

        // Never log idToken.
        return {
          provider: 'google',
          idToken,
        };
      } catch (error) {
        if (error instanceof FirebaseAuthServiceError) {
          throw error;
        }
        if (mod.isErrorWithCode(error)) {
          if (error.code === mod.statusCodes.SIGN_IN_CANCELLED) {
            throw new FirebaseAuthServiceError('OAUTH_CANCELLED', 'Google Sign-In was cancelled.');
          }
          if (error.code === mod.statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
            throw new FirebaseAuthServiceError(
              'PLAY_SERVICES_UNAVAILABLE',
              'Google Play Services is unavailable or outdated on this device.',
            );
          }
          if (error.code === mod.statusCodes.DEVELOPER_ERROR) {
            throw new FirebaseAuthServiceError(
              'DEVELOPER_ERROR',
              'Google OAuth configuration mismatch. Verify Android package, SHA-1 fingerprint, and Web Client ID.',
            );
          }
        }
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('network')) {
          throw new FirebaseAuthServiceError(
            'NETWORK_ERROR',
            'Network error during Google Sign-In. Check your connection and try again.',
          );
        }
        throw new FirebaseAuthServiceError(
          'UNKNOWN',
          'Google Sign-In failed. Please try again.',
        );
      }
    },

    async signOutNative(): Promise<void> {
      const mod = loadMod();
      if (!mod || !configured) {
        return;
      }
      try {
        await mod.GoogleOneTapSignIn.signOut();
      } catch {
        // Ignore native Google sign-out errors so Firebase sign-out always completes.
      }
    },
  };
}
