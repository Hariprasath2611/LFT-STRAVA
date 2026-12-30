import type {
  ActivityRouteResponse,
  PrivacySettingsResponse,
  UpdatePrivacySettingsRequest,
} from '@lft-strava/shared';
import type { AuthApiClient } from './authApi';

/**
 * Authenticated privacy and server-side route retrieval API client composing
 * the shared `AuthApiClient` (reuses Firebase ID token attachment and 401 refresh).
 */
export class PrivacyApi {
  constructor(private readonly apiClient: AuthApiClient) {}

  getMe(): Promise<PrivacySettingsResponse> {
    return this.apiClient.authenticatedRequest<PrivacySettingsResponse>('/privacy/me', {
      method: 'GET',
    });
  }

  updateMe(patch: UpdatePrivacySettingsRequest): Promise<PrivacySettingsResponse> {
    return this.apiClient.authenticatedRequest<PrivacySettingsResponse>('/privacy/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  getActivityRoute(activityId: string): Promise<ActivityRouteResponse> {
    const encodedId = encodeURIComponent(activityId.trim());
    return this.apiClient.authenticatedRequest<ActivityRouteResponse>(
      `/activities/${encodedId}/route`,
      { method: 'GET' },
    );
  }
}
