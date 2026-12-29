import {
  SYNC_LIMITS,
  type ActivityDetailsResponse,
  type ActivitySyncStatusResponse,
  type DeleteActivityResponse,
  type ListActivitiesQuery,
  type ListActivitiesResponse,
  type SyncActivityAckResponse,
  type SyncActivityEnvelopeRequest,
  type SyncDetailsAckResponse,
  type SyncGpsBatchRequest,
  type SyncGpsBatchResponse,
  type SyncGymDetailsRequest,
  type SyncSwimDetailsRequest,
  type UpdateActivityRequest,
  type UpdateActivityResponse,
} from '@lft-strava/shared';

export interface AuthenticatedHttpClient {
  authenticatedRequest<T>(
    path: string,
    init: RequestInit,
    options?: { timeoutMs?: number },
  ): Promise<T>;
}

function buildIdempotencyHeaders(
  idempotencyKey?: string,
  ifMatchVersion?: number,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  if (typeof ifMatchVersion === 'number' && Number.isInteger(ifMatchVersion) && ifMatchVersion >= 1) {
    headers['If-Match'] = `"${ifMatchVersion}"`;
  }
  return headers;
}

/**
 * API adapter for Milestone 10 activity synchronization endpoints.
 * Reuses AuthApiClient's single-flight Firebase ID token refresh; never stores or logs tokens or GPS coords.
 */
export class ActivitySyncApi {
  constructor(
    private readonly http: AuthenticatedHttpClient,
    private readonly timeoutMs: number = SYNC_LIMITS.REQUEST_TIMEOUT_MS,
  ) {}

  uploadEnvelope(
    payload: SyncActivityEnvelopeRequest,
    idempotencyKey?: string,
  ): Promise<SyncActivityAckResponse> {
    return this.http.authenticatedRequest<SyncActivityAckResponse>(
      '/activities/sync',
      {
        method: 'POST',
        headers: buildIdempotencyHeaders(idempotencyKey),
        body: JSON.stringify(payload),
      },
      { timeoutMs: this.timeoutMs },
    );
  }

  updateActivity(
    serverId: string,
    payload: UpdateActivityRequest,
    idempotencyKey: string,
  ): Promise<UpdateActivityResponse> {
    return this.http.authenticatedRequest<UpdateActivityResponse>(
      `/activities/${encodeURIComponent(serverId)}`,
      {
        method: 'PATCH',
        headers: buildIdempotencyHeaders(idempotencyKey, payload.expectedVersion),
        body: JSON.stringify(payload),
      },
      { timeoutMs: this.timeoutMs },
    );
  }

  deleteActivity(
    serverId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<DeleteActivityResponse> {
    const query = `expectedVersion=${encodeURIComponent(String(expectedVersion))}`;
    return this.http.authenticatedRequest<DeleteActivityResponse>(
      `/activities/${encodeURIComponent(serverId)}?${query}`,
      {
        method: 'DELETE',
        headers: buildIdempotencyHeaders(idempotencyKey, expectedVersion),
      },
      { timeoutMs: this.timeoutMs },
    );
  }

  listActivities(query: ListActivitiesQuery = {}): Promise<ListActivitiesResponse> {
    const params: string[] = [];
    if (query.limit !== undefined) {
      params.push(`limit=${encodeURIComponent(String(query.limit))}`);
    }
    if (query.cursor) {
      params.push(`cursor=${encodeURIComponent(query.cursor)}`);
    }
    if (query.sportType) {
      params.push(`sportType=${encodeURIComponent(query.sportType)}`);
    }
    if (query.updatedSinceUtc) {
      params.push(`updatedSinceUtc=${encodeURIComponent(query.updatedSinceUtc)}`);
    }
    if (query.includeDeleted !== undefined) {
      params.push(`includeDeleted=${query.includeDeleted ? 'true' : 'false'}`);
    }
    const qs = params.length > 0 ? `?${params.join('&')}` : '';
    return this.http.authenticatedRequest<ListActivitiesResponse>(
      `/activities${qs}`,
      { method: 'GET' },
      { timeoutMs: this.timeoutMs },
    );
  }

  uploadGpsBatch(
    serverId: string,
    payload: SyncGpsBatchRequest,
    idempotencyKey?: string,
  ): Promise<SyncGpsBatchResponse> {
    return this.http.authenticatedRequest<SyncGpsBatchResponse>(
      `/activities/${encodeURIComponent(serverId)}/gps/batch`,
      {
        method: 'POST',
        headers: buildIdempotencyHeaders(idempotencyKey),
        body: JSON.stringify(payload),
      },
      { timeoutMs: this.timeoutMs },
    );
  }

  syncGymDetails(
    serverId: string,
    payload: SyncGymDetailsRequest,
    idempotencyKey?: string,
  ): Promise<SyncDetailsAckResponse> {
    return this.http.authenticatedRequest<SyncDetailsAckResponse>(
      `/activities/${encodeURIComponent(serverId)}/gym`,
      {
        method: 'PUT',
        headers: buildIdempotencyHeaders(idempotencyKey),
        body: JSON.stringify(payload),
      },
      { timeoutMs: this.timeoutMs },
    );
  }

  syncSwimDetails(
    serverId: string,
    payload: SyncSwimDetailsRequest,
    idempotencyKey?: string,
  ): Promise<SyncDetailsAckResponse> {
    return this.http.authenticatedRequest<SyncDetailsAckResponse>(
      `/activities/${encodeURIComponent(serverId)}/swimming`,
      {
        method: 'PUT',
        headers: buildIdempotencyHeaders(idempotencyKey),
        body: JSON.stringify(payload),
      },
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

  getActivityDetails(serverId: string): Promise<ActivityDetailsResponse> {
    return this.http.authenticatedRequest<ActivityDetailsResponse>(
      `/activities/${encodeURIComponent(serverId)}/details`,
      { method: 'GET' },
      { timeoutMs: this.timeoutMs },
    );
  }
}
