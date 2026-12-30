import {
  PROFILE_LIMITS,
  normalizeUsername,
  validateUsernameFormat,
  type ActivityType,
  type ExperienceLevel,
  type ProfileMeResponse,
  type UpdateProfileRequest,
} from '@lft-strava/shared';

export interface ProfileFormDraft {
  displayName: string;
  username: string;
  bio: string;
  experienceLevel: ExperienceLevel;
  preferredSports: ActivityType[];
}

export interface ProfileFormValidationResult {
  valid: boolean;
  fieldErrors: {
    displayName?: string;
    username?: string;
    bio?: string;
  };
}

export function toProfileFormDraft(profile: ProfileMeResponse): ProfileFormDraft {
  return {
    displayName: profile.displayName,
    username: profile.username,
    bio: profile.bio ?? '',
    experienceLevel: profile.experienceLevel,
    preferredSports: [...profile.preferredSports],
  };
}

export function validateProfileFormDraft(draft: ProfileFormDraft): ProfileFormValidationResult {
  const fieldErrors: ProfileFormValidationResult['fieldErrors'] = {};
  const trimmedName = draft.displayName.trim();

  if (trimmedName.length < PROFILE_LIMITS.DISPLAY_NAME_MIN) {
    fieldErrors.displayName = 'Enter your name.';
  } else if (trimmedName.length > PROFILE_LIMITS.DISPLAY_NAME_MAX) {
    fieldErrors.displayName = `Name must be at most ${PROFILE_LIMITS.DISPLAY_NAME_MAX} characters.`;
  }

  const usernameError = validateUsernameFormat(draft.username);
  if (usernameError) {
    fieldErrors.username = usernameError;
  }

  if (draft.bio.trim().length > PROFILE_LIMITS.BIO_MAX) {
    fieldErrors.bio = `Bio must be at most ${PROFILE_LIMITS.BIO_MAX} characters.`;
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

function sameSportsSet(a: readonly ActivityType[], b: readonly ActivityType[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((s) => setA.has(s));
}

export function buildProfileUpdatePatch(
  initial: ProfileMeResponse,
  draft: ProfileFormDraft,
): UpdateProfileRequest {
  const patch: UpdateProfileRequest = {};
  const nextName = draft.displayName.trim();
  const nextUsername = normalizeUsername(draft.username);
  const nextBioRaw = draft.bio.trim();
  const nextBio = nextBioRaw.length === 0 ? null : nextBioRaw;

  if (nextName !== initial.displayName) {
    patch.displayName = nextName;
  }
  if (nextUsername !== normalizeUsername(initial.username)) {
    patch.username = nextUsername;
  }
  if (nextBio !== (initial.bio ?? null)) {
    patch.bio = nextBio;
  }
  if (draft.experienceLevel !== initial.experienceLevel) {
    patch.experienceLevel = draft.experienceLevel;
  }
  if (!sameSportsSet(draft.preferredSports, initial.preferredSports)) {
    patch.preferredSports = [...draft.preferredSports];
  }

  return patch;
}

export function hasProfileDraftChanges(
  initial: ProfileMeResponse | null,
  draft: ProfileFormDraft,
): boolean {
  if (!initial) return false;
  return Object.keys(buildProfileUpdatePatch(initial, draft)).length > 0;
}

export function formatProfileActiveDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '—';
  }
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${rounded}s`;
}
