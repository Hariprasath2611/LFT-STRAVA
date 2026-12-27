import type { SyncErrorCategory } from '@lft-strava/shared';
import { ApiClientError } from '../api/authApi';

export interface ClassifiedSyncError {
  category: SyncErrorCategory;
  code: string;
  httpStatus: number | null;
  retryable: boolean;
  pauseQueue: boolean;
  isConflict: boolean;
  retryAfterSeconds: number | null;
  safeMessage: string;
}

/**
 * Maps network, timeout, auth, and API errors into deterministic sync handling rules.
 * Never exposes stack traces, tokens, or raw internal server details to users.
 */
export function classifySyncError(error: unknown): ClassifiedSyncError {
  if (error instanceof ApiClientError) {
    const status = error.status;
    if (status === 0 || error.code === 'NETWORK_ERROR') {
      return {
        category: 'network_unavailable',
        code: error.code || 'NETWORK_ERROR',
        httpStatus: status || null,
        retryable: true,
        pauseQueue: true,
        isConflict: false,
        retryAfterSeconds: null,
        safeMessage: 'No connection to the server. Your workout is saved safely on this device.',
      };
    }

    if (status === 408 || error.code === 'REQUEST_TIMEOUT') {
      return {
        category: 'timeout',
        code: error.code || 'REQUEST_TIMEOUT',
        httpStatus: 408,
        retryable: true,
        pauseQueue: false,
        isConflict: false,
        retryAfterSeconds: null,
        safeMessage: 'Upload timed out. It will retry automatically.',
      };
    }

    if (status === 401) {
      return {
        category: 'auth_expired',
        code: error.code || 'SESSION_EXPIRED',
        httpStatus: 401,
        retryable: true,
        pauseQueue: true,
        isConflict: false,
        retryAfterSeconds: null,
        safeMessage: 'Sign in again to resume syncing saved workouts.',
      };
    }

    if (status === 403) {
      return {
        category: 'authorization_denied',
        code: error.code || 'FORBIDDEN',
        httpStatus: 403,
        retryable: false,
        pauseQueue: false,
        isConflict: false,
        retryAfterSeconds: null,
        safeMessage: 'This account is not permitted to sync this workout.',
      };
    }

    if (status === 409) {
      return {
        category: 'idempotency_conflict',
        code: error.code || 'CONFLICT',
        httpStatus: 409,
        retryable: false,
        pauseQueue: false,
        isConflict: true,
        retryAfterSeconds: null,
        safeMessage: 'This workout conflicts with an existing server record.',
      };
    }

    if (status === 429) {
      return {
        category: 'rate_limited',
        code: error.code || 'RATE_LIMITED',
        httpStatus: 429,
        retryable: true,
        pauseQueue: false,
        isConflict: false,
        retryAfterSeconds: error.retryAfterSeconds ?? null,
        safeMessage: 'Server is busy. Sync will retry shortly.',
      };
    }

    if (status >= 500) {
      return {
        category: 'server_unavailable',
        code: error.code || 'SERVER_ERROR',
        httpStatus: status,
        retryable: true,
        pauseQueue: false,
        isConflict: false,
        retryAfterSeconds: error.retryAfterSeconds ?? null,
        safeMessage: 'Server temporarily unavailable. Sync will retry automatically.',
      };
    }

    if (status === 400 || status === 422) {
      return {
        category: 'permanent_validation',
        code: error.code || 'VALIDATION_ERROR',
        httpStatus: status,
        retryable: false,
        pauseQueue: false,
        isConflict: false,
        retryAfterSeconds: null,
        safeMessage: 'Workout data could not be validated by the server.',
      };
    }

    return {
      category: 'invalid_payload',
      code: error.code || 'CLIENT_ERROR',
      httpStatus: status,
      retryable: false,
      pauseQueue: false,
      isConflict: false,
      retryAfterSeconds: null,
      safeMessage: 'Workout could not be uploaded. Keep it saved locally and retry later.',
    };
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return {
      category: 'timeout',
      code: 'REQUEST_TIMEOUT',
      httpStatus: 408,
      retryable: true,
      pauseQueue: false,
      isConflict: false,
      retryAfterSeconds: null,
      safeMessage: 'Upload timed out. It will retry automatically.',
    };
  }

  return {
    category: 'invalid_payload',
    code: 'SYNC_ERROR',
    httpStatus: null,
    retryable: false,
    pauseQueue: false,
    isConflict: false,
    retryAfterSeconds: null,
    safeMessage: 'Unable to sync workout right now. Local copy remains intact.',
  };
}
