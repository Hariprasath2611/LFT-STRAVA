import React from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Badge,
  Card,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface NotificationsScreenProps {
  onBack: () => void;
}

/**
 * Approved Notifications layout (UI-desing/Notifications.png) — shell only.
 * Displays real local offline sync queue count from SQLite.
 */
export function NotificationsScreen({ onBack }: NotificationsScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { syncSummary } = useActivityData();

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Social alerts, goal reminders, and local sync status."
        title="Notifications"
      />

      <Card style={styles.syncCard}>
        <Badge
          label="Offline sync queue"
          tone={syncSummary.totalUnsynced > 0 ? 'warning' : 'neutral'}
        />
        <Text style={styles.syncTitle}>
          {syncSummary.totalUnsynced} {syncSummary.totalUnsynced === 1 ? 'activity' : 'activities'} pending upload
        </Text>
        <Text style={styles.syncSubtitle}>
          Offline workout recordings will surface here when the sync queue is connected.
        </Text>
      </Card>

      <EmptyState
        description="You're all caught up. In-app notification feeds arrive with the social and goals backend milestones."
        icon="bell"
        title="No notifications yet"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  syncCard: {
    gap: spacing.xs,
  },
  syncTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  syncSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
