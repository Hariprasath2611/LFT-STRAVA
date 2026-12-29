import type {
  ActivityDeletedErrorData,
  ApiErrorResponse,
  AuthProviderStatusResponse,
  AuthUserSummary,
  CanonicalActivityResponse,
  FirebaseProfileSyncRequest,
  GenericAuthMessageResponse,
  VersionConflictErrorData,
} from '@lft-strava/shared';
import type { FirebaseTokenProvider } from '../auth/firebaseTokenProvider';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: readonly { field?: string; issue: string }[],
    public readonly retryAfterSeconds?: number | null,
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Safely validates and extracts `409 VERSION_CONFLICT` metadata from an ApiClientError.
 */
export function extractVersionConflictData(
  error: unknown,
): VersionConflictErrorData | null {
  if (!(error instanceof ApiClientError) || !isPlainObject(error.data)) {
    return null;
  }
  const currentVersion = error.data.currentVersion;
  if (typeof currentVersion !== 'number' || !Number.isInteger(currentVersion) || currentVersion < 1) {
    return null;
  }
  const rawActivity = error.data.serverActivity;
  const serverActivity =
    isPlainObject(rawActivity) &&
    typeof rawActivity.serverId === 'string' &&
    typeof rawActivity.version === 'number'
      ? (rawActivity as unknown as CanonicalActivityResponse)
      : undefined;

  return {
    currentVersion,
    ...(serverActivity ? { serverActivity } : {}),
  };
}

/**
 * Safely validates and extracts `410 ACTIVITY_DELETED` tombstone metadata from an ApiClientError.
 */
export function extractActivityDeletedData(
  error: unknown,
): ActivityDeletedErrorData | null {
  if (!(error instanceof ApiClientError) || !isPlainObject(error.data)) {
    return null;
  }
  const deletedAtUtc = error.data.deletedAtUtc;
  if (typeof deletedAtUtc !== 'string' || Number.isNaN(Date.parse(deletedAtUtc))) {
    return null;
  }
  const serverVersion = error.data.serverVersion;
  const serverId = error.data.serverId;
  const clientActivityId = error.data.clientActivityId;
  return {
    deletedAtUtc,
    ...(typeof serverVersion === 'number' && Number.isInteger(serverVersion) && serverVersion >= 1
      ? { serverVersion }
      : {}),
    ...(typeof serverId === 'string' && serverId.trim().length > 0 ? { serverId: serverId.trim() } : {}),
    ...(typeof clientActivityId === 'string' && clientActivityId.trim().length > 0
      ? { clientActivityId: clientActivityId.trim() }
      : {}),
  };
}

export interface AuthApiClientOptions {
  baseUrl: string;
  tokenProvider: FirebaseTokenProvider;
  onSessionRevoked?: () => void;
  fetchImpl?: typeof fetch;
}

/**
 * Firebase ID-token API client.
 * - Obtains short-lived Firebase ID tokens via FirebaseTokenProvider.
 * - On 401, retries exactly once with forced Firebase SDK token refresh (`getIdToken(true)`).
 * - Never stores custom JWTs, never sends refresh tokens to the backend, never logs tokens.
 */
export class AuthApiClient {
  private readonly baseUrl: string;
  private readonly tokenProvider: FirebaseTokenProvider;
  private readonly onSessionRevoked?: () => void;
  private readonly fetchImpl: typeof fetch;
  private inflightRefresh: Promise<string | null> | null = null;

  constructor(options: AuthApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.tokenProvider = options.tokenProvider;
    this.onSessionRevoked = options.onSessionRevoked;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getProviders(): Promise<AuthProviderStatusResponse> {
    return this.request<AuthProviderStatusResponse>('/auth/providers', { method: 'GET' }, false);
  }

  getMe(): Promise<AuthUserSummary> {
    return this.request<AuthUserSummary>('/auth/me', { method: 'GET' }, true);
  }

  syncProfile(input: FirebaseProfileSyncRequest): Promise<AuthUserSummary> {
    return this.request<AuthUserSummary>(
      '/auth/sync-profile',
      { method: 'POST', body: JSON.stringify(input) },
      true,
    );
  }

  logout(): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/logout',
      { method: 'POST', body: JSON.stringify({}) },
      true,
    );
  }

  logoutAll(): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/logout-all',
      { method: 'POST', body: JSON.stringify({}) },
      true,
    );
  }

  deleteAccount(): Promise<GenericAuthMessageResponse> {
    return this.request<GenericAuthMessageResponse>(
      '/auth/account',
      { method: 'DELETE' },
      true,
    );
  }

  authenticatedRequest<T>(
    path: string,
    init: RequestInit,
    options?: { timeoutMs?: number },
  ): Promise<T> {
    return this.request<T>(path, init, true, false, options?.timeoutMs);
  }

  private refreshIdTokenSingleFlight(): Promise<string | null> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }
    this.inflightRefresh = this.tokenProvider.getIdToken(true).finally(() => {
      this.inflightRefresh = null;
    });
    return this.inflightRefresh;
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    authenticated: boolean,
    hasRetriedRefresh = false,
    timeoutMs?: number,
    overrideIdToken?: string,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    };

    if (authenticated) {
      const idToken = overrideIdToken ?? (await this.tokenProvider.getIdToken(false));
      if (!idToken) {
        throw new ApiClientError(401, 'UNAUTHENTICATED', 'No active Firebase session found.');
      }
      headers.Authorization = `Bearer ${idToken}`;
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
      const refreshedToken = await this.refreshIdTokenSingleFlight();
      if (refreshedToken) {
        return this.request<T>(path, init, true, true, timeoutMs, refreshedToken);
      }
      this.onSessionRevoked?.();
      throw new ApiClientError(
        401,
        'SESSION_REVOKED',
        'Your session has expired. Please sign in again.',
      );
    }

    if (!response.ok) {
      if (response.status === 401 && authenticated && hasRetriedRefresh) {
        this.onSessionRevoked?.();
      }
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
        const safeData = isPlainObject(body.error.data) ? body.error.data : undefined;
        return new ApiClientError(
          response.status,
          body.error.code ?? 'API_ERROR',
          body.error.message,
          body.error.details,
          retryAfterSeconds,
          safeData,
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
