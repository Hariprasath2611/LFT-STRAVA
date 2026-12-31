import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { HomeSummaryResponse } from '@lft-strava/shared';
import {
  Button,
  Icon,
  OfflineBanner,
  ScreenContainer,
  type IconName,
} from '../../../components';
import { AnalyticsApi } from '../../../services/api/analyticsApi';
import {
  colors,
  componentDimensions,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
  typography,
} from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import {
  formatActivityDuration,
  formatDistanceValue,
  formatSportLabel,
} from '../../activity/activityFormatters';
import {
  countUnresolvedConflicts,
  formatConflictCountLabel,
} from '../../activity/conflictPresentation';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import {
  computeHomeDashboardRollups,
  formatActiveTimeCompact,
  formatLatestWorkoutTimestamp,
  formatWeeklyDistanceValue,
  getLocalWeekBounds,
  getNotificationBadgeCount,
} from '../homeRollups';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const HERO_RUNNER_IMAGE = require('../../../../assets/hero-runner.png');

export interface HomeScreenProps {
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onOpenActivity: () => void;
  onOpenActivityHistory: () => void;
  onOpenActivityDetail?: (activityId: string) => void;
  onOpenGoals: () => void;
  onOpenChallenges: () => void;
  onOpenConflicts?: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function OverviewRow({
  icon,
  title,
  subtitle,
  onPress,
  accessibilityLabel,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
  accessibilityLabel: string;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.overviewRow, pressed && styles.overviewRowPressed]}
    >
      <View style={styles.overviewIconWrap}>
        <Icon active color={colors.brandPrimary} name={icon} size={22} />
      </View>
      <View style={styles.overviewText}>
        <Text style={styles.overviewTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.overviewSubtitle}>
          {subtitle}
        </Text>
      </View>
      <Icon color={colors.textSecondary} name="chevronRight" size={18} />
    </Pressable>
  );
}

/**
 * Compact Home Dashboard matching the approved LFT-STRAVA visual reference:
 * - Compact LFT-STRAVA wordmark + Settings gear.
 * - Controlled two-line italic condensed greeting (exact wording preserved).
 * - #39E66B weekly distance hero card with tabular KM metric, workout count, and bundled runner silhouette.
 * - Two compact side-by-side metric cards (Active time / Workouts).
 * - Solid #39E66B Start activity button with dark text & play icon.
 * - Unified compact Overview card with thin separators.
 * - Zero fabricated stats or step counts.
 */
export function HomeScreen({
  onOpenNotifications,
  onOpenSettings,
  onOpenActivity,
  onOpenActivityHistory,
  onOpenActivityDetail,
  onOpenGoals,
  onOpenChallenges,
  onOpenConflicts,
}: HomeScreenProps): React.JSX.Element {
  const { status, internalUserId, identityStatus, user, error, getApiClient } = useAuth();
  const { activities, openConflicts, syncSummary, isOffline, refresh } = useActivityData();
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const [refreshing, setRefreshing] = useState(false);
  const [serverSummary, setServerSummary] = useState<HomeSummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const activeUserRef = useRef<string | null>(null);

  const verifiedUserId =
    status === 'authenticated' && identityStatus === 'verified' && internalUserId
      ? internalUserId
      : null;

  const firstName = user?.displayName?.split(/\s+/)[0] || 'Athlete';
  const showOfflineBanner =
    isOffline || Boolean(error && error.toLowerCase().includes('offline'));
  const unresolvedConflictCount = countUnresolvedConflicts(openConflicts);
  const ordinaryPendingCount = Math.max(0, syncSummary.totalUnsynced - syncSummary.conflict);
  const notificationCount = getNotificationBadgeCount({
    unresolvedConflictCount,
    ordinaryPendingCount,
  });

  const localRollups = useMemo(
    () => computeHomeDashboardRollups(activities),
    [activities],
  );

  const fetchServerSummary = useCallback(async () => {
    if (!verifiedUserId) {
      setServerSummary(null);
      setSummaryError(null);
      return;
    }
    const requestUserId = verifiedUserId;
    const bounds = getLocalWeekBounds();
    try {
      const api = new AnalyticsApi(getApiClient());
      const res = await api.getHomeSummary({
        weekStartUtc: bounds.weekStartUtc,
        weekEndUtc: bounds.weekEndUtc,
      });
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      setServerSummary(res);
      setSummaryError(null);
    } catch {
      if (activeUserRef.current !== requestUserId) {
        return;
      }
      // Stay truthful: fall back cleanly to local rollups without hiding workouts.
      setSummaryError('Showing local workout totals.');
    }
  }, [getApiClient, verifiedUserId]);

  useEffect(() => {
    activeUserRef.current = verifiedUserId;
    setServerSummary(null);
    setSummaryError(null);
    if (verifiedUserId && !isOffline) {
      void fetchServerSummary();
    }
  }, [fetchServerSummary, isOffline, verifiedUserId]);

  // Prefer server summary only when online and no local uploads are pending; otherwise use local rollups.
  const useServerRollups = Boolean(
    serverSummary && !isOffline && ordinaryPendingCount === 0 && unresolvedConflictCount === 0,
  );
  const weeklyDistanceMeters = useServerRollups
    ? serverSummary!.weeklyDistanceMeters
    : localRollups.weeklyDistanceMeters;
  const weeklyActiveSeconds = useServerRollups
    ? serverSummary!.weeklyActiveSeconds
    : localRollups.weeklyActiveSeconds;
  const weeklyWorkoutCount = useServerRollups
    ? serverSummary!.weeklyWorkoutCount
    : localRollups.weeklyWorkoutCount;
  const latestWorkout = localRollups.latestWorkout ?? serverSummary?.latestWorkout ?? null;
  const canOpenLatestDetail = Boolean(
    latestWorkout &&
      onOpenActivityDetail &&
      activities.some((a) => a.id === latestWorkout.id && a.deletedAtUtc === null),
  );

  function handleRefresh(): void {
    setRefreshing(true);
    void Promise.all([refresh(), verifiedUserId ? fetchServerSummary() : Promise.resolve()]).finally(
      () => setRefreshing(false),
    );
  }

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      refreshControl={
        <RefreshControl
          onRefresh={handleRefresh}
          refreshing={refreshing}
          tintColor={colors.brandPrimary}
        />
      }
      scroll
      testID="screen-home"
    >
      {/* Compact Brand Header */}
      <View style={styles.brandBar}>
        <Text style={styles.wordmark}>
          LFT-<Text style={styles.wordmarkAccent}>STRAVA</Text>
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityLabel={
              notificationCount > 0
                ? `Notifications, ${notificationCount} unread`
                : 'Notifications'
            }
            accessibilityRole="button"
            hitSlop={8}
            onPress={onOpenNotifications}
            style={({ pressed }) => [styles.settingsBtn, pressed && styles.pressed]}
            testID="home-notifications-btn"
          >
            <Icon color={colors.textPrimary} name="bell" size={18} />
            {notificationCount > 0 ? (
              <View style={styles.bellBadge} testID="home-notifications-badge">
                <Text style={styles.bellBadgeText}>
                  {notificationCount > 9 ? '9+' : String(notificationCount)}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityLabel="Open settings"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onOpenSettings}
            style={({ pressed }) => [styles.settingsBtn, pressed && styles.pressed]}
            testID="home-settings-btn"
          >
            <Icon color={colors.textPrimary} name="settings" size={18} />
          </Pressable>
        </View>
      </View>

      {/* Controlled Two-Line Condensed Italic Greeting */}
      <View style={styles.greetingBlock}>
        <Text style={styles.greetingLead}>{getGreeting()},</Text>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          numberOfLines={1}
          style={styles.greetingName}
        >
          {firstName}.
        </Text>
      </View>

      {showOfflineBanner ? <OfflineBanner /> : null}

      {/* Hero Green Weekly Distance Card with Bundled Runner Silhouette */}
      <View style={styles.heroCard} testID="home-hero-card">
        <View style={styles.heroLeft}>
          <Text style={styles.heroEyebrow}>THIS WEEK</Text>
          <View style={styles.heroMetricRow}>
            <Text style={styles.heroValue} testID="home-weekly-distance">
              {formatWeeklyDistanceValue(weeklyDistanceMeters, distanceUnit)}
            </Text>
            <Text style={styles.heroUnit}>{distanceUnit}</Text>
          </View>
          <Text style={styles.heroCount}>
            {weeklyWorkoutCount === 0
              ? 'No workouts this week'
              : `${weeklyWorkoutCount} ${weeklyWorkoutCount === 1 ? 'workout' : 'workouts'} this week`}
          </Text>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroVisual}>
          <Image
            accessibilityIgnoresInvertColors
            resizeMode="contain"
            source={HERO_RUNNER_IMAGE}
            style={styles.runnerImage}
          />
        </View>
      </View>

      {summaryError && !showOfflineBanner ? (
        <Text style={styles.rollupHint}>{summaryError}</Text>
      ) : null}

      {/* Two Compact Side-by-Side Metric Cards */}
      <View style={styles.metricRow}>
        <View style={styles.metricCard}>
          <View style={styles.metricLabelRow}>
            <Icon color={colors.brandPrimary} name="clock" size={iconSizes.xs + 1} />
            <Text style={styles.metricLabel}>Active time</Text>
          </View>
          <Text style={styles.metricValue} testID="home-weekly-active-time">
            {formatActiveTimeCompact(weeklyActiveSeconds)}
          </Text>
        </View>
        <View style={styles.metricCard}>
          <View style={styles.metricLabelRow}>
            <Icon color={colors.brandPrimary} name="activity" size={iconSizes.xs + 1} />
            <Text style={styles.metricLabel}>Workouts</Text>
          </View>
          <Text style={styles.metricValue} testID="home-weekly-workouts">
            {weeklyWorkoutCount}
          </Text>
        </View>
      </View>

      {/* Solid Athletic-Green Start Activity Button */}
      <Button
        label="Start activity"
        leadingIcon="play"
        onPress={onOpenActivity}
        style={styles.startButton}
        testID="home-quick-start"
        variant="primary"
      />

      {/* Latest Completed Workout Card */}
      {latestWorkout ? (
        <Pressable
          accessibilityLabel={`Latest workout: ${latestWorkout.title}`}
          accessibilityRole="button"
          onPress={() => {
            if (canOpenLatestDetail && onOpenActivityDetail) {
              onOpenActivityDetail(latestWorkout.id);
            } else {
              onOpenActivityHistory();
            }
          }}
          style={({ pressed }) => [styles.latestCard, pressed && styles.overviewRowPressed]}
          testID="home-latest-workout-card"
        >
          <View style={styles.latestIconWrap}>
            <Icon color={colors.brandPrimary} name={latestWorkout.sportType} size={20} />
          </View>
          <View style={styles.overviewText}>
            <Text style={styles.latestEyebrow}>
              LATEST · {formatSportLabel(latestWorkout.sportType).toUpperCase()}
            </Text>
            <Text numberOfLines={1} style={styles.overviewTitle}>
              {latestWorkout.title || formatSportLabel(latestWorkout.sportType)}
            </Text>
            <Text numberOfLines={1} style={styles.overviewSubtitle}>
              {formatLatestWorkoutTimestamp(latestWorkout.startedAtUtc)}
              {latestWorkout.activeSeconds > 0
                ? ` · ${formatActivityDuration(latestWorkout.activeSeconds)}`
                : ''}
              {latestWorkout.sportType !== 'gym' && latestWorkout.distanceMeters > 0
                ? ` · ${formatDistanceValue(latestWorkout.distanceMeters, distanceUnit)}`
                : ''}
            </Text>
          </View>
          <Icon color={colors.textSecondary} name="chevronRight" size={18} />
        </Pressable>
      ) : null}

      {/* Compact Overview Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Overview</Text>
        <View style={styles.overviewCard}>
          <OverviewRow
            accessibilityLabel="Fitness goals"
            icon="target"
            onPress={onOpenGoals}
            subtitle="No goals set"
            title="Goals"
          />
          <View style={styles.rowDivider} />
          <OverviewRow
            accessibilityLabel="Recent activities"
            icon="history"
            onPress={onOpenActivityHistory}
            subtitle={
              activities.length === 0
                ? 'No workouts logged yet'
                : `${activities.length} saved${
                    unresolvedConflictCount > 0
                      ? ` · ${formatConflictCountLabel(unresolvedConflictCount)}`
                      : ordinaryPendingCount > 0
                        ? ` · ${ordinaryPendingCount} pending sync`
                        : ''
                  }`
            }
            title="Recent activities"
          />
          {unresolvedConflictCount > 0 && onOpenConflicts ? (
            <>
              <View style={styles.rowDivider} />
              <OverviewRow
                accessibilityLabel="Review sync conflicts"
                icon="alert"
                onPress={onOpenConflicts}
                subtitle="Tap to compare and resolve"
                title={formatConflictCountLabel(unresolvedConflictCount)}
              />
            </>
          ) : null}
          <View style={styles.rowDivider} />
          <OverviewRow
            accessibilityLabel="Challenges"
            icon="challenges"
            onPress={onOpenChallenges}
            subtitle="Coming soon"
            title="Challenges"
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: 10,
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  wordmark: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 0.4,
    color: colors.textPrimary,
  },
  wordmarkAccent: {
    color: colors.brandPrimary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingsBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.bgCanvas,
  },
  bellBadgeText: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 9,
    lineHeight: 11,
    color: colors.textInverse,
    fontVariant: ['tabular-nums'],
  },
  rollupHint: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 11.5,
    lineHeight: 15,
    color: colors.textSecondary,
    paddingHorizontal: 2,
  },
  latestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  latestIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  latestEyebrow: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 0.6,
    color: colors.brandPrimary,
  },
  pressed: {
    opacity: 0.78,
  },
  greetingBlock: {
    marginTop: 2,
    marginBottom: 2,
  },
  greetingLead: {
    fontFamily: fontFamilies.displayRegularItalic,
    fontSize: 24,
    lineHeight: 27,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  greetingName: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 27,
    lineHeight: 30,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandPrimary,
    borderRadius: 18,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 10,
    minHeight: 124,
    overflow: 'hidden',
  },
  heroLeft: {
    flex: 1.15,
    justifyContent: 'center',
  },
  heroEyebrow: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 12,
    lineHeight: 15,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textInverse,
  },
  heroMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    marginVertical: 2,
  },
  heroValue: {
    fontFamily: fontFamilies.displayBlackItalic,
    fontSize: 46,
    lineHeight: 49,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    color: colors.textInverse,
  },
  heroUnit: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.2,
    color: colors.textInverse,
  },
  heroCount: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textInverse,
    marginTop: 2,
  },
  heroDivider: {
    width: 1,
    height: 70,
    backgroundColor: 'rgba(8, 11, 9, 0.2)',
    marginHorizontal: 10,
  },
  heroVisual: {
    flex: 1,
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
  },
  runnerImage: {
    width: '100%',
    height: 104,
  },
  metricRow: {
    flexDirection: 'row',
    gap: componentDimensions.gridGutter,
  },
  metricCard: {
    flex: 1,
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 5,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metricLabel: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  metricValue: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 21,
    lineHeight: 25,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  startButton: {
    minHeight: 46,
    borderRadius: 13,
    marginTop: 2,
  },
  section: {
    gap: 8,
    marginTop: 4,
  },
  sectionTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.textPrimary,
    paddingHorizontal: 2,
  },
  overviewCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    overflow: 'hidden',
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  overviewRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  overviewIconWrap: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewText: {
    flex: 1,
    gap: 1,
  },
  overviewTitle: {
    ...typography.cardTitle,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  overviewSubtitle: {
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
});
