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
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Activity alerts and sync updates."
        title="Notifications"
      />

      <Card style={styles.syncCard}>
        <Badge
          label="Sync status"
          tone={syncSummary.totalUnsynced > 0 ? 'warning' : 'brand'}
        />
        <Text style={styles.syncTitle}>
          {syncSummary.totalUnsynced === 0
            ? 'All workouts synced'
            : `${syncSummary.totalUnsynced} ${syncSummary.totalUnsynced === 1 ? 'workout' : 'workouts'} waiting to upload`}
        </Text>
        <Text style={styles.syncSubtitle}>
          {syncSummary.totalUnsynced === 0
            ? 'Everything saved on this device is up to date.'
            : 'Saved offline and ready to sync when connected.'}
        </Text>
      </Card>

      <EmptyState
        description="You're all caught up."
        icon="bell"
        title="No notifications"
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
