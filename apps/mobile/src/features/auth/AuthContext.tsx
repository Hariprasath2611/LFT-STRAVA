import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AuthProviderStatusResponse,
  AuthUserSummary,
  OAuthProvider,
} from '@lft-strava/shared';
import { getMobileEnv } from '../../config/env';
import { ApiClientError, AuthApiClient } from '../../services/api/authApi';
import {
  createFirebaseAuthService,
  type FirebaseAuthService,
  type FirebaseAuthUserSnapshot,
} from '../../services/auth/firebaseAuthService';
import { FirebaseAuthServiceError } from '../../services/auth/firebaseErrors';
import {
  unconfiguredAppleFirebaseOAuthAdapter,
  type FirebaseMobileOAuthAdapter,
} from '../../services/auth/firebaseOAuthAdapters';
import { createNitroGoogleOAuthAdapter } from '../../services/auth/nitroGoogleOAuthAdapter';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUserSummary | null;
  sessionId: string | null;
  emailVerified: boolean;
  firebaseConfigured: boolean;
  error: string | null;
  isBusy: boolean;
  providers: AuthProviderStatusResponse;
  clearError: () => void;
  getApiClient: () => AuthApiClient;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithOAuth: (provider: OAuthProvider) => Promise<void>;
  linkOAuthAccount: (provider: OAuthProvider) => Promise<void>;
  forgotPassword: (email: string) => Promise<string>;
  resendVerificationEmail: () => Promise<string>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toFallbackSummary(snapshot: FirebaseAuthUserSnapshot): AuthUserSummary {
  const email = snapshot.email ?? '';
  const fallbackName = snapshot.displayName?.trim() || email.split('@')[0] || 'Athlete';
  return {
    id: snapshot.uid,
    firebaseUid: snapshot.uid,
    email,
    emailVerified: snapshot.emailVerified,
    role: 'user',
    status: 'active',
    displayName: fallbackName,
    username: fallbackName.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_').slice(0, 28) || 'athlete',
    experienceLevel: 'new',
  };
}

function toUserMessage(error: unknown): string {
  if (error instanceof FirebaseAuthServiceError) {
    return error.message;
  }
  if (error instanceof ApiClientError) {
    if (error.details && error.details.length > 0) {
      return error.details.map((d) => d.issue).join(' ');
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}

export interface AuthProviderProps {
  children: React.ReactNode;
  firebaseAuthService?: FirebaseAuthService;
  googleAdapter?: FirebaseMobileOAuthAdapter;
  appleAdapter?: FirebaseMobileOAuthAdapter;
}

/**
 * Sole mobile authentication context powered by Firebase JavaScript SDK.
 * - Restores persistent auth state via Firebase `onAuthStateChanged`.
 * - Maps Firebase UID to internal PostgreSQL user summary via `/api/v1/auth/me`.
 * - Falls back safely offline so local SQLite workouts remain viewable and recordable.
 * - Never deletes local SQLite activity records on logout.
 */
export function AuthProvider({
  children,
  firebaseAuthService,
  googleAdapter,
  appleAdapter = unconfiguredAppleFirebaseOAuthAdapter,
}: AuthProviderProps): React.JSX.Element {
  const defaultGoogleAdapterRef = useRef<
    (FirebaseMobileOAuthAdapter & { signOutNative?: () => Promise<void> }) | null
  >(null);
  if (!defaultGoogleAdapterRef.current) {
    defaultGoogleAdapterRef.current = createNitroGoogleOAuthAdapter();
  }
  const resolvedGoogleAdapter = googleAdapter ?? defaultGoogleAdapterRef.current;
  const authServiceRef = useRef<FirebaseAuthService | null>(firebaseAuthService ?? null);
  if (!authServiceRef.current) {
    authServiceRef.current = createFirebaseAuthService();
  }
  const authService = authServiceRef.current;
  const firebaseConfigured = authService.isConfigured();

  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [providers, setProviders] = useState<AuthProviderStatusResponse>({
    provider: 'firebase',
    firebaseConfigured,
    emailPasswordEnabled: true,
    googleConfigured: resolvedGoogleAdapter.isConfigured,
    appleConfigured: appleAdapter.isConfigured,
  });

  const handleSessionRevoked = useCallback(() => {
    void authService.logout().catch(() => undefined);
    setUser(null);
    setSessionId(null);
    setStatus('unauthenticated');
    setError('Your session expired or was revoked. Please sign in again.');
  }, [authService]);

  const apiClientRef = useRef<AuthApiClient | null>(null);
  if (!apiClientRef.current) {
    apiClientRef.current = new AuthApiClient({
      baseUrl: getMobileEnv().apiBaseUrl,
      tokenProvider: authService,
      onSessionRevoked: handleSessionRevoked,
    });
  }

  const hydrateInternalUser = useCallback(async (snapshot: FirebaseAuthUserSnapshot) => {
    const api = apiClientRef.current!;
    try {
      const me = await api.getMe();
      setUser(me);
      setSessionId(snapshot.uid);
      setStatus('authenticated');
      setError(null);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        setSessionId(null);
        setStatus('unauthenticated');
        setError(toUserMessage(err));
        return;
      }
      // Preserve offline access when server is temporarily unreachable.
      setUser(toFallbackSummary(snapshot));
      setSessionId(snapshot.uid);
      setStatus('authenticated');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const api = apiClientRef.current!;

    void api
      .getProviders()
      .then((res) => {
        if (active) {
          setProviders({
            ...res,
            firebaseConfigured: firebaseConfigured && res.firebaseConfigured,
            googleConfigured: resolvedGoogleAdapter.isConfigured,
            appleConfigured: appleAdapter.isConfigured,
          });
        }
      })
      .catch(() => undefined);

    const unsubscribe = authService.subscribeAuthState((snapshot) => {
      if (!active) return;
      if (!snapshot) {
        setUser(null);
        setSessionId(null);
        setStatus('unauthenticated');
        return;
      }
      void hydrateInternalUser(snapshot);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [appleAdapter.isConfigured, authService, firebaseConfigured, hydrateInternalUser, resolvedGoogleAdapter.isConfigured]);

  const clearError = useCallback(() => setError(null), []);
  const getApiClient = useCallback((): AuthApiClient => apiClientRef.current!, []);
  const getIdToken = useCallback(
    (forceRefresh = false): Promise<string | null> => authService.getIdToken(forceRefresh),
    [authService],
  );

  const login = useCallback(
    async (email: string, password: string): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const snapshot = await authService.loginWithEmail(email, password);
        await hydrateInternalUser(snapshot);
      } catch (err) {
        setError(toUserMessage(err));
      } finally {
        setIsBusy(false);
      }
    },
    [authService, hydrateInternalUser],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const snapshot = await authService.registerWithEmail(fullName, email, password);
        await hydrateInternalUser(snapshot);
        if (fullName.trim()) {
          void apiClientRef.current!.syncProfile({ displayName: fullName.trim() }).catch(() => undefined);
        }
      } catch (err) {
        setError(toUserMessage(err));
      } finally {
        setIsBusy(false);
      }
    },
    [authService, hydrateInternalUser],
  );

  const loginWithOAuth = useCallback(
    async (provider: OAuthProvider): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const adapter = provider === 'google' ? resolvedGoogleAdapter : appleAdapter;
        const credentialInput = await adapter.signIn();
        const snapshot = await authService.loginWithOAuthCredential(credentialInput);
        await hydrateInternalUser(snapshot);
      } catch (err) {
        if (err instanceof FirebaseAuthServiceError && err.code === 'OAUTH_CANCELLED') {
          return;
        }
        setError(toUserMessage(err));
      } finally {
        setIsBusy(false);
      }
    },
    [appleAdapter, authService, hydrateInternalUser, resolvedGoogleAdapter],
  );

  const linkOAuthAccount = useCallback(
    async (provider: OAuthProvider): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const adapter = provider === 'google' ? resolvedGoogleAdapter : appleAdapter;
        const credentialInput = await adapter.signIn();
        const snapshot = await authService.linkOAuthCredential(credentialInput);
        await hydrateInternalUser(snapshot);
      } catch (err) {
        if (err instanceof FirebaseAuthServiceError && err.code === 'OAUTH_CANCELLED') {
          return;
        }
        setError(toUserMessage(err));
      } finally {
        setIsBusy(false);
      }
    },
    [appleAdapter, authService, hydrateInternalUser, resolvedGoogleAdapter],
  );

  const forgotPassword = useCallback(
    async (email: string): Promise<string> => {
      setIsBusy(true);
      setError(null);
      try {
        await authService.sendPasswordReset(email);
        return 'If an account exists for that email, a password reset link has been sent.';
      } catch (err) {
        setError(toUserMessage(err));
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [authService],
  );

  const resendVerificationEmail = useCallback(async (): Promise<string> => {
    setIsBusy(true);
    setError(null);
    try {
      await authService.sendVerificationEmail();
      return 'Verification email sent. Check your inbox.';
    } catch (err) {
      setError(toUserMessage(err));
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [authService]);

  const logout = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      // Revoke server-side refresh tokens when online; never delete local SQLite activities.
      await apiClientRef.current!.logout().catch(() => undefined);
      await authService.logout();
      if ('signOutNative' in resolvedGoogleAdapter && typeof resolvedGoogleAdapter.signOutNative === 'function') {
        await resolvedGoogleAdapter.signOutNative().catch(() => undefined);
      }
    } finally {
      setUser(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, [authService, resolvedGoogleAdapter]);

  const logoutAll = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await apiClientRef.current!.logoutAll().catch(() => undefined);
      await authService.logout();
    } finally {
      setUser(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, [authService]);

  const deleteAccount = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await apiClientRef.current!.deleteAccount();
      await authService.logout().catch(() => undefined);
      setUser(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
    } catch (err) {
      setError(toUserMessage(err));
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [authService]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionId,
      emailVerified: Boolean(user?.emailVerified),
      firebaseConfigured,
      error,
      isBusy,
      providers,
      clearError,
      getApiClient,
      getIdToken,
      login,
      register,
      loginWithOAuth,
      linkOAuthAccount,
      forgotPassword,
      resendVerificationEmail,
      logout,
      logoutAll,
      deleteAccount,
    }),
    [
      clearError,
      deleteAccount,
      error,
      firebaseConfigured,
      forgotPassword,
      getApiClient,
      getIdToken,
      isBusy,
      linkOAuthAccount,
      login,
      loginWithOAuth,
      logout,
      logoutAll,
      providers,
      register,
      resendVerificationEmail,
      sessionId,
      status,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
