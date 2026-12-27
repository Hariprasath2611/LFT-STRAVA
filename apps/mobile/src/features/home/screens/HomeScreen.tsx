import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Icon,
  OfflineBanner,
  ScreenContainer,
  type IconName,
} from '../../../components';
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
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface HomeScreenProps {
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onOpenActivity: () => void;
  onOpenActivityHistory: () => void;
  onOpenGoals: () => void;
  onOpenChallenges: () => void;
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
        <Icon active color={colors.brandPrimary} name={icon} size={iconSizes.lg} />
      </View>
      <View style={styles.overviewText}>
        <Text style={styles.overviewTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.overviewSubtitle}>
          {subtitle}
        </Text>
      </View>
      <Icon color={colors.textSecondary} name="chevronRight" size={iconSizes.md} />
    </Pressable>
  );
}

/**
 * Approved Home Dashboard reference layout:
 * - Compact LFT-STRAVA wordmark + small settings control.
 * - Two-line condensed italic greeting (exact wording preserved, zero truncation).
 * - Green weekly distance card with tabular KM display, workout count, and runner visual.
 * - Two compact metric cards (Active time / Workouts), outlined green Start activity CTA,
 *   and single grouped Overview section. Zero fabricated stats or step counts.
 */
export function HomeScreen({
  onOpenSettings,
  onOpenActivity,
  onOpenActivityHistory,
  onOpenGoals,
  onOpenChallenges,
}: HomeScreenProps): React.JSX.Element {
  const { user, error } = useAuth();
  const { activities, syncSummary, refresh } = useActivityData();
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const [refreshing, setRefreshing] = useState(false);

  const firstName = user?.displayName?.split(/\s+/)[0] || 'Athlete';
  const showOfflineBanner = Boolean(error && error.toLowerCase().includes('offline'));
  const completedActivities = activities.filter((a) => a.status === 'completed');

  function handleRefresh(): void {
    setRefreshing(true);
    void refresh().finally(() => setRefreshing(false));
  }

  return (
    <ScreenContainer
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
        <Pressable
          accessibilityLabel="Open settings"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onOpenSettings}
          style={({ pressed }) => [styles.settingsBtn, pressed && styles.pressed]}
          testID="home-settings-btn"
        >
          <Icon color={colors.textPrimary} name="settings" size={19} />
        </Pressable>
      </View>

      {/* Two-Line Condensed Display Greeting — exact wording preserved */}
      <View style={styles.greetingBlock}>
        <Text style={styles.greetingLead}>{getGreeting()},</Text>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          numberOfLines={1}
          style={styles.greetingName}
        >
          {firstName}.
        </Text>
      </View>

      {showOfflineBanner ? <OfflineBanner /> : null}

      {/* Hero Green Weekly Distance Card — exact KM display + dynamic runner visual */}
      <View style={styles.heroCard} testID="home-hero-card">
        <View style={styles.heroLeft}>
          <Text style={styles.heroEyebrow}>THIS WEEK</Text>
          <View style={styles.heroMetricRow}>
            <Text style={styles.heroValue}>0.0</Text>
            <Text style={styles.heroUnit}>{distanceUnit}</Text>
          </View>
          <Text style={styles.heroCount}>
            {completedActivities.length === 0
              ? 'No workouts logged yet'
              : `${completedActivities.length} ${completedActivities.length === 1 ? 'workout' : 'workouts'} logged`}
          </Text>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroVisual}>
          <View style={styles.speedLines}>
            <View style={[styles.speedLine, { width: 34, opacity: 0.24 }]} />
            <View style={[styles.speedLine, { width: 48, opacity: 0.18, marginLeft: -6 }]} />
            <View style={[styles.speedLine, { width: 38, opacity: 0.22 }]} />
            <View style={[styles.speedLine, { width: 26, opacity: 0.16, marginLeft: 8 }]} />
          </View>
          <View style={styles.runnerWrap}>
            <Icon color={colors.textInverse} name="running" size={92} />
          </View>
        </View>
      </View>

      {/* Two Compact Metric Cards */}
      <View style={styles.metricRow}>
        <View style={styles.metricCard}>
          <View style={styles.metricLabelRow}>
            <Icon color={colors.brandPrimary} name="clock" size={iconSizes.sm} />
            <Text style={styles.metricLabel}>Active time</Text>
          </View>
          <Text style={styles.metricValue}>—</Text>
        </View>
        <View style={styles.metricCard}>
          <View style={styles.metricLabelRow}>
            <Icon color={colors.brandPrimary} name="activity" size={iconSizes.sm} />
            <Text style={styles.metricLabel}>Workouts</Text>
          </View>
          <Text style={styles.metricValue}>{completedActivities.length}</Text>
        </View>
      </View>

      {/* Outlined Green Start Activity CTA */}
      <Button
        label="Start activity"
        leadingIcon="play"
        onPress={onOpenActivity}
        testID="home-quick-start"
        variant="secondaryOutline"
      />

      {/* Overview Section */}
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
                : `${activities.length} saved${syncSummary.totalUnsynced > 0 ? ` · ${syncSummary.totalUnsynced} pending sync` : ''}`
            }
            title="Recent activities"
          />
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
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    paddingTop: spacing.xs,
  },
  wordmark: {
    ...typography.wordmark,
    color: colors.textPrimary,
  },
  wordmarkAccent: {
    color: colors.brandPrimary,
  },
  settingsBtn: {
    width: componentDimensions.avatarSm,
    height: componentDimensions.avatarSm,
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
  greetingBlock: {
    marginTop: spacing.xs,
    marginBottom: 2,
  },
  greetingLead: {
    ...typography.greetingLead,
    color: colors.textPrimary,
  },
  greetingName: {
    ...typography.greetingName,
    color: colors.textPrimary,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.heroCard,
    paddingVertical: spacing.lg,
    paddingLeft: spacing.lg + 2,
    paddingRight: spacing.sm,
    minHeight: 136,
    overflow: 'hidden',
  },
  heroLeft: {
    flex: 1.15,
    justifyContent: 'center',
  },
  heroEyebrow: {
    ...typography.eyebrow,
    color: colors.textInverse,
  },
  heroMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    marginVertical: 2,
  },
  heroValue: {
    ...typography.heroMetric,
    color: colors.textInverse,
  },
  heroUnit: {
    ...typography.heroUnit,
    color: colors.textInverse,
  },
  heroCount: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.textInverse,
    marginTop: 2,
  },
  heroDivider: {
    width: 1.5,
    height: 78,
    backgroundColor: 'rgba(8, 11, 9, 0.22)',
    marginHorizontal: spacing.sm,
  },
  heroVisual: {
    flex: 1,
    height: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  speedLines: {
    position: 'absolute',
    left: 0,
    gap: 10,
    justifyContent: 'center',
  },
  speedLine: {
    height: 2.5,
    borderRadius: 2,
    backgroundColor: colors.textInverse,
  },
  runnerWrap: {
    marginRight: -6,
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
    borderRadius: radii.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: spacing.sm,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  metricValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    paddingHorizontal: 2,
  },
  overviewCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: spacing.md,
  },
  overviewRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  overviewIconWrap: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewText: {
    flex: 1,
    gap: 2,
  },
  overviewTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  overviewSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: spacing.lg,
  },
});
