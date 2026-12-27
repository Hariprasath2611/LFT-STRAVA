import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  linkWithCredential,
  OAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getFirebaseAppAndAuth } from '../../config/firebase';
import { FirebaseAuthServiceError, mapFirebaseAuthError } from './firebaseErrors';
import type { FirebaseOAuthCredentialInput } from './firebaseOAuthAdapters';
import type { FirebaseTokenProvider } from './firebaseTokenProvider';

export interface FirebaseAuthUserSnapshot {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

export interface FirebaseAuthService extends FirebaseTokenProvider {
  isConfigured(): boolean;
  getCurrentUser(): FirebaseAuthUserSnapshot | null;
  subscribeAuthState(callback: (user: FirebaseAuthUserSnapshot | null) => void): () => void;
  registerWithEmail(
    fullName: string,
    email: string,
    password: string,
  ): Promise<FirebaseAuthUserSnapshot>;
  loginWithEmail(email: string, password: string): Promise<FirebaseAuthUserSnapshot>;
  loginWithOAuthCredential(
    credential: FirebaseOAuthCredentialInput,
  ): Promise<FirebaseAuthUserSnapshot>;
  linkOAuthCredential(
    credential: FirebaseOAuthCredentialInput,
  ): Promise<FirebaseAuthUserSnapshot>;
  sendPasswordReset(email: string): Promise<void>;
  sendVerificationEmail(): Promise<void>;
  reloadCurrentUser(): Promise<FirebaseAuthUserSnapshot | null>;
  logout(): Promise<void>;
  deleteCurrentUser(): Promise<void>;
}

function toSnapshot(user: User | null): FirebaseAuthUserSnapshot | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
  };
}

/**
 * Production Firebase JavaScript SDK implementation (Expo Go compatible).
 * Never logs passwords, ID tokens, or refresh tokens.
 */
export function createFirebaseAuthService(): FirebaseAuthService {
  const requireAuth = () => {
    const instance = getFirebaseAppAndAuth();
    if (!instance) {
      throw new FirebaseAuthServiceError(
        'NOT_CONFIGURED',
        'Firebase Authentication is not configured. Set EXPO_PUBLIC_FIREBASE_* values in apps/mobile/.env.',
      );
    }
    return instance.auth;
  };

  return {
    isConfigured(): boolean {
      return getFirebaseAppAndAuth() !== null;
    },

    getCurrentUser(): FirebaseAuthUserSnapshot | null {
      const instance = getFirebaseAppAndAuth();
      return instance ? toSnapshot(instance.auth.currentUser) : null;
    },

    subscribeAuthState(callback: (user: FirebaseAuthUserSnapshot | null) => void): () => void {
      const instance = getFirebaseAppAndAuth();
      if (!instance) {
        callback(null);
        return () => undefined;
      }
      return onAuthStateChanged(instance.auth, (user) => {
        callback(toSnapshot(user));
      });
    },

    async getIdToken(forceRefresh = false): Promise<string | null> {
      const instance = getFirebaseAppAndAuth();
      const user = instance?.auth.currentUser;
      if (!user) {
        return null;
      }
      try {
        return await user.getIdToken(forceRefresh);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async registerWithEmail(
      fullName: string,
      email: string,
      password: string,
    ): Promise<FirebaseAuthUserSnapshot> {
      const auth = requireAuth();
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Verification email delivery failure must not prevent registration completion.
        }
        return toSnapshot(cred.user)!;
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async loginWithEmail(email: string, password: string): Promise<FirebaseAuthUserSnapshot> {
      const auth = requireAuth();
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        return toSnapshot(cred.user)!;
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async loginWithOAuthCredential(
      input: FirebaseOAuthCredentialInput,
    ): Promise<FirebaseAuthUserSnapshot> {
      const auth = requireAuth();
      try {
        const credential =
          input.provider === 'google'
            ? GoogleAuthProvider.credential(input.idToken, input.accessToken)
            : new OAuthProvider('apple.com').credential({
                idToken: input.idToken,
                rawNonce: input.rawNonce,
              });
        const cred = await signInWithCredential(auth, credential);
        return toSnapshot(cred.user)!;
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async linkOAuthCredential(
      input: FirebaseOAuthCredentialInput,
    ): Promise<FirebaseAuthUserSnapshot> {
      const auth = requireAuth();
      if (!auth.currentUser) {
        throw new FirebaseAuthServiceError(
          'INVALID_CREDENTIALS',
          'Sign in with your existing account before linking another provider.',
        );
      }
      try {
        const credential =
          input.provider === 'google'
            ? GoogleAuthProvider.credential(input.idToken, input.accessToken)
            : new OAuthProvider('apple.com').credential({
                idToken: input.idToken,
                rawNonce: input.rawNonce,
              });
        const cred = await linkWithCredential(auth.currentUser, credential);
        return toSnapshot(cred.user)!;
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async sendPasswordReset(email: string): Promise<void> {
      const auth = requireAuth();
      try {
        await sendPasswordResetEmail(auth, email.trim());
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async sendVerificationEmail(): Promise<void> {
      const auth = requireAuth();
      if (!auth.currentUser) {
        throw new FirebaseAuthServiceError('INVALID_CREDENTIALS', 'Sign in first to verify email.');
      }
      try {
        await sendEmailVerification(auth.currentUser);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async reloadCurrentUser(): Promise<FirebaseAuthUserSnapshot | null> {
      const auth = requireAuth();
      if (!auth.currentUser) {
        return null;
      }
      try {
        await reload(auth.currentUser);
        return toSnapshot(auth.currentUser);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async logout(): Promise<void> {
      const instance = getFirebaseAppAndAuth();
      if (!instance) return;
      try {
        await signOut(instance.auth);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },

    async deleteCurrentUser(): Promise<void> {
      const auth = requireAuth();
      if (!auth.currentUser) {
        return;
      }
      try {
        await deleteUser(auth.currentUser);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },
  };
}
