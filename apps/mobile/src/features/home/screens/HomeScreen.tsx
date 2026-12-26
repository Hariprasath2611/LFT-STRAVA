import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  OfflineBanner,
  ProgressBar,
  ScreenContainer,
} from '../../../components';
import { colors, componentDimensions, radii, spacing, typography } from '../../../theme/tokens';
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

/**
 * Approved Home Dashboard layout (UI-desing/Home.png):
 * - NO fabricated statistics: displays honest Day-1 empty/zero states awaiting backend APIs.
 * - NO daily step tracking: deferred to v1.1 Health integration (CONF-11).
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
        <Text numberOfLines={1} style={styles.greeting}>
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
            <Icon color={colors.textPrimary} name="bell" size={20} />
          </Pressable>
          <Avatar name={user?.displayName ?? 'Athlete'} onPress={onOpenProfile} size="md" />
        </View>
      </View>

      {showOfflineBanner ? <OfflineBanner /> : null}

      {/* Hero Weekly Card (matches Home.png #39E66B block without fake stats) */}
      <Card testID="home-hero-card" variant="hero">
        <Text style={styles.heroLabel}>This week</Text>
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
          No weekly activity data yet. Stats update once tracking launches.
        </Text>
      </Card>

      {/* 2-Column KPI Summary */}
      <View style={styles.statRow}>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Active time</Text>
          <Text style={styles.statValue}>—</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Activities</Text>
          <Text style={styles.statValue}>{completedActivities.length}</Text>
        </Card>
      </View>

      {/* Goals Card (replaces deferred Daily Steps card per CONF-11) */}
      <Card
        accessibilityLabel="Fitness goals"
        onPress={onOpenGoals}
        style={styles.rowCard}
      >
        <View style={styles.rowText}>
          <Text style={styles.cardEyebrow}>Fitness goals</Text>
          <Text style={styles.cardTitle}>No active goals yet</Text>
          <Text style={styles.cardSubtitle}>
            Set distance, duration, or consistency goals when available.
          </Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      {/* Recent Activity Card */}
      <Card
        accessibilityLabel="Recent activities"
        onPress={onOpenActivityHistory}
        style={styles.rowCard}
      >
        <View style={styles.rowText}>
          <Text style={styles.cardTitle}>Recent activities</Text>
          <Text style={styles.cardSubtitle}>
            {activities.length === 0
              ? 'No recorded workouts yet. Tap to view activity history.'
              : `${activities.length} saved locally${syncSummary.totalUnsynced > 0 ? ` · ${syncSummary.totalUnsynced} pending sync` : ''}.`}
          </Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      {/* Challenges Teaser */}
      <Card
        accessibilityLabel="Challenges"
        onPress={onOpenChallenges}
        style={styles.rowCard}
      >
        <View style={styles.rowText}>
          <Text style={styles.cardEyebrow}>Challenges</Text>
          <Text style={styles.cardTitle}>Explore challenges</Text>
          <Text style={styles.cardSubtitle}>Basic challenges ship in a later milestone.</Text>
        </View>
        <Badge label="Shell" tone="neutral" />
      </Card>

      <Button
        label="Quick start activity"
        onPress={onOpenActivity}
        testID="home-quick-start"
        variant="primary"
      />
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
    ...typography.screenTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconButton: {
    width: componentDimensions.avatarMd,
    height: componentDimensions.avatarMd,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    ...typography.body,
    color: colors.textInverse,
    fontWeight: '600',
  },
  heroMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    marginBottom: spacing.xs,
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
  },
  statRow: {
    flexDirection: 'row',
    gap: componentDimensions.gridGutter,
  },
  statCard: {
    flex: 1,
    gap: spacing.xs,
  },
  statLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  statValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  cardEyebrow: {
    ...typography.label,
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  cardSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
