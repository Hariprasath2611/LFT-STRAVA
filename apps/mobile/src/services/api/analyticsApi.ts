import type { HomeSummaryResponse } from '@lft-strava/shared';
import type { AuthApiClient } from './authApi';

export interface HomeSummaryQueryParams {
  timezone?: string;
  weekStartUtc?: string;
  weekEndUtc?: string;
}

/**
 * Authenticated Home Dashboard analytics API client composing shared `AuthApiClient`.
 */
export class AnalyticsApi {
  constructor(private readonly apiClient: AuthApiClient) {}

  getHomeSummary(params: HomeSummaryQueryParams = {}): Promise<HomeSummaryResponse> {
    const query = new URLSearchParams();
    if (params.timezone) {
      query.set('timezone', params.timezone);
    }
    if (params.weekStartUtc) {
      query.set('weekStartUtc', params.weekStartUtc);
    }
    if (params.weekEndUtc) {
      query.set('weekEndUtc', params.weekEndUtc);
    }
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.apiClient.authenticatedRequest<HomeSummaryResponse>(
      `/analytics/home-summary${suffix}`,
      { method: 'GET' },
    );
  }
}
