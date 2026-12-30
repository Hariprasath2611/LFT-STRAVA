import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACTIVITY_VISIBILITIES,
  ROUTE_MASKING_RADII_METERS,
  type PrivacySettingsValues,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Icon,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  ToggleRow,
} from '../../../components';
import { PrivacyApi } from '../../../services/api/privacyApi';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import {
  buildPrivacyUpdatePatch,
  formatMaskRadiusLabel,
  formatPrivacyVisibilityLabel,
  hasPrivacyChanges,
  shouldShowPublicExposureWarning,
  toPrivacyErrorMessage,
  toPrivacyFormValues,
} from '../privacyDomain';

export interface PrivacyScreenProps {
  onBack: () => void;
}

/**
 * Backend-backed Privacy screen managing `privacy_settings` via `GET/PATCH /api/v1/privacy/me`.
 * Server-side PostGIS route masking (`200 m / 500 m / 1 km`, default `500 m`) is recomputed
 * automatically on save. Never reports false success when the server update fails.
 */
export function PrivacyScreen({ onBack }: PrivacyScreenProps): React.JSX.Element {
  const { status, internalUserId, identityStatus, getApiClient } = useAuth();
  const {
    reduceMotion,
    setHideRouteStartEnd: syncLocalHideStartEnd,
    setMaskRadiusM: syncLocalMaskRadiusM,
  } = useAppPreferences();

  const verifiedUserId =
    status === 'authenticated' && identityStatus === 'verified' && internalUserId
      ? internalUserId
      : null;

  const [baseline, setBaseline] = useState<PrivacySettingsValues | null>(null);
  const [draft, setDraft] = useState<PrivacySettingsValues | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const activeUserRef = useRef<string | null>(verifiedUserId);
  const savingRef = useRef(false);

  const loadSettings = useCallback(async () => {
    if (!verifiedUserId) {
      setBaseline(null);
      setDraft(null);
      setIsLoading(false);
      setLoadError('Sign in to manage cloud privacy settings.');
      return;
    }

    const requestUserId = verifiedUserId;
    setIsLoading(true);
    setLoadError(null);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const api = new PrivacyApi(getApiClient());
      const response = await api.getMe();
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      const values = toPrivacyFormValues(response);
      setBaseline(values);
      setDraft(values);
      syncLocalHideStartEnd(values.hideRouteStartEnd);
      syncLocalMaskRadiusM(values.maskRadiusM);
    } catch (err) {
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      setBaseline(null);
      setDraft(null);
      setLoadError(toPrivacyErrorMessage(err));
    } finally {
      if (activeUserRef.current === requestUserId) {
        setIsLoading(false);
      }
    }
  }, [getApiClient, syncLocalHideStartEnd, syncLocalMaskRadiusM, verifiedUserId]);

  useEffect(() => {
    activeUserRef.current = verifiedUserId;
    void loadSettings();
  }, [loadSettings, verifiedUserId]);

  const updateDraft = useCallback(
    (partial: Partial<PrivacySettingsValues>) => {
      setSaveError(null);
      setSaveSuccess(null);
      setDraft((prev) => (prev ? { ...prev, ...partial } : prev));
    },
    [],
  );

  const handleSave = useCallback(async () => {
    if (!verifiedUserId || !baseline || !draft || savingRef.current) {
      return;
    }

    const patch = buildPrivacyUpdatePatch(baseline, draft);
    if (Object.keys(patch).length === 0) {
      return;
    }

    const requestUserId = verifiedUserId;
    savingRef.current = true;
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const api = new PrivacyApi(getApiClient());
      const updated = await api.updateMe(patch);
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      const values = toPrivacyFormValues(updated);
      setBaseline(values);
      setDraft(values);
      syncLocalHideStartEnd(values.hideRouteStartEnd);
      syncLocalMaskRadiusM(values.maskRadiusM);
      setSaveSuccess(
        values.hideRouteStartEnd
          ? `Privacy settings saved. Route start and end masked by ${formatMaskRadiusLabel(values.maskRadiusM)}.`
          : 'Privacy settings saved. Route start and end masking is off.',
      );
    } catch (err) {
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      // Do NOT update baseline or claim success on failure / offline error.
      setSaveError(toPrivacyErrorMessage(err));
    } finally {
      savingRef.current = false;
      if (activeUserRef.current === requestUserId) {
        setIsSaving(false);
      }
    }
  }, [baseline, draft, getApiClient, syncLocalHideStartEnd, syncLocalMaskRadiusM, verifiedUserId]);

  if (isLoading) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion}>
        <ScreenHeader
          onBack={onBack}
          subtitle="Manage who sees your workouts and routes."
          title="Privacy"
        />
        <LoadingState message="Loading privacy settings..." />
      </ScreenContainer>
    );
  }

  if (loadError || !draft || !baseline) {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion}>
        <ScreenHeader
          onBack={onBack}
          subtitle="Manage who sees your workouts and routes."
          title="Privacy"
        />
        <ErrorState
          message={loadError ?? 'Unable to load privacy settings.'}
          onRetry={() => void loadSettings()}
          retryLabel="Retry"
        />
      </ScreenContainer>
    );
  }

  const dirty = hasPrivacyChanges(baseline, draft);
  const showExposureWarning = shouldShowPublicExposureWarning(draft);

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-privacy"
    >
      <ScreenHeader
        onBack={onBack}
        subtitle="Manage who sees your workouts and routes."
        title="Privacy"
      />

      <Card style={styles.sectionCard}>
        <View style={styles.headerRow}>
          <Text style={styles.infoLabel}>Default visibility</Text>
          <Badge
            label={formatPrivacyVisibilityLabel(draft.defaultVisibility)}
            tone={draft.defaultVisibility === 'everyone' ? 'warning' : 'brand'}
          />
        </View>
        <View style={styles.visibilityList}>
          {ACTIVITY_VISIBILITIES.map((option) => {
            const selected = draft.defaultVisibility === option;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: isSaving }}
                disabled={isSaving}
                key={option}
                onPress={() => updateDraft({ defaultVisibility: option })}
                style={[
                  styles.visibilityOption,
                  selected ? styles.visibilityOptionSelected : null,
                  isSaving ? styles.visibilityOptionDisabled : null,
                ]}
                testID={`privacy-visibility-${option}`}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.visibilityOptionText,
                    selected ? styles.visibilityOptionTextSelected : null,
                  ]}
                >
                  {formatPrivacyVisibilityLabel(option)}
                </Text>
                {selected ? <Icon color={colors.textInverse} name="check" size={18} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Card>

      <ToggleRow
        description={
          draft.hideRouteStartEnd
            ? `Hides the first and last ${formatMaskRadiusLabel(draft.maskRadiusM)} of outdoor routes from other viewers.`
            : 'Other authorized viewers can see full route start and end locations.'
        }
        disabled={isSaving}
        icon="lock"
        label="Hide start and end"
        onValueChange={(next) => updateDraft({ hideRouteStartEnd: next })}
        value={draft.hideRouteStartEnd}
      />

      <Card style={styles.sectionCard}>
        <Text style={styles.infoLabel}>Masking radius</Text>
        <Text style={styles.helperText}>
          Routes shorter than twice this distance are fully hidden from other viewers.
        </Text>
        <View style={styles.optionRow}>
          {ROUTE_MASKING_RADII_METERS.map((radius) => (
            <Button
              compact
              disabled={!draft.hideRouteStartEnd || isSaving}
              key={radius}
              label={formatMaskRadiusLabel(radius)}
              onPress={() => updateDraft({ maskRadiusM: radius })}
              style={styles.optionBtn}
              testID={`privacy-radius-${radius}`}
              variant={draft.maskRadiusM === radius ? 'primary' : 'secondaryDark'}
            />
          ))}
        </View>
      </Card>

      <ToggleRow
        disabled={isSaving}
        icon="challenges"
        label="Show on leaderboards"
        onValueChange={(next) => updateDraft({ showOnLeaderboards: next })}
        value={draft.showOnLeaderboards}
      />

      <ToggleRow
        description="Allows athletes outside your followers to discover your profile."
        disabled={isSaving}
        icon="profile"
        label="Public profile"
        onValueChange={(next) => updateDraft({ publicProfile: next })}
        value={draft.publicProfile}
      />

      {showExposureWarning ? (
        <Card style={styles.warningCard} testID="privacy-exposure-warning">
          <Text style={styles.warningText}>
            With public visibility or a public profile enabled, non-followers can view eligible
            activities. Keep route masking on to hide your start and end locations.
          </Text>
        </Card>
      ) : null}

      {saveError ? (
        <Card style={styles.errorCard} testID="privacy-save-error">
          <Text style={styles.errorText}>{saveError}</Text>
        </Card>
      ) : null}

      {saveSuccess ? (
        <Card style={styles.successCard} testID="privacy-save-success">
          <Text style={styles.successText}>{saveSuccess}</Text>
        </Card>
      ) : null}

      <Button
        disabled={!dirty || isSaving}
        label={isSaving ? 'Saving...' : 'Save privacy settings'}
        loading={isSaving}
        onPress={() => void handleSave()}
        testID="privacy-save-btn"
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: 10,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  infoLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  helperText: {
    ...typography.label,
    color: colors.textSecondary,
  },
  optionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  optionBtn: {
    flex: 1,
  },
  visibilityList: {
    gap: spacing.xs,
  },
  visibilityOption: {
    minHeight: 46,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  visibilityOptionSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  visibilityOptionDisabled: {
    opacity: 0.6,
  },
  visibilityOptionText: {
    ...typography.button,
    color: colors.textPrimary,
  },
  visibilityOptionTextSelected: {
    color: colors.textInverse,
  },
  warningCard: {
    borderColor: colors.statusWarning,
    backgroundColor: colors.surfaceCard,
  },
  warningText: {
    ...typography.label,
    color: colors.statusWarning,
  },
  errorCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.surfaceCard,
  },
  errorText: {
    ...typography.body,
    color: colors.statusError,
  },
  successCard: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surfaceCard,
  },
  successText: {
    ...typography.body,
    color: colors.brandPrimary,
  },
});
