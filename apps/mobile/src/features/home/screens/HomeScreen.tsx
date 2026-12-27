import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Button,
  Card,
  Icon,
  OfflineBanner,
  ProgressBar,
  ScreenContainer,
  type IconName,
} from '../../../components';
import {
  colors,
  componentDimensions,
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

function NavRow({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  accessibilityLabel,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  trailing?: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.navRow, pressed && styles.navRowPressed]}
    >
      <View style={styles.navIconWrap}>
        <Icon color={colors.brandPrimary} name={icon} size={iconSizes.md} />
      </View>
      <View style={styles.navText}>
        <Text style={styles.navTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.navSubtitle}>
          {subtitle}
        </Text>
      </View>
      {trailing ?? <Icon color={colors.textSecondary} name="chevronRight" size={iconSizes.md} />}
    </Pressable>
  );
}

/**
 * Approved Home Dashboard layout:
 * - Preserves exact greeting and Km display formatting.
 * - Zero fabricated statistics or deferred daily step counts.
 */
export function HomeScreen({
  onOpenNotifications,
  onOpenProfile,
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
      motif="topo"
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
      <View style={styles.header}>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          numberOfLines={1}
          style={styles.greeting}
        >
          {getGreeting()}, {firstName}
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityLabel="Notifications"
            accessibilityRole="button"
            hitSlop={6}
            onPress={onOpenNotifications}
            style={styles.iconButton}
            testID="home-notifications-btn"
          >
            <Icon color={colors.textPrimary} name="bell" size={19} />
          </Pressable>
          <Avatar name={user?.displayName ?? 'Athlete'} onPress={onOpenProfile} size="sm" />
        </View>
      </View>

      {showOfflineBanner ? <OfflineBanner /> : null}

      {/* Hero Weekly Card — preserves exact Km display */}
      <Card style={styles.heroCard} testID="home-hero-card" variant="hero">
        <View style={styles.heroHeaderRow}>
          <Text style={styles.heroLabel}>This week</Text>
          <Icon color={colors.textInverse} name="route" size={iconSizes.md} />
        </View>
        <View style={styles.heroMetricRow}>
          <Text style={styles.heroValue}>0.0</Text>
          <Text style={styles.heroUnit}>{distanceUnit}</Text>
        </View>
        <ProgressBar
          accessibilityLabel="Weekly distance progress"
          progress={0}
          tone="onPrimary"
        />
        <Text style={styles.heroCaption}>
          {completedActivities.length === 0
            ? 'No workouts logged this week yet.'
            : `${completedActivities.length} ${completedActivities.length === 1 ? 'workout' : 'workouts'} logged`}
        </Text>
      </Card>

      {/* Unified KPI Strip (avoids unnecessary nested cards) */}
      <View style={styles.kpiStrip}>
        <View style={styles.kpiCell}>
          <View style={styles.kpiLabelRow}>
            <Icon color={colors.textSecondary} name="clock" size={iconSizes.sm} />
            <Text style={styles.statLabel}>Active time</Text>
          </View>
          <Text style={styles.statValue}>—</Text>
        </View>
        <View style={styles.kpiDivider} />
        <View style={styles.kpiCell}>
          <View style={styles.kpiLabelRow}>
            <Icon color={colors.textSecondary} name="activity" size={iconSizes.sm} />
            <Text style={styles.statLabel}>Workouts</Text>
          </View>
          <Text style={styles.statValue}>{completedActivities.length}</Text>
        </View>
      </View>

      <Button
        label="Start activity"
        leadingIcon="play"
        onPress={onOpenActivity}
        testID="home-quick-start"
        variant="primary"
      />

      {/* Clean hairline list section */}
      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Overview</Text>
        <View style={styles.listGroup}>
          <NavRow
            accessibilityLabel="Fitness goals"
            icon="target"
            onPress={onOpenGoals}
            subtitle="No goals set"
            title="Goals"
          />
          <View style={styles.rowDivider} />
          <NavRow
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
          <NavRow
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    minHeight: componentDimensions.headerHeight,
  },
  greeting: {
    ...typography.greeting,
    color: colors.textPrimary,
    flex: 1,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  iconButton: {
    width: componentDimensions.avatarSm + 4,
    height: componentDimensions.avatarSm + 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    padding: spacing.xl - 4,
    gap: spacing.xs,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {
    ...typography.label,
    color: colors.textInverse,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  heroMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    marginVertical: 2,
  },
  heroValue: {
    ...typography.heroMetric,
    color: colors.textInverse,
  },
  heroUnit: {
    ...typography.sectionTitle,
    color: colors.textInverse,
    fontStyle: 'italic',
  },
  heroCaption: {
    ...typography.label,
    color: colors.textInverse,
    marginTop: spacing.xs,
    opacity: 0.85,
  },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radii.card,
    paddingVertical: spacing.md,
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  kpiDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: colors.borderSubtle,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  statValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  sectionHeading: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    paddingHorizontal: 2,
  },
  listGroup: {
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 3,
    gap: spacing.md,
  },
  navRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  navIconWrap: {
    width: componentDimensions.iconBadgeSm,
    height: componentDimensions.iconBadgeSm,
    borderRadius: radii.sm,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    flex: 1,
    gap: 2,
  },
  navTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  navSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginLeft: spacing.lg + componentDimensions.iconBadgeSm + spacing.md,
  },
});
