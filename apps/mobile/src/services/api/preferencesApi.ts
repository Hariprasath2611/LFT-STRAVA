import type { PreferencesResponse, UpdatePreferencesRequest } from '@lft-strava/shared';
import type { AuthApiClient } from './authApi';

/**
 * Authenticated user preferences API client composing the shared `AuthApiClient`.
 * Reuses Firebase ID token attachment, single-flight 401 refresh, and error parsing.
 */
export class PreferencesApi {
  constructor(private readonly apiClient: AuthApiClient) {}

  getMine(): Promise<PreferencesResponse> {
    return this.apiClient.authenticatedRequest<PreferencesResponse>(
      '/profiles/me/preferences',
      { method: 'GET' },
    );
  }

  updateMine(patch: UpdatePreferencesRequest): Promise<PreferencesResponse> {
    return this.apiClient.authenticatedRequest<PreferencesResponse>(
      '/profiles/me/preferences',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }
}
