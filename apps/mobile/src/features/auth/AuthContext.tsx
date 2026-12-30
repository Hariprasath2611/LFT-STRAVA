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
import { defaultIdentityMappingStore, validateBackendIdentityResponse, type IdentityMappingStore, type IdentityResolutionStatus, type VerifiedIdentityMapping } from '../../services/auth/identityMappingStore';
import { executeAccountDeletion } from '../../services/auth/accountDeletion';
import { executeLogoutSequence } from '../../services/auth/accountSafety';
import { createNitroGoogleOAuthAdapter } from '../../services/auth/nitroGoogleOAuthAdapter';
import { purgeUserLocalData } from '../../services/storage/localAccountCleanup';
import { openLocalDatabase } from '../../services/storage/sqlite';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUserSummary | null;
  internalUserId: string | null;
  identityStatus: IdentityResolutionStatus;
  identityError: string | null;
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
  hasPasswordProvider: boolean;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateUserSummary: (patch: Partial<Pick<AuthUserSummary, 'displayName' | 'username' | 'experienceLevel'>>) => void;
  resendVerificationEmail: () => Promise<string>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toOfflineVerifiedSummary(
  snapshot: FirebaseAuthUserSnapshot,
  cached: VerifiedIdentityMapping,
): AuthUserSummary {
  const email = snapshot.email ?? cached.email ?? '';
  const fallbackName =
    cached.displayName?.trim() ||
    snapshot.displayName?.trim() ||
    email.split('@')[0] ||
    'Athlete';
  return {
    id: cached.internalUserId,
    firebaseUid: cached.firebaseUid,
    email,
    emailVerified: snapshot.emailVerified || cached.emailVerified,
    role: 'user',
    status: 'active',
    displayName: fallbackName,
    username:
      cached.username?.trim() ||
      fallbackName.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_').slice(0, 28) ||
      'athlete',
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
  identityStore?: IdentityMappingStore;
  onAccountDeleted?: (internalUserId: string) => Promise<void>;
}

/**
 * Sole mobile authentication context powered by Firebase JavaScript SDK.
 * - Restores persistent auth state via Firebase `onAuthStateChanged`.
 * - Maps Firebase UID strictly to verified internal PostgreSQL user UUID via `/api/v1/auth/me`.
 * - Caches only the verified mapping in SecureStore for offline restarts (never tokens).
 * - Never substitutes a raw Firebase UID as a local SQLite activity owner ID.
 * - Never deletes local SQLite activity records on logout.
 */
export function AuthProvider({
  children,
  firebaseAuthService,
  googleAdapter,
  appleAdapter = unconfiguredAppleFirebaseOAuthAdapter,
  identityStore = defaultIdentityMappingStore,
  onAccountDeleted,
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
  const [internalUserId, setInternalUserId] = useState<string | null>(null);
  const [identityStatus, setIdentityStatus] =
    useState<IdentityResolutionStatus>('unauthenticated');
  const [identityError, setIdentityError] = useState<string | null>(null);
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
    void identityStore.clear().catch(() => undefined);
    void authService.logout().catch(() => undefined);
    setUser(null);
    setInternalUserId(null);
    setIdentityStatus('unauthenticated');
    setIdentityError(null);
    setSessionId(null);
    setStatus('unauthenticated');
    setError('Your session expired or was revoked. Please sign in again.');
  }, [authService, identityStore]);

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
    setIdentityStatus((prev) => (prev === 'verified' ? prev : 'resolving'));
    try {
      const me = await api.getMe();
      const validation = validateBackendIdentityResponse(me, snapshot.uid);
      if (!validation.ok) {
        await identityStore.clear();
        setUser(null);
        setInternalUserId(null);
        setIdentityStatus('unavailable');
        setIdentityError('Unable to verify your account identity. Please reconnect and try again.');
        setSessionId(snapshot.uid);
        setStatus('authenticated');
        setError('Unable to verify your account identity. Please reconnect and try again.');
        return;
      }
      const saved = await identityStore.saveFromBackendMe(snapshot.uid, me);
      setUser({ ...me, id: saved.internalUserId });
      setInternalUserId(saved.internalUserId);
      setIdentityStatus('verified');
      setIdentityError(null);
      setSessionId(snapshot.uid);
      setStatus('authenticated');
      setError(null);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        await identityStore.clear();
        setUser(null);
        setInternalUserId(null);
        setIdentityStatus('unauthenticated');
        setIdentityError(null);
        setSessionId(null);
        setStatus('unauthenticated');
        setError(toUserMessage(err));
        return;
      }
      // Offline fallback: ONLY trust a previously verified cached internal UUID matching snapshot.uid.
      const cached = await identityStore.readForFirebaseUid(snapshot.uid);
      if (cached) {
        setUser(toOfflineVerifiedSummary(snapshot, cached));
        setInternalUserId(cached.internalUserId);
        setIdentityStatus('verified');
        setIdentityError(null);
        setSessionId(snapshot.uid);
        setStatus('authenticated');
        return;
      }
      // Never substitute Firebase UID as internalUserId; expose explicit identity-not-ready state.
      setUser(null);
      setInternalUserId(null);
      setIdentityStatus('unavailable');
      setIdentityError(
        'Connect to the internet once to verify your account before recording or syncing workouts.',
      );
      setSessionId(snapshot.uid);
      setStatus('authenticated');
    }
  }, [identityStore]);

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
        void identityStore.clear().catch(() => undefined);
        setUser(null);
        setInternalUserId(null);
        setIdentityStatus('unauthenticated');
        setIdentityError(null);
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

  const deleteInFlightRef = useRef(false);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        await authService.changePassword(currentPassword, newPassword);
      } catch (err) {
        const msg = toUserMessage(err);
        setError(msg);
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [authService],
  );

  const updateUserSummary = useCallback(
    (patch: Partial<Pick<AuthUserSummary, 'displayName' | 'username' | 'experienceLevel'>>) => {
      setUser((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    [],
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

function resolveNativeGoogleSignOut(
  adapter: FirebaseMobileOAuthAdapter,
): (() => Promise<void>) | undefined {
  const candidate = adapter as { signOutNative?: unknown };
  if (typeof candidate.signOutNative === 'function') {
    const fn = candidate.signOutNative as () => Promise<void>;
    return () => fn.call(adapter);
  }
  return undefined;
}

  const logout = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await executeLogoutSequence({
        revokeServerSession: () => apiClientRef.current!.logout(),
        clearIdentityMapping: () => identityStore.clear(),
        signOutFirebase: () => authService.logout(),
        signOutNativeGoogle: resolveNativeGoogleSignOut(resolvedGoogleAdapter),
      });
    } finally {
      setUser(null);
      setInternalUserId(null);
      setIdentityStatus('unauthenticated');
      setIdentityError(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, [authService, identityStore, resolvedGoogleAdapter]);

  const logoutAll = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await executeLogoutSequence({
        revokeServerSession: () => apiClientRef.current!.logoutAll(),
        clearIdentityMapping: () => identityStore.clear(),
        signOutFirebase: () => authService.logout(),
        signOutNativeGoogle: resolveNativeGoogleSignOut(resolvedGoogleAdapter),
      });
    } finally {
      setUser(null);
      setInternalUserId(null);
      setIdentityStatus('unauthenticated');
      setIdentityError(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, [authService, identityStore, resolvedGoogleAdapter]);

  const deleteAccount = useCallback(async (): Promise<void> => {
    if (deleteInFlightRef.current) {
      return;
    }
    deleteInFlightRef.current = true;
    setIsBusy(true);
    try {
      const signOutNative = resolveNativeGoogleSignOut(resolvedGoogleAdapter);
      await executeAccountDeletion({
        internalUserId,
        deleteServerAccount: () => apiClientRef.current!.deleteAccount(),
        purgeLocalData: async (deletedInternalUserId) => {
          if (onAccountDeleted) {
            await onAccountDeleted(deletedInternalUserId);
            return;
          }
          const db = await openLocalDatabase();
          try {
            await purgeUserLocalData(db, deletedInternalUserId);
          } finally {
            await db.closeAsync().catch(() => undefined);
          }
        },
        clearIdentityMapping: () => identityStore.clear(),
        logoutAuthSession: async () => {
          await authService.logout();
          if (signOutNative) {
            await signOutNative().catch(() => undefined);
          }
        },
      });
      setUser(null);
      setInternalUserId(null);
      setIdentityStatus('unauthenticated');
      setIdentityError(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
    } catch (err) {
      setError(toUserMessage(err));
      throw err;
    } finally {
      deleteInFlightRef.current = false;
      setIsBusy(false);
    }
  }, [authService, identityStore, internalUserId, onAccountDeleted, resolvedGoogleAdapter]);

  const hasPasswordProvider = useMemo(() => {
    if (!user) {
      return false;
    }
    return authService.hasPasswordProvider();
  }, [authService, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      internalUserId,
      identityStatus,
      identityError,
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
      hasPasswordProvider,
      changePassword,
      updateUserSummary,
      resendVerificationEmail,
      logout,
      logoutAll,
      deleteAccount,
    }),
    [
      changePassword,
      clearError,
      deleteAccount,
      error,
      firebaseConfigured,
      forgotPassword,
      getApiClient,
      getIdToken,
      hasPasswordProvider,
      identityError,
      identityStatus,
      internalUserId,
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
      updateUserSummary,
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
