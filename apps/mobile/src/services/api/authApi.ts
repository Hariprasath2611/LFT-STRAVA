import type {
  ApiErrorResponse,
  AuthSessionResponse,
  AuthUserSummary,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  GenericAuthMessageResponse,
  LoginRequest,
  OAuthLoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  SessionInfo,
  VerifyEmailRequest,
} from '@lft-strava/shared';
import type { AuthStorageAdapter, StoredAuthSession } from '../storage/authStorage';

export interface OAuthProvidersStatus {
  googleConfigured: boolean;
  appleConfigured: boolean;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: readonly { field?: string; issue: string }[],
    public readonly retryAfterSeconds?: number | null,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface AuthApiClientOptions {
  baseUrl: string;
  storage: AuthStorageAdapter;
  onSessionRevoked?: () => void;
  fetchImpl?: typeof fetch;
}

export class AuthApiClient {
  private readonly baseUrl: string;
  private readonly storage: AuthStorageAdapter;
  private readonly onSessionRevoked?: () => void;
  private readonly fetchImpl: typeof fetch;
  private inflightRefresh: Promise<StoredAuthSession | null> | null = null;

  constructor(options: AuthApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.storage = options.storage;
    this.onSessionRevoked = options.onSessionRevoked;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getProviders(): Promise<OAuthProvidersStatus> {
    return this.request<OAuthProvidersStatus>('/auth/providers', { method: 'GET' }, false);
  }

  async register(input: RegisterRequest): Promise<AuthSessionResponse> {
    const response = await this.request<AuthSessionResponse>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
    await this.persistResponse(response);
    return response;
  }

  async login(input: LoginRequest): Promise<AuthSessionResponse> {
    const response = await this.request<AuthSessionResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
    await this.persistResponse(response);
    return response;
  }

  async oauthLogin(input: OAuthLoginRequest): Promise<AuthSessionResponse> {
    const response = await this.request<AuthSessionResponse>(
      '/auth/oauth',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
    await this.persistResponse(response);
    return response;
  }

  forgotPassword(input: ForgotPasswordRequest): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/forgot-password',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
  }

  resetPassword(input: ResetPasswordRequest): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/reset-password',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
  }

  verifyEmail(input: VerifyEmailRequest): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/verify-email',
      { method: 'POST', body: JSON.stringify(input) },
      false,
    );
  }

  resendMyVerification(): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/resend-verification/me',
      { method: 'POST', body: JSON.stringify({}) },
      true,
    );
  }

  async changePassword(input: ChangePasswordRequest): Promise<GenericAuthMessageResponse> {
    const result = await this.request<GenericAuthMessageResponse>(
      '/auth/change-password',
      { method: 'POST', body: JSON.stringify(input) },
      true,
    );
    await this.storage.clearSession();
    return result;
  }

  getMe(): Promise<AuthUserSummary> {
    return this.request<AuthUserSummary>('/auth/me', { method: 'GET' }, true);
  }

  listSessions(): Promise<SessionInfo[]> {
    return this.request<SessionInfo[]>('/auth/sessions', { method: 'GET' }, true);
  }

  revokeSession(sessionId: string): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      `/auth/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' },
      true,
    );
  }

  async logout(): Promise<void> {
    try {
      await this.request<GenericAuthMessageResponse>(
        '/auth/logout',
        { method: 'POST', body: JSON.stringify({}) },
        true,
      );
    } finally {
      await this.storage.clearSession();
    }
  }

  async logoutAll(): Promise<void> {
    try {
      await this.request<GenericAuthMessageResponse>(
        '/auth/logout-all',
        { method: 'POST', body: JSON.stringify({}) },
        true,
      );
    } finally {
      await this.storage.clearSession();
    }
  }

  /**
   * Single-flight refresh lock prevents concurrent 401 responses from replaying
   * a rotated refresh token and falsely triggering reuse-detection revocation.
   */
  refreshSessionSingleFlight(): Promise<StoredAuthSession | null> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = this.performRefresh().finally(() => {
      this.inflightRefresh = null;
    });
    return this.inflightRefresh;
  }

  private async performRefresh(): Promise<StoredAuthSession | null> {
    const current = await this.storage.readSession();
    if (!current?.refreshToken) {
      return null;
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
    } catch {
      // Preserve local session on transient offline/network failures.
      throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach server while refreshing session.');
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        await this.storage.clearSession();
        this.onSessionRevoked?.();
        return null;
      }
      throw await this.parseErrorResponse(response);
    }

    const payload = (await response.json()) as AuthSessionResponse;
    return this.persistResponse(payload);
  }

  private async persistResponse(payload: AuthSessionResponse): Promise<StoredAuthSession> {
    const stored: StoredAuthSession = {
      accessToken: payload.tokens.accessToken,
      refreshToken: payload.tokens.refreshToken,
      refreshTokenExpiresAt: payload.tokens.refreshTokenExpiresAt,
      sessionId: payload.sessionId,
    };
    await this.storage.saveSession(stored);
    return stored;
  }

  /**
   * Public authenticated request helper reusing the single-flight refresh lock.
   * Never exposes access or refresh tokens to callers or logs.
   */
  authenticatedRequest<T>(
    path: string,
    init: RequestInit,
    options?: { timeoutMs?: number },
  ): Promise<T> {
    return this.request<T>(path, init, true, false, options?.timeoutMs);
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    authenticated: boolean,
    hasRetriedRefresh = false,
    timeoutMs?: number,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    };

    if (authenticated) {
      const session = await this.storage.readSession();
      if (!session?.accessToken) {
        throw new ApiClientError(401, 'UNAUTHENTICATED', 'No active session found.');
      }
      headers.Authorization = `Bearer ${session.accessToken}`;
    }

    const controller = timeoutMs && !init.signal ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? controller?.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiClientError(408, 'REQUEST_TIMEOUT', 'Request timed out. Will retry later.');
      }
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        'Network request failed. Check your connection and try again.',
      );
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    if (response.status === 401 && authenticated && !hasRetriedRefresh) {
      const refreshed = await this.refreshSessionSingleFlight();
      if (refreshed) {
        return this.request<T>(path, init, true, true, timeoutMs);
      }
      throw new ApiClientError(401, 'SESSION_REVOKED', 'Your session has expired. Please sign in again.');
    }

    if (!response.ok) {
      throw await this.parseErrorResponse(response);
    }

    return (await response.json()) as T;
  }

  private async parseErrorResponse(response: Response): Promise<ApiClientError> {
    const retryAfterHeader = response.headers?.get?.('retry-after');
    let retryAfterSeconds: number | null = null;
    if (retryAfterHeader) {
      const numeric = Number(retryAfterHeader);
      if (Number.isFinite(numeric) && numeric >= 0) {
        retryAfterSeconds = Math.ceil(numeric);
      } else {
        const parsedDate = Date.parse(retryAfterHeader);
        if (!Number.isNaN(parsedDate)) {
          retryAfterSeconds = Math.max(0, Math.ceil((parsedDate - Date.now()) / 1000));
        }
      }
    }
    try {
      const body = (await response.json()) as Partial<ApiErrorResponse>;
      if (body.error?.message) {
        return new ApiClientError(
          response.status,
          body.error.code ?? 'API_ERROR',
          body.error.message,
          body.error.details,
          retryAfterSeconds,
        );
      }
    } catch {
      // Fall back to generic status error below.
    }
    return new ApiClientError(
      response.status,
      'API_ERROR',
      `Request failed with status ${response.status}.`,
      undefined,
      retryAfterSeconds,
    );
  }
}
