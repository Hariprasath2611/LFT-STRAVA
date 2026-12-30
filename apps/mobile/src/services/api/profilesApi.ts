import type {
  ProfileMeResponse,
  UpdateProfileRequest,
  UsernameAvailabilityResponse,
} from '@lft-strava/shared';
import type { AuthApiClient } from './authApi';

/**
 * Authenticated profile API client composing the shared `AuthApiClient`
 * (reuses Firebase ID token attachment, single-flight 401 refresh, and error parsing).
 */
export class ProfilesApi {
  constructor(private readonly apiClient: AuthApiClient) {}

  getMe(): Promise<ProfileMeResponse> {
    return this.apiClient.authenticatedRequest<ProfileMeResponse>('/profiles/me', {
      method: 'GET',
    });
  }

  updateMe(patch: UpdateProfileRequest): Promise<ProfileMeResponse> {
    return this.apiClient.authenticatedRequest<ProfileMeResponse>('/profiles/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  checkUsernameAvailability(username: string): Promise<UsernameAvailabilityResponse> {
    const encoded = encodeURIComponent(username.trim());
    return this.apiClient.authenticatedRequest<UsernameAvailabilityResponse>(
      `/profiles/username-availability?username=${encoded}`,
      { method: 'GET' },
    );
  }
}
