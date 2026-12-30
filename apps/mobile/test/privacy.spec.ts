import {
  DEFAULT_PRIVACY_SETTINGS,
  type ActivityRouteResponse,
  type PrivacySettingsResponse,
} from '@lft-strava/shared';
import type { AuthApiClient } from '../src/services/api/authApi';
import { PrivacyApi } from '../src/services/api/privacyApi';
import {
  buildPrivacyUpdatePatch,
  formatMaskRadiusLabel,
  formatPrivacyVisibilityLabel,
  hasPrivacyChanges,
  shouldShowPublicExposureWarning,
  toPrivacyErrorMessage,
  toPrivacyFormValues,
} from '../src/features/settings/privacyDomain';

function makeResponse(
  overrides: Partial<PrivacySettingsResponse> = {},
): PrivacySettingsResponse {
  return {
    ...DEFAULT_PRIVACY_SETTINGS,
    updatedAtUtc: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 11.4: Mobile PrivacyApi & privacyDomain helpers', () => {
  it('calls GET /privacy/me, PATCH /privacy/me, and GET /activities/:id/route via AuthApiClient', async () => {
    const sampleRoute: ActivityRouteResponse = {
      activityId: 'act-1',
      visibility: 'everyone',
      isOwner: false,
      isMasked: true,
      maskRadiusAppliedM: 500,
      routeSuppressed: false,
      srid: 4326,
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.5, 12.9, 900],
          [77.52, 12.91, 905],
        ],
      },
      boundingBox: [77.5, 12.9, 77.52, 12.91],
      updatedAtUtc: '2026-12-30T10:00:00.000Z',
    };

    const authenticatedRequest = jest
      .fn()
      .mockResolvedValueOnce(makeResponse())
      .mockResolvedValueOnce(makeResponse({ maskRadiusM: 1000, publicProfile: true }))
      .mockResolvedValueOnce(sampleRoute);

    const api = new PrivacyApi({ authenticatedRequest } as unknown as AuthApiClient);

    const loaded = await api.getMe();
    expect(loaded.maskRadiusM).toBe(500);
    expect(authenticatedRequest).toHaveBeenNthCalledWith(1, '/privacy/me', { method: 'GET' });

    const patched = await api.updateMe({ maskRadiusM: 1000, publicProfile: true });
    expect(patched.maskRadiusM).toBe(1000);
    expect(authenticatedRequest).toHaveBeenNthCalledWith(2, '/privacy/me', {
      method: 'PATCH',
      body: JSON.stringify({ maskRadiusM: 1000, publicProfile: true }),
    });

    const route = await api.getActivityRoute('act-1');
    expect(route.isMasked).toBe(true);
    expect(authenticatedRequest).toHaveBeenNthCalledWith(3, '/activities/act-1/route', {
      method: 'GET',
    });
  });

  it('builds minimal partial PATCH payloads and tracks dirty state accurately', () => {
    const baseline = toPrivacyFormValues(makeResponse());
    expect(hasPrivacyChanges(baseline, { ...baseline })).toBe(false);
    expect(buildPrivacyUpdatePatch(baseline, { ...baseline })).toEqual({});

    const next = {
      ...baseline,
      defaultVisibility: 'everyone' as const,
      maskRadiusM: 1000 as const,
      showOnLeaderboards: false,
      publicProfile: true,
    };
    expect(hasPrivacyChanges(baseline, next)).toBe(true);
    expect(buildPrivacyUpdatePatch(baseline, next)).toEqual({
      defaultVisibility: 'everyone',
      maskRadiusM: 1000,
      showOnLeaderboards: false,
      publicProfile: true,
    });
  });

  it('formats labels, detects public exposure warnings, and surfaces honest error messages', () => {
    expect(formatMaskRadiusLabel(200)).toBe('200 m');
    expect(formatMaskRadiusLabel(500)).toBe('500 m');
    expect(formatMaskRadiusLabel(1000)).toBe('1 km');

    expect(formatPrivacyVisibilityLabel('only_me')).toBe('Only me');
    expect(formatPrivacyVisibilityLabel('followers_only')).toBe('Followers only');
    expect(formatPrivacyVisibilityLabel('everyone')).toBe('Everyone');

    expect(shouldShowPublicExposureWarning({ ...DEFAULT_PRIVACY_SETTINGS })).toBe(false);
    expect(
      shouldShowPublicExposureWarning({
        ...DEFAULT_PRIVACY_SETTINGS,
        defaultVisibility: 'everyone',
      }),
    ).toBe(true);
    expect(
      shouldShowPublicExposureWarning({
        ...DEFAULT_PRIVACY_SETTINGS,
        publicProfile: true,
      }),
    ).toBe(true);

    expect(toPrivacyErrorMessage(new Error('Network offline'))).toBe('Network offline');
    expect(toPrivacyErrorMessage(null)).toBe(
      'Could not reach the server. Your privacy settings were not updated.',
    );
  });

  it('propagates API failures cleanly without returning fake saved state', async () => {
    const authenticatedRequest = jest.fn().mockRejectedValueOnce(new Error('503 Unavailable'));
    const api = new PrivacyApi({ authenticatedRequest } as unknown as AuthApiClient);
    await expect(api.updateMe({ maskRadiusM: 200 })).rejects.toThrow('503 Unavailable');
  });
});
