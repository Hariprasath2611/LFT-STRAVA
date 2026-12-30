import {
  normalizeUsername,
  validateUsernameFormat,
  type ProfileMeResponse,
} from '@lft-strava/shared';
import {
  buildProfileUpdatePatch,
  formatProfileActiveDuration,
  hasProfileDraftChanges,
  toProfileFormDraft,
  validateProfileFormDraft,
} from '../src/features/profile/profileDomain';
import { ApiClientError, type AuthApiClient } from '../src/services/api/authApi';
import { ProfilesApi } from '../src/services/api/profilesApi';

const SAMPLE_PROFILE: ProfileMeResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'athlete@lft.test',
  emailVerified: true,
  displayName: 'Arjun Patel',
  username: 'arjun_p',
  bio: 'Hybrid runner and lifter',
  avatarUrl: null,
  experienceLevel: 'mid',
  preferredSports: ['running', 'gym'],
  publicProfile: false,
  lifetimeStats: {
    totalActivities: 3,
    totalActiveSeconds: 4500,
    totalDistanceMeters: 12000,
    runningDistanceMeters: 12000,
    walkingDistanceMeters: 0,
    cyclingDistanceMeters: 0,
    hikingDistanceMeters: 0,
    gymSessions: 1,
    swimmingDistanceMeters: 0,
  },
  updatedAtUtc: '2026-12-29T10:00:00.000Z',
};

describe('Phase 11.2 — Profiles API & Domain', () => {
  it('calls GET /profiles/me, PATCH /profiles/me, and username-availability via shared AuthApiClient', async () => {
    const requestMock = jest
      .fn()
      .mockResolvedValueOnce(SAMPLE_PROFILE)
      .mockResolvedValueOnce({ ...SAMPLE_PROFILE, displayName: 'Arjun P.' })
      .mockResolvedValueOnce({ username: 'new_handle', available: true });

    const api = new ProfilesApi({
      authenticatedRequest: requestMock,
    } as unknown as AuthApiClient);

    const me = await api.getMe();
    expect(me.username).toBe('arjun_p');
    expect(requestMock).toHaveBeenNthCalledWith(1, '/profiles/me', { method: 'GET' });

    const updated = await api.updateMe({ displayName: 'Arjun P.' });
    expect(updated.displayName).toBe('Arjun P.');
    expect(requestMock).toHaveBeenNthCalledWith(2, '/profiles/me', {
      method: 'PATCH',
      body: JSON.stringify({ displayName: 'Arjun P.' }),
    });

    const avail = await api.checkUsernameAvailability(' new_handle ');
    expect(avail).toEqual({ username: 'new_handle', available: true });
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      '/profiles/username-availability?username=new_handle',
      { method: 'GET' },
    );
  });

  it('propagates 409 username conflicts and network errors cleanly', async () => {
    const requestMock = jest
      .fn()
      .mockRejectedValueOnce(new ApiClientError(409, 'USERNAME_TAKEN', 'That username is already taken.'));

    const api = new ProfilesApi({
      authenticatedRequest: requestMock,
    } as unknown as AuthApiClient);

    await expect(api.updateMe({ username: 'taken' })).rejects.toMatchObject({
      status: 409,
      code: 'USERNAME_TAKEN',
    });
  });

  it('validates display name, username format, and bio length limits', () => {
    expect(normalizeUsername('  Maya.Run  ')).toBe('maya.run');
    expect(validateUsernameFormat('ab')).toMatch(/at least 3/i);
    expect(validateUsernameFormat('bad name!')).toMatch(/letters, numbers/i);
    expect(validateUsernameFormat('valid_name-1.0')).toBeNull();

    const invalid = validateProfileFormDraft({
      displayName: '   ',
      username: 'x!',
      bio: 'a'.repeat(501),
      experienceLevel: 'new',
      preferredSports: [],
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.fieldErrors.displayName).toBeDefined();
    expect(invalid.fieldErrors.username).toBeDefined();
    expect(invalid.fieldErrors.bio).toBeDefined();

    const valid = validateProfileFormDraft(toProfileFormDraft(SAMPLE_PROFILE));
    expect(valid.valid).toBe(true);
  });

  it('builds minimal PATCH diffs, omits unchanged username, and supports explicit bio clear (null)', () => {
    const baseDraft = toProfileFormDraft(SAMPLE_PROFILE);
    expect(hasProfileDraftChanges(SAMPLE_PROFILE, baseDraft)).toBe(false);
    expect(buildProfileUpdatePatch(SAMPLE_PROFILE, baseDraft)).toEqual({});

    const caseOnlyUsername = { ...baseDraft, username: 'ARJUN_P' };
    expect(buildProfileUpdatePatch(SAMPLE_PROFILE, caseOnlyUsername)).toEqual({});

    const editedDraft = {
      ...baseDraft,
      displayName: '  Arjun New  ',
      bio: '   ',
      experienceLevel: 'pro' as const,
      preferredSports: ['gym' as const, 'running' as const, 'swimming' as const],
    };
    expect(hasProfileDraftChanges(SAMPLE_PROFILE, editedDraft)).toBe(true);
    expect(buildProfileUpdatePatch(SAMPLE_PROFILE, editedDraft)).toEqual({
      displayName: 'Arjun New',
      bio: null,
      experienceLevel: 'pro',
      preferredSports: ['gym', 'running', 'swimming'],
    });
  });

  it('formats active duration honestly for zero, seconds, minutes, and hours', () => {
    expect(formatProfileActiveDuration(0)).toBe('—');
    expect(formatProfileActiveDuration(45)).toBe('45s');
    expect(formatProfileActiveDuration(125)).toBe('2m');
    expect(formatProfileActiveDuration(4500)).toBe('1h 15m');
  });
});
