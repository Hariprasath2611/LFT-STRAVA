import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ALL_ACTIVITIES,
  formatDurationSeconds,
  metersToKilometers,
  metersToMiles,
  type ActivityDomainRecord,
  type ActivitySyncStatus,
  type ActivityType,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  type BadgeTone,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';

export interface ActivityHistoryScreenProps {
  onBack: () => void;
  onOpenActivity: () => void;
}

type HistorySportFilter = 'all' | ActivityType;

const SPORT_LABELS: Record<ActivityType, string> = {
  running: 'Running',
  walking: 'Walking',
  cycling: 'Cycling',
  hiking: 'Hiking',
  gym: 'Gym',
  swimming: 'Swimming',
};

const SYNC_BADGE_TONE: Record<ActivitySyncStatus, BadgeTone> = {
  local_only: 'neutral',
  pending: 'warning',
  uploading: 'info',
  synced: 'brand',
  failed: 'error',
  conflict: 'error',
};

function formatSyncLabel(status: ActivitySyncStatus): string {
  switch (status) {
    case 'local_only':
      return 'Local only';
    case 'pending':
      return 'Sync pending';
    case 'uploading':
      return 'Uploading';
    case 'synced':
      return 'Synced';
    case 'failed':
      return 'Sync failed';
    case 'conflict':
      return 'Conflict';
  }
}

/**
 * Connected to real local SQLite repository (LocalActivityRepository).
 * Displays zero fabricated workouts — genuine empty state when no rows exist.
 */
export function ActivityHistoryScreen({
  onBack,
  onOpenActivity,
}: ActivityHistoryScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const { syncSummary, isLoading, loadError, refresh, listFiltered } = useActivityData();
  const [sportFilter, setSportFilter] = useState<HistorySportFilter>('all');
  const [items, setItems] = useState<ActivityDomainRecord[]>([]);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filtering, setFiltering] = useState(false);

  useEffect(() => {
    let mounted = true;
    setFiltering(true);
    setFilterError(null);
    void listFiltered(sportFilter === 'all' ? {} : { sportType: sportFilter })
      .then((rows) => {
        if (mounted) {
          setItems(rows);
        }
      })
      .catch((error) => {
        if (mounted) {
          setFilterError(
            error instanceof Error ? error.message : 'Unable to load local activity history.',
          );
        }
      })
      .finally(() => {
        if (mounted) {
          setFiltering(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [listFiltered, sportFilter, syncSummary.totalUnsynced]);

  const errorMessage = loadError ?? filterError;

  return (
    <ScreenContainer
      motif="topo"
      reduceMotion={reduceMotion}
      refreshControl={
        <RefreshControl
          onRefresh={() => void refresh(sportFilter === 'all' ? {} : { sportType: sportFilter })}
          refreshing={isLoading || filtering}
          tintColor={colors.brandPrimary}
        />
      }
      scroll
    >
      <ScreenHeader
        onBack={onBack}
        subtitle="Real local SQLite workout history across all six sports."
        title="Activity history"
      />

      <ScrollView
        contentContainerStyle={styles.filterRow}
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        <Button
          compact
          label="All"
          onPress={() => setSportFilter('all')}
          variant={sportFilter === 'all' ? 'primary' : 'secondaryDark'}
        />
        {ALL_ACTIVITIES.map((sport) => (
          <Button
            compact
            key={sport}
            label={SPORT_LABELS[sport]}
            onPress={() => setSportFilter(sport)}
            variant={sportFilter === sport ? 'primary' : 'secondaryDark'}
          />
        ))}
      </ScrollView>

      <View style={styles.syncRow}>
        <Badge
          label={`Sync queue: ${syncSummary.totalUnsynced} pending`}
          tone={syncSummary.failed > 0 || syncSummary.conflict > 0 ? 'error' : syncSummary.totalUnsynced > 0 ? 'warning' : 'neutral'}
        />
        <Text style={styles.syncNote}>
          {syncSummary.totalUnsynced > 0
            ? 'Unsynced workouts stay safely on this device.'
            : 'No local offline workouts queued.'}
        </Text>
      </View>

      {errorMessage ? (
        <ErrorState
          message={errorMessage}
          onRetry={() => void refresh(sportFilter === 'all' ? {} : { sportType: sportFilter })}
          title="Local database unavailable"
        />
      ) : (isLoading || filtering) && items.length === 0 ? (
        <LoadingState message="Reading local activities..." />
      ) : items.length === 0 ? (
        <EmptyState
          actionLabel="Choose an activity"
          description={
            sportFilter === 'all'
              ? 'No activities saved locally yet. Recording engines connect in subsequent milestones.'
              : `No ${SPORT_LABELS[sportFilter].toLowerCase()} activities saved locally yet.`
          }
          icon="activity"
          onAction={onOpenActivity}
          title="No activities yet"
        />
      ) : (
        <View style={styles.list}>
          {items.map((activity) => (
            <Card key={activity.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <Text numberOfLines={1} style={styles.itemTitle}>
                  {activity.title}
                </Text>
                <Badge label={formatSyncLabel(activity.syncStatus)} tone={SYNC_BADGE_TONE[activity.syncStatus]} />
              </View>
              <Text style={styles.itemMeta}>
                {SPORT_LABELS[activity.sportType]} · {activity.localDate} · {formatDurationSeconds(activity.durationSeconds)}
                {activity.sportType === 'gym'
                  ? ` · ${activity.metadata.exerciseCount ?? 0} ex · ${activity.metadata.setCount ?? 0} sets`
                  : activity.sportType === 'swimming'
                    ? ` · ${activity.metadata.lapCount ?? 0} laps · ${Math.round(activity.distanceMeters)} m`
                    : activity.distanceMeters > 0
                      ? ` · ${(distanceUnit === 'mi' ? metersToMiles(activity.distanceMeters) : metersToKilometers(activity.distanceMeters)).toFixed(2)} ${distanceUnit}`
                      : ''}
              </Text>
              <View style={styles.badgeRow}>
                <Badge label={activity.status.replaceAll('_', ' ')} tone={activity.status === 'completed' ? 'brand' : 'warning'} />
                <Badge
                  label={activity.engineType === 'outdoor_gps' ? 'Outdoor GPS' : 'Indoor Manual'}
                  tone="neutral"
                />
                <Badge label={`v${activity.version}`} tone="neutral" />
              </View>
            </Card>
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  syncNote: {
    ...typography.label,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
  },
  itemCard: {
    gap: spacing.xs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  itemMeta: {
    ...typography.label,
    color: colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
});
