import type {
  ActivityVisibility,
  PrivacySettingsResponse,
  PrivacySettingsValues,
  RouteMaskingRadiusMeters,
  UpdatePrivacySettingsRequest,
} from '@lft-strava/shared';

export function formatMaskRadiusLabel(meters: RouteMaskingRadiusMeters): string {
  return meters === 1000 ? '1 km' : `${meters} m`;
}

export function formatPrivacyVisibilityLabel(visibility: ActivityVisibility): string {
  switch (visibility) {
    case 'everyone':
      return 'Everyone';
    case 'only_me':
      return 'Only me';
    case 'followers_only':
    default:
      return 'Followers only';
  }
}

export function toPrivacyFormValues(
  response: PrivacySettingsResponse,
): PrivacySettingsValues {
  return {
    defaultVisibility: response.defaultVisibility,
    hideRouteStartEnd: response.hideRouteStartEnd,
    maskRadiusM: response.maskRadiusM,
    showOnLeaderboards: response.showOnLeaderboards,
    publicProfile: response.publicProfile,
  };
}

/**
 * Builds a minimal partial PATCH payload containing only fields that changed
 * from the last server-confirmed privacy settings.
 */
export function buildPrivacyUpdatePatch(
  baseline: PrivacySettingsValues,
  draft: PrivacySettingsValues,
): UpdatePrivacySettingsRequest {
  const patch: UpdatePrivacySettingsRequest = {};
  if (draft.defaultVisibility !== baseline.defaultVisibility) {
    patch.defaultVisibility = draft.defaultVisibility;
  }
  if (draft.hideRouteStartEnd !== baseline.hideRouteStartEnd) {
    patch.hideRouteStartEnd = draft.hideRouteStartEnd;
  }
  if (draft.maskRadiusM !== baseline.maskRadiusM) {
    patch.maskRadiusM = draft.maskRadiusM;
  }
  if (draft.showOnLeaderboards !== baseline.showOnLeaderboards) {
    patch.showOnLeaderboards = draft.showOnLeaderboards;
  }
  if (draft.publicProfile !== baseline.publicProfile) {
    patch.publicProfile = draft.publicProfile;
  }
  return patch;
}

export function hasPrivacyChanges(
  baseline: PrivacySettingsValues,
  draft: PrivacySettingsValues,
): boolean {
  return Object.keys(buildPrivacyUpdatePatch(baseline, draft)).length > 0;
}

export function shouldShowPublicExposureWarning(values: PrivacySettingsValues): boolean {
  return values.defaultVisibility === 'everyone' || values.publicProfile;
}

export function toPrivacyErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'Could not reach the server. Your privacy settings were not updated.';
}
