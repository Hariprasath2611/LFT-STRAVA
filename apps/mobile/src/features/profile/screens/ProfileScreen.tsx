import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { ProfileMeResponse } from '@lft-strava/shared';
import {
  Avatar,
  Badge,
  Button,
  ErrorState,
  Icon,
  LoadingState,
  ScreenContainer,
  type IconName,
} from '../../../components';
import { ProfilesApi } from '../../../services/api/profilesApi';
import {
  colors,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
} from '../../../theme/tokens';
import { formatDistanceValue } from '../../activity/activityFormatters';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { formatProfileActiveDuration } from '../profileDomain';

export interface ProfileScreenProps {
  onOpenSettings: () => void;
  onOpenEditProfile: () => void;
  onOpenGoals: () => void;
  onOpenActivityHistory: () => void;
  profileRevision?: number;
}

function ProfileNavRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.navRow, pressed && styles.navRowPressed]}
    >
      <View style={styles.navIconWrap}>
        <Icon active color={colors.brandPrimary} name={icon} size={22} />
      </View>
      <View style={styles.navText}>
        <Text style={styles.navTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.navSubtitle}>
          {subtitle}
        </Text>
      </View>
      <Icon color={colors.textSecondary} name="chevronRight" size={18} />
    </Pressable>
  );
}

/**
 * Authenticated Profile screen connected to `GET /api/v1/profiles/me`.
 * Displays real profile metadata, monogram avatar fallback, and real lifetime
 * activity statistics across all 6 Hybrid MVP sports (zero hardcoded totals).
 */
export function ProfileScreen({
  onOpenSettings,
  onOpenEditProfile,
  onOpenGoals,
  onOpenActivityHistory,
  profileRevision = 0,
}: ProfileScreenProps): React.JSX.Element {
  const { user, getApiClient, updateUserSummary, resendVerificationEmail, isBusy } = useAuth();
  const { distanceUnit, reduceMotion } = useAppPreferences();

  const profilesApi = useMemo(() => new ProfilesApi(getApiClient()), [getApiClient]);
  const [profile, setProfile] = useState<ProfileMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const loadProfile = useCallback(
    async (isRefresh = false): Promise<void> => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const fetched = await profilesApi.getMe();
        setProfile(fetched);
        updateUserSummary({
          displayName: fetched.displayName,
          username: fetched.username,
          experienceLevel: fetched.experienceLevel,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to load your profile right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [profilesApi, updateUserSummary],
  );

  useEffect(() => {
    void loadProfile(false);
  }, [loadProfile, profileRevision, user?.displayName, user?.username, user?.experienceLevel]);

  const displayName = profile?.displayName ?? user?.displayName ?? 'Athlete';
  const username = profile?.username ?? user?.username ?? 'athlete';
  const stats = profile?.lifetimeStats;

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      refreshControl={
        <RefreshControl
          onRefresh={() => void loadProfile(true)}
          refreshing={refreshing}
          tintColor={colors.brandPrimary}
        />
      }
      scroll
      testID="screen-profile"
    >
      {/* Compact Header matching Home */}
      <View style={styles.headerRow}>
        <Text numberOfLines={1} style={styles.eyebrow}>
          PROFILE
        </Text>
        <Pressable
          accessibilityLabel="Open settings"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onOpenSettings}
          style={({ pressed }) => [styles.gearButton, pressed && styles.pressed]}
          testID="profile-settings-btn"
        >
          <Icon color={colors.textPrimary} name="settings" size={18} />
        </Pressable>
      </View>

      {loading && !profile ? (
        <LoadingState message="Loading profile..." />
      ) : errorMessage && !profile ? (
        <ErrorState
          retryLabel="Retry"
          message={errorMessage}
          onRetry={() => void loadProfile(false)}
          title="Could not load profile"
        />
      ) : (
        <>
          {errorMessage ? (
            <ErrorState
              retryLabel="Retry"
              message={errorMessage}
              onRetry={() => void loadProfile(true)}
              title="Refresh failed"
            />
          ) : null}

          {/* Open Athlete Identity Header */}
          <View style={styles.identitySection}>
            <View style={styles.identityRow}>
              <Avatar name={displayName} size="lg" />
              <View style={styles.identityMeta}>
                <Text numberOfLines={1} style={styles.displayName}>
                  {displayName}
                </Text>
                <Text style={styles.handle}>@{username}</Text>
                <View style={styles.badgeRow}>
                  <Badge
                    label={`Level: ${profile?.experienceLevel ?? user?.experienceLevel ?? 'new'}`}
                    tone="brand"
                  />
                  <Badge
                    label={profile?.publicProfile ? 'Public' : 'Private'}
                    tone="neutral"
                  />
                  <Badge
                    label={
                      (profile?.emailVerified ?? user?.emailVerified)
                        ? 'Verified'
                        : 'Unverified email'
                    }
                    tone={
                      (profile?.emailVerified ?? user?.emailVerified)
                        ? 'brand'
                        : 'warning'
                    }
                  />
                </View>
              </View>
            </View>

            {profile?.bio ? (
              <Text style={styles.bioText} testID="profile-bio">
                {profile.bio}
              </Text>
            ) : null}

            {!(profile?.emailVerified ?? user?.emailVerified) ? (
              <Pressable
                accessibilityLabel="Resend verification email"
                accessibilityRole="button"
                disabled={isBusy}
                onPress={() => {
                  void resendVerificationEmail()
                    .then((msg) => setVerifyNotice(msg))
                    .catch(() => setVerifyNotice('Could not send email right now.'));
                }}
                style={({ pressed }) => [styles.verifyAction, pressed && styles.pressed]}
              >
                <Icon color={colors.brandPrimary} name="sync" size={iconSizes.sm} />
                <Text style={styles.verifyText}>
                  {verifyNotice ?? 'Resend verification email'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Real Lifetime Statistics 2x2 Grid */}
          {stats ? (
            <View style={styles.kpiCard} testID="profile-lifetime-stats">
              <View style={styles.kpiRow}>
                <View style={styles.kpiCell}>
                  <Text style={styles.kpiLabel}>Activities</Text>
                  <Text style={styles.kpiValue}>{stats.totalActivities}</Text>
                </View>
                <View style={styles.kpiVDivider} />
                <View style={styles.kpiCell}>
                  <Text style={styles.kpiLabel}>Distance</Text>
                  <Text style={styles.kpiValue}>
                    {formatDistanceValue(stats.totalDistanceMeters, distanceUnit)}
                  </Text>
                </View>
              </View>
              <View style={styles.kpiHDivider} />
              <View style={styles.kpiRow}>
                <View style={styles.kpiCell}>
                  <Text style={styles.kpiLabel}>Active time</Text>
                  <Text style={styles.kpiValue}>
                    {formatProfileActiveDuration(stats.totalActiveSeconds)}
                  </Text>
                </View>
                <View style={styles.kpiVDivider} />
                <View style={styles.kpiCell}>
                  <Text style={styles.kpiLabel}>Gym sessions</Text>
                  <Text style={styles.kpiValue}>{stats.gymSessions}</Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Sport Distance Breakdown */}
          {stats ? (
            <View style={styles.listCard}>
              <View style={styles.sportHeaderRow}>
                <Text style={styles.sportHeaderTitle}>Lifetime by sport</Text>
              </View>
              <View style={styles.rowDivider} />
              {(
                [
                  { label: 'Running', value: formatDistanceValue(stats.runningDistanceMeters, distanceUnit) },
                  { label: 'Walking', value: formatDistanceValue(stats.walkingDistanceMeters, distanceUnit) },
                  { label: 'Cycling', value: formatDistanceValue(stats.cyclingDistanceMeters, distanceUnit) },
                  { label: 'Hiking', value: formatDistanceValue(stats.hikingDistanceMeters, distanceUnit) },
                  { label: 'Swimming', value: formatDistanceValue(stats.swimmingDistanceMeters, distanceUnit) },
                ] as const
              ).map((item, idx) => (
                <React.Fragment key={item.label}>
                  {idx > 0 ? <View style={styles.rowDivider} /> : null}
                  <View style={styles.sportRow}>
                    <Text style={styles.sportLabel}>{item.label}</Text>
                    <Text style={styles.sportValue}>{item.value}</Text>
                  </View>
                </React.Fragment>
              ))}
              {stats.totalActivities === 0 ? (
                <>
                  <View style={styles.rowDivider} />
                  <View style={styles.emptyHintRow}>
                    <Text style={styles.emptyHintText}>
                      Complete your first workout to populate lifetime totals.
                    </Text>
                  </View>
                </>
              ) : null}
            </View>
          ) : null}

          {/* Compact Navigation List */}
          <View style={styles.listCard}>
            <ProfileNavRow
              icon="target"
              onPress={onOpenGoals}
              subtitle="Weekly distance and consistency"
              title="Goals"
            />
            <View style={styles.rowDivider} />
            <ProfileNavRow
              icon="history"
              onPress={onOpenActivityHistory}
              subtitle="All recorded workouts"
              title="Activity history"
            />
          </View>

          <Button
            label="Edit profile"
            leadingIcon="edit"
            onPress={onOpenEditProfile}
            style={styles.editBtn}
            testID="profile-edit-btn"
            variant="secondaryOutline"
          />
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 36,
    paddingTop: 2,
  },
  eyebrow: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 0.4,
    color: colors.textPrimary,
  },
  gearButton: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  identitySection: {
    gap: 10,
    paddingVertical: 4,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  identityMeta: {
    flex: 1,
    gap: 3,
  },
  displayName: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 25,
    lineHeight: 29,
    color: colors.textPrimary,
  },
  handle: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  bioText: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  verifyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    borderWidth: 1,
    borderColor: colors.brandBorder,
  },
  verifyText: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  kpiCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 16,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  kpiVDivider: {
    width: 1,
    backgroundColor: colors.borderSubtle,
  },
  kpiHDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
  kpiLabel: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  kpiValue: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 20,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  listCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    overflow: 'hidden',
  },
  sportHeaderRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sportHeaderTitle: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  sportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  sportLabel: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13.5,
    color: colors.textSecondary,
  },
  sportValue: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  emptyHintRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  emptyHintText: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  navRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  navIconWrap: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    flex: 1,
    gap: 1,
  },
  navTitle: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  navSubtitle: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 14,
  },
  editBtn: {
    minHeight: 46,
    borderRadius: 13,
  },
});
