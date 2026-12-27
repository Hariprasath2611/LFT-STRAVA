import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { AuthUserSummary, ClientPlatform, OAuthProvider } from '@lft-strava/shared';
import { getMobileEnv } from '../../config/env';
import {
  ApiClientError,
  AuthApiClient,
  type OAuthProvidersStatus,
} from '../../services/api/authApi';
import { secureAuthStorage } from '../../services/storage/authStorage';
import {
  OAuthClientError,
  unconfiguredAppleOAuthAdapter,
  unconfiguredGoogleOAuthAdapter,
  type MobileOAuthAdapter,
} from './oauth/oauthAdapters';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUserSummary | null;
  sessionId: string | null;
  error: string | null;
  isBusy: boolean;
  providers: OAuthProvidersStatus;
  clearError: () => void;
  getApiClient: () => AuthApiClient;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithOAuth: (provider: OAuthProvider) => Promise<void>;
  forgotPassword: (email: string) => Promise<string>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function detectClientPlatform(): ClientPlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'web') return 'web';
  return 'unknown';
}

function toUserMessage(error: unknown): string {
  if (error instanceof OAuthClientError) {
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
  googleAdapter?: MobileOAuthAdapter;
  appleAdapter?: MobileOAuthAdapter;
}

export function AuthProvider({
  children,
  googleAdapter = unconfiguredGoogleOAuthAdapter,
  appleAdapter = unconfiguredAppleOAuthAdapter,
}: AuthProviderProps): React.JSX.Element {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [providers, setProviders] = useState<OAuthProvidersStatus>({
    googleConfigured: false,
    appleConfigured: false,
  });

  const handleSessionRevoked = useCallback(() => {
    setUser(null);
    setSessionId(null);
    setStatus('unauthenticated');
    setError('Your session expired or was revoked. Please sign in again.');
  }, []);

  const apiClientRef = useRef<AuthApiClient | null>(null);
  if (!apiClientRef.current) {
    apiClientRef.current = new AuthApiClient({
      baseUrl: getMobileEnv().apiBaseUrl,
      storage: secureAuthStorage,
      onSessionRevoked: handleSessionRevoked,
    });
  }

  useEffect(() => {
    let active = true;
    const api = apiClientRef.current!;

    async function bootstrap(): Promise<void> {
      void api
        .getProviders()
        .then((res) => {
          if (active) setProviders(res);
        })
        .catch(() => undefined);

      const stored = await secureAuthStorage.readSession();
      if (!stored) {
        if (active) setStatus('unauthenticated');
        return;
      }

      try {
        const me = await api.getMe();
        const latest = await secureAuthStorage.readSession();
        if (active) {
          setUser(me);
          setSessionId(latest?.sessionId ?? stored.sessionId);
          setStatus('authenticated');
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 0) {
          // Keep stored credentials intact when device is offline; prompt sign-in only on 401/revoked.
          if (active) {
            setError('Offline — unable to verify session right now.');
            setStatus('unauthenticated');
          }
          return;
        }
        await secureAuthStorage.clearSession();
        if (active) {
          setUser(null);
          setSessionId(null);
          setStatus('unauthenticated');
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const login = useCallback(async (email: string, password: string): Promise<void> => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await apiClientRef.current!.login({
        email: email.trim(),
        password,
        platform: detectClientPlatform(),
        deviceLabel: `${Platform.OS} dev build`,
      });
      setUser(response.user);
      setSessionId(response.sessionId);
      setStatus('authenticated');
    } catch (err) {
      setError(toUserMessage(err));
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const register = useCallback(
    async (fullName: string, email: string, password: string): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const response = await apiClientRef.current!.register({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          platform: detectClientPlatform(),
          deviceLabel: `${Platform.OS} dev build`,
        });
        setUser(response.user);
        setSessionId(response.sessionId);
        setStatus('authenticated');
      } catch (err) {
        setError(toUserMessage(err));
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [],
  );

  const loginWithOAuth = useCallback(
    async (provider: OAuthProvider): Promise<void> => {
      setIsBusy(true);
      setError(null);
      try {
        const adapter = provider === 'google' ? googleAdapter : appleAdapter;
        const oauthPayload = await adapter.signIn();
        const response = await apiClientRef.current!.oauthLogin({
          ...oauthPayload,
          platform: detectClientPlatform(),
          deviceLabel: `${Platform.OS} dev build`,
        });
        setUser(response.user);
        setSessionId(response.sessionId);
        setStatus('authenticated');
      } catch (err) {
        if (err instanceof OAuthClientError && err.code === 'OAUTH_CANCELLED') {
          return;
        }
        setError(toUserMessage(err));
      } finally {
        setIsBusy(false);
      }
    },
    [appleAdapter, googleAdapter],
  );

  const forgotPassword = useCallback(async (email: string): Promise<string> => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await apiClientRef.current!.forgotPassword({ email: email.trim() });
      return response.message;
    } catch (err) {
      setError(toUserMessage(err));
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await apiClientRef.current!.logout();
    } catch {
      await secureAuthStorage.clearSession();
    } finally {
      setUser(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, []);

  const logoutAll = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await apiClientRef.current!.logoutAll();
    } catch {
      await secureAuthStorage.clearSession();
    } finally {
      setUser(null);
      setSessionId(null);
      setError(null);
      setStatus('unauthenticated');
      setIsBusy(false);
    }
  }, []);

  const getApiClient = useCallback((): AuthApiClient => apiClientRef.current!, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionId,
      error,
      isBusy,
      providers,
      clearError,
      getApiClient,
      login,
      register,
      loginWithOAuth,
      forgotPassword,
      logout,
      logoutAll,
    }),
    [
      clearError,
      error,
      forgotPassword,
      getApiClient,
      isBusy,
      login,
      loginWithOAuth,
      logout,
      logoutAll,
      providers,
      register,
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
