import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface ActivityHistoryScreenProps {
  onBack: () => void;
  onOpenActivity: () => void;
}

type HistoryFilter = 'all' | 'outdoor_gps' | 'indoor_manual';

/**
 * Addresses missing Activity History screen identified in UI_UX_GAP_ANALYSIS.md (C-05).
 */
export function ActivityHistoryScreen({
  onBack,
  onOpenActivity,
}: ActivityHistoryScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [filter, setFilter] = useState<HistoryFilter>('all');

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Chronological workouts across outdoor GPS and indoor manual logs."
        title="Activity history"
      />

      <View style={styles.filterRow}>
        {(
          [
            ['all', 'All'],
            ['outdoor_gps', 'Outdoor'],
            ['indoor_manual', 'Indoor'],
          ] as const
        ).map(([key, label]) => (
          <Button
            compact
            key={key}
            label={label}
            onPress={() => setFilter(key)}
            style={styles.filterButton}
            variant={filter === key ? 'primary' : 'secondaryDark'}
          />
        ))}
      </View>

      <View style={styles.syncRow}>
        <Badge label="Sync queue: 0 pending" tone="neutral" />
        <Text style={styles.syncNote}>No local offline workouts queued.</Text>
      </View>

      <EmptyState
        actionLabel="Choose an activity"
        description={
          filter === 'all'
            ? 'Your saved activities will appear here once activity recording is enabled in a future milestone.'
            : `No ${filter === 'outdoor_gps' ? 'outdoor GPS' : 'indoor manual'} activities recorded yet.`
        }
        icon="activity"
        onAction={onOpenActivity}
        title="No activities yet"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterButton: {
    flex: 1,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  syncNote: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
