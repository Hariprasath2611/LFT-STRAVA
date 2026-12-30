import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ALL_ACTIVITIES,
  EXPERIENCE_LEVELS,
  normalizeUsername,
  validateUsernameFormat,
  type ActivityType,
  type ExperienceLevel,
  type ProfileMeResponse,
} from '@lft-strava/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { ApiClientError } from '../../../services/api/authApi';
import { ProfilesApi } from '../../../services/api/profilesApi';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatSportLabel } from '../../activity/activityFormatters';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import {
  buildProfileUpdatePatch,
  hasProfileDraftChanges,
  toProfileFormDraft,
  validateProfileFormDraft,
  type ProfileFormDraft,
} from '../profileDomain';

export interface EditProfileScreenProps {
  onBack: () => void;
  onSaved?: () => void;
}

const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  new: 'New',
  mid: 'Mid',
  pro: 'Pro',
};

/**
 * Authenticated Edit Profile screen wired to `GET/PATCH /api/v1/profiles/me`
 * and `GET /api/v1/profiles/username-availability`.
 * Uses monogram avatar fallback (no image upload infrastructure in Phase 11.2).
 */
export function EditProfileScreen({ onBack, onSaved }: EditProfileScreenProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { user, getApiClient, updateUserSummary } = useAuth();
  const { reduceMotion } = useAppPreferences();
  const profilesApi = useMemo(() => new ProfilesApi(getApiClient()), [getApiClient]);

  const [initialProfile, setInitialProfile] = useState<ProfileMeResponse | null>(null);
  const [draft, setDraft] = useState<ProfileFormDraft>({
    displayName: user?.displayName ?? '',
    username: user?.username ?? '',
    bio: '',
    experienceLevel: user?.experienceLevel ?? 'new',
    preferredSports: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: string;
    username?: string;
    bio?: string;
  }>({});
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const inFlightRef = useRef(false);

  const loadInitialProfile = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await profilesApi.getMe();
      setInitialProfile(loaded);
      setDraft(toProfileFormDraft(loaded));
      setUsernameStatus('idle');
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load your profile right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [profilesApi]);

  useEffect(() => {
    void loadInitialProfile();
  }, [loadInitialProfile]);

  // Debounced username availability check (skips call when unchanged from current username).
  useEffect(() => {
    if (!initialProfile) {
      return;
    }
    const normalized = normalizeUsername(draft.username);
    if (normalized === normalizeUsername(initialProfile.username)) {
      setUsernameStatus('idle');
      return;
    }
    if (validateUsernameFormat(normalized)) {
      setUsernameStatus('invalid');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    const timer = setTimeout(() => {
      void profilesApi
        .checkUsernameAvailability(normalized)
        .then((res) => {
          if (cancelled) return;
          if (res.available) {
            setUsernameStatus('available');
          } else {
            setUsernameStatus(res.reason === 'invalid_format' ? 'invalid' : 'taken');
          }
        })
        .catch(() => {
          if (!cancelled) setUsernameStatus('idle');
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft.username, initialProfile, profilesApi]);

  const isDirty = hasProfileDraftChanges(initialProfile, draft);

  function handleBackPress(): void {
    if (isDirty && !saving) {
      setDiscardDialogOpen(true);
      return;
    }
    onBack();
  }

  function toggleSport(sport: ActivityType): void {
    setDraft((prev) => {
      const exists = prev.preferredSports.includes(sport);
      return {
        ...prev,
        preferredSports: exists
          ? prev.preferredSports.filter((s) => s !== sport)
          : [...prev.preferredSports, sport],
      };
    });
    setServerError(null);
  }

  async function handleSave(): Promise<void> {
    if (inFlightRef.current || !initialProfile) {
      return;
    }
    setServerError(null);

    const validation = validateProfileFormDraft(draft);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }
    if (usernameStatus === 'taken') {
      setFieldErrors((prev) => ({ ...prev, username: 'That username is already taken.' }));
      return;
    }

    const patch = buildProfileUpdatePatch(initialProfile, draft);
    if (Object.keys(patch).length === 0) {
      onBack();
      return;
    }

    setFieldErrors({});
    inFlightRef.current = true;
    setSaving(true);
    try {
      const updated = await profilesApi.updateMe(patch);
      setInitialProfile(updated);
      setDraft(toProfileFormDraft(updated));
      updateUserSummary({
        displayName: updated.displayName,
        username: updated.username,
        experienceLevel: updated.experienceLevel,
      });
      if (onSaved) {
        onSaved();
      } else {
        onBack();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setUsernameStatus('taken');
        setFieldErrors((prev) => ({ ...prev, username: 'That username is already taken.' }));
        setServerError('That username is already taken.');
      } else {
        setServerError(
          err instanceof Error ? err.message : 'Could not save profile changes. Please try again.',
        );
      }
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }

  const usernameHelper =
    usernameStatus === 'checking'
      ? 'Checking username availability...'
      : usernameStatus === 'available'
        ? 'Username is available.'
        : usernameStatus === 'taken'
          ? 'That username is already taken.'
          : '3–40 characters (letters, numbers, ., _, -).';

  return (
    <ScreenContainer
      contentStyle={{ paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) }}
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-edit-profile"
    >
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={styles.inner}>
          <ScreenHeader
            onBack={handleBackPress}
            subtitle="Update how others see you."
            title="Edit profile"
          />

          {loading ? (
            <LoadingState message="Loading profile..." />
          ) : loadError || !initialProfile ? (
            <ErrorState
              retryLabel="Retry"
              message={loadError ?? 'Unable to load profile.'}
              onRetry={() => void loadInitialProfile()}
              title="Could not load profile"
            />
          ) : (
            <>
              <View style={styles.avatarRow}>
                <Avatar name={draft.displayName || initialProfile.displayName} size="lg" />
                <View style={styles.avatarInfo}>
                  <Text style={styles.avatarTitle}>Monogram avatar</Text>
                  <Text style={styles.avatarSubtitle}>
                    Profile photo uploads are coming later.
                  </Text>
                </View>
              </View>

              {serverError ? (
                <Card style={styles.errorCard} testID="edit-profile-error">
                  <Badge label="Could not save" tone="error" />
                  <Text style={styles.errorText}>{serverError}</Text>
                </Card>
              ) : null}

              <TextField
                editable={!saving}
                error={fieldErrors.displayName}
                label="Full name"
                onChangeText={(val) => {
                  setDraft((prev) => ({ ...prev, displayName: val }));
                  if (fieldErrors.displayName) {
                    setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
                  }
                  if (serverError) setServerError(null);
                }}
                placeholder="Your name"
                testID="input-profile-name"
                value={draft.displayName}
              />

              <TextField
                autoCapitalize="none"
                autoCorrect={false}
                editable={!saving}
                error={fieldErrors.username}
                helperText={usernameHelper}
                label="Username"
                onChangeText={(val) => {
                  setDraft((prev) => ({ ...prev, username: val }));
                  if (fieldErrors.username) {
                    setFieldErrors((prev) => ({ ...prev, username: undefined }));
                  }
                  if (serverError) setServerError(null);
                }}
                placeholder="username"
                testID="input-profile-username"
                value={draft.username}
              />

              <TextField
                editable={!saving}
                error={fieldErrors.bio}
                helperText="Optional, up to 500 characters."
                label="Bio"
                multiline
                onChangeText={(val) => {
                  setDraft((prev) => ({ ...prev, bio: val }));
                  if (fieldErrors.bio) {
                    setFieldErrors((prev) => ({ ...prev, bio: undefined }));
                  }
                  if (serverError) setServerError(null);
                }}
                placeholder="A line about how you train"
                testID="input-profile-bio"
                value={draft.bio}
              />

              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Experience level</Text>
                <View style={styles.chipRow}>
                  {EXPERIENCE_LEVELS.map((level) => {
                    const selected = draft.experienceLevel === level;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={saving}
                        key={level}
                        onPress={() => setDraft((prev) => ({ ...prev, experienceLevel: level }))}
                        style={[styles.chip, selected && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {EXPERIENCE_LABELS[level]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Preferred sports</Text>
                <View style={styles.chipRow}>
                  {ALL_ACTIVITIES.map((sport) => {
                    const selected = draft.preferredSports.includes(sport);
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={saving}
                        key={sport}
                        onPress={() => toggleSport(sport)}
                        style={[styles.chip, selected && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {formatSportLabel(sport)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <TextField
                editable={false}
                helperText="Email changes aren't available yet."
                label="Email"
                value={initialProfile.email}
              />

              <Button
                disabled={saving || usernameStatus === 'checking' || usernameStatus === 'taken'}
                label="Save changes"
                loading={saving}
                onPress={() => void handleSave()}
                testID="edit-profile-save"
                variant="primary"
              />
              <Button
                disabled={saving}
                label="Cancel"
                onPress={handleBackPress}
                variant="secondaryOutline"
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      <ConfirmDialog
        confirmLabel="Discard"
        destructive
        message="You have unsaved profile changes. Discard them?"
        onCancel={() => setDiscardDialogOpen(false)}
        onConfirm={() => {
          setDiscardDialogOpen(false);
          onBack();
        }}
        title="Discard changes?"
        visible={discardDialogOpen}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: {
    gap: spacing.md,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarInfo: {
    flex: 1,
    gap: 2,
  },
  avatarTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  avatarSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipSelected: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  chipTextSelected: {
    color: colors.textInverse,
  },
  errorCard: {
    gap: spacing.xs,
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  errorText: {
    ...typography.body,
    color: colors.statusError,
  },
});
