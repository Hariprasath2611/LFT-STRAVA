import {
  SYNC_LIMITS,
  type ActivitySyncStatusResponse,
  type SyncActivityAckResponse,
  type SyncActivityEnvelopeRequest,
  type SyncDetailsAckResponse,
  type SyncGpsBatchRequest,
  type SyncGpsBatchResponse,
  type SyncGymDetailsRequest,
  type SyncSwimDetailsRequest,
} from '@lft-strava/shared';

export interface AuthenticatedHttpClient {
  authenticatedRequest<T>(
    path: string,
    init: RequestInit,
    options?: { timeoutMs?: number },
  ): Promise<T>;
}

/**
 * Thin API adapter for Milestone 09 activity synchronization endpoints.
 * Reuses AuthApiClient's single-flight token refresh lock; never logs tokens or GPS coords.
 */
export class ActivitySyncApi {
  constructor(
    private readonly http: AuthenticatedHttpClient,
    private readonly timeoutMs: number = SYNC_LIMITS.REQUEST_TIMEOUT_MS,
  ) {}

  uploadEnvelope(payload: SyncActivityEnvelopeRequest): Promise<SyncActivityAckResponse> {
    return this.http.authenticatedRequest<SyncActivityAckResponse>(
      '/activities/sync',
      { method: 'POST', body: JSON.stringify(payload) },
      { timeoutMs: this.timeoutMs },
    );
  }

  uploadGpsBatch(serverId: string, payload: SyncGpsBatchRequest): Promise<SyncGpsBatchResponse> {
    return this.http.authenticatedRequest<SyncGpsBatchResponse>(
      `/activities/${encodeURIComponent(serverId)}/gps/batch`,
      { method: 'POST', body: JSON.stringify(payload) },
      { timeoutMs: this.timeoutMs },
    );
  }

  syncGymDetails(serverId: string, payload: SyncGymDetailsRequest): Promise<SyncDetailsAckResponse> {
    return this.http.authenticatedRequest<SyncDetailsAckResponse>(
      `/activities/${encodeURIComponent(serverId)}/gym`,
      { method: 'PUT', body: JSON.stringify(payload) },
      { timeoutMs: this.timeoutMs },
    );
  }

  syncSwimDetails(
    serverId: string,
    payload: SyncSwimDetailsRequest,
  ): Promise<SyncDetailsAckResponse> {
    return this.http.authenticatedRequest<SyncDetailsAckResponse>(
      `/activities/${encodeURIComponent(serverId)}/swimming`,
      { method: 'PUT', body: JSON.stringify(payload) },
      { timeoutMs: this.timeoutMs },
    );
  }

  getSyncStatus(serverId: string): Promise<ActivitySyncStatusResponse> {
    return this.http.authenticatedRequest<ActivitySyncStatusResponse>(
      `/activities/${encodeURIComponent(serverId)}/sync-status`,
      { method: 'GET' },
      { timeoutMs: this.timeoutMs },
    );
  }
}
