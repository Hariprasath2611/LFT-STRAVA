import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import {
  countUnresolvedConflicts,
  formatConflictCountLabel,
  formatConflictTypeLabel,
} from '../../activity/conflictPresentation';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface NotificationsScreenProps {
  onBack: () => void;
  onOpenConflictReview?: (activityId: string) => void;
}

/**
 * Displays truthful local sync counts and separates unresolved conflicts
 * from ordinary pending uploads (never duplicates notifications for the same conflict).
 */
export function NotificationsScreen({
  onBack,
  onOpenConflictReview,
}: NotificationsScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { openConflicts, syncSummary } = useActivityData();

  const unresolvedConflictCount = countUnresolvedConflicts(openConflicts);
  const ordinaryPendingCount = Math.max(0, syncSummary.totalUnsynced - syncSummary.conflict);
  const activeConflicts = openConflicts.filter(
    (c) => c.status === 'open' || c.status === 'resolving',
  );

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Activity alerts and sync updates."
        title="Notifications"
      />

      {unresolvedConflictCount > 0 ? (
        <Card style={styles.conflictCard} testID="notifications-conflict-card">
          <Badge label="Conflict needs review" tone="error" />
          <Text style={styles.syncTitle}>{formatConflictCountLabel(unresolvedConflictCount)}</Text>
          <Text style={styles.syncSubtitle}>
            Conflicts are paused until you compare both versions and choose what to keep.
          </Text>
          <View style={styles.conflictList}>
            {activeConflicts.map((conflict) => (
              <View key={conflict.id} style={styles.conflictItem}>
                <View style={styles.conflictItemText}>
                  <Text numberOfLines={1} style={styles.conflictItemTitle}>
                    {conflict.localSnapshot.title}
                  </Text>
                  <Text style={styles.syncSubtitle}>
                    {formatConflictTypeLabel(conflict.conflictType)}
                  </Text>
                </View>
                {onOpenConflictReview ? (
                  <Button
                    accessibilityLabel={`Review conflict for ${conflict.localSnapshot.title}`}
                    compact
                    label="Review"
                    onPress={() => onOpenConflictReview(conflict.activityId)}
                    variant="primary"
                  />
                ) : null}
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card style={styles.syncCard}>
        <Badge
          label="Sync status"
          tone={ordinaryPendingCount > 0 ? 'warning' : 'brand'}
        />
        <Text style={styles.syncTitle}>
          {ordinaryPendingCount === 0
            ? 'No pending uploads'
            : `${ordinaryPendingCount} ${ordinaryPendingCount === 1 ? 'workout' : 'workouts'} waiting to upload`}
        </Text>
        <Text style={styles.syncSubtitle}>
          {ordinaryPendingCount === 0
            ? unresolvedConflictCount > 0
              ? 'Resolve the conflicts above to finish syncing.'
              : 'Everything saved on this device is up to date.'
            : 'Saved offline and ready to sync when connected.'}
        </Text>
      </Card>

      {unresolvedConflictCount === 0 ? (
        <EmptyState
          description="You're all caught up."
          icon="bell"
          title="No notifications"
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  conflictCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
    gap: spacing.xs,
  },
  conflictList: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  conflictItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  conflictItemText: {
    flex: 1,
    gap: 1,
  },
  conflictItemTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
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
