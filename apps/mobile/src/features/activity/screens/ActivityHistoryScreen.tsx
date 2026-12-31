import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ALL_ACTIVITIES,
  type ActivityDomainRecord,
  type ActivityHistoryFilter,
  type ActivitySyncStatus,
  type ActivityType,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  type BadgeTone,
} from '../../../components';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { buildDateRangeFilterBounds } from '../../home/homeRollups';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';
import {
  formatActivityDuration,
  formatDistanceValue,
  formatSportLabel,
  formatSyncStatusLabel,
} from '../activityFormatters';
import {
  countUnresolvedConflicts,
  formatConflictCountLabel,
  resolveAuthoritativeSyncStatus,
} from '../conflictPresentation';

export interface ActivityHistoryScreenProps {
  onBack: () => void;
  onOpenActivity: () => void;
  onOpenDetail: (activityId: string) => void;
  onOpenConflictReview?: (activityId: string) => void;
  initialFilter?: 'all' | 'conflicts';
}

type HistorySportFilter = 'all' | 'conflicts' | ActivityType;

const SYNC_BADGE_TONE: Record<ActivitySyncStatus, BadgeTone> = {
  local_only: 'neutral',
  pending: 'warning',
  uploading: 'info',
  synced: 'brand',
  failed: 'error',
  conflict: 'error',
};

/**
 * Connected to real local SQLite repository (LocalActivityRepository).
 * Tapping any activity opens its persisted ActivityDetailScreen.
 */
export function ActivityHistoryScreen({
  onBack,
  onOpenActivity,
  onOpenDetail,
  onOpenConflictReview,
  initialFilter = 'all',
}: ActivityHistoryScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const {
    openConflicts,
    syncSummary,
    isLoading,
    isSyncing,
    isOffline,
    lastSyncError,
    loadError,
    refresh,
    syncNow,
    listFiltered,
  } = useActivityData();
  const [sportFilter, setSportFilter] = useState<HistorySportFilter>(initialFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<'all' | 'week' | '30d'>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [items, setItems] = useState<ActivityDomainRecord[]>([]);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filtering, setFiltering] = useState(false);

  const openConflictActivityIds = new Set(openConflicts.map((c) => c.activityId));
  const unresolvedConflictCount = countUnresolvedConflicts(openConflicts);
  const ordinaryPendingCount = Math.max(0, syncSummary.totalUnsynced - syncSummary.conflict);
  const hasActiveFilters =
    sportFilter !== 'all' || searchQuery.trim().length > 0 || dateRange !== 'all';

  const activeRepoFilter = useMemo<ActivityHistoryFilter>(() => {
    const dateBounds = buildDateRangeFilterBounds(dateRange);
    return {
      ...(sportFilter !== 'all' && sportFilter !== 'conflicts' ? { sportType: sportFilter } : {}),
      ...(dateBounds.dateFrom ? { dateFrom: dateBounds.dateFrom } : {}),
      ...(dateBounds.dateTo ? { dateTo: dateBounds.dateTo } : {}),
      ...(searchQuery.trim().length > 0 ? { searchQuery: searchQuery.trim() } : {}),
      sortOrder,
    };
  }, [dateRange, searchQuery, sortOrder, sportFilter]);

  useEffect(() => {
    setSportFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    let mounted = true;
    setFiltering(true);
    setFilterError(null);
    void listFiltered(activeRepoFilter)
      .then((rows) => {
        if (!mounted) {
          return;
        }
        if (sportFilter === 'conflicts') {
          const conflictSet = new Set(openConflicts.map((c) => c.activityId));
          setItems(rows.filter((r) => conflictSet.has(r.id) || r.syncStatus === 'conflict'));
        } else {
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
  }, [activeRepoFilter, listFiltered, openConflicts, sportFilter, syncSummary.totalUnsynced]);

  const errorMessage = loadError ?? filterError;
  const activeRefreshFilter = activeRepoFilter;

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      refreshControl={
        <RefreshControl
          onRefresh={() => void refresh(activeRefreshFilter)}
          refreshing={isLoading || filtering}
          tintColor={colors.brandPrimary}
        />
      }
      scroll
    >
      <ScreenHeader
        onBack={onBack}
        subtitle="Your saved workouts."
        title="Activity history"
      />

      {unresolvedConflictCount > 0 ? (
        <Card style={styles.conflictBanner} testID="history-conflict-banner">
          <View style={styles.conflictBannerRow}>
            <View style={styles.conflictBannerText}>
              <Icon color={colors.statusError} name="alert" size={18} />
              <Text style={styles.conflictBannerTitle}>
                {formatConflictCountLabel(unresolvedConflictCount)}
              </Text>
            </View>
            {onOpenConflictReview && openConflicts[0] ? (
              <Button
                accessibilityLabel="Review first open conflict"
                compact
                label="Review"
                onPress={() => onOpenConflictReview(openConflicts[0]!.activityId)}
                variant="primary"
              />
            ) : null}
          </View>
          <Text style={styles.conflictBannerNote}>
            Conflicts are not ordinary uploads. Review before overwriting.
          </Text>
        </Card>
      ) : null}

      <View style={styles.searchBar}>
        <Icon color={colors.textSecondary} name="search" size={18} />
        <TextInput
          accessibilityLabel="Search workouts by title or notes"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setSearchQuery}
          placeholder="Search workouts by title or notes"
          placeholderTextColor={colors.textSecondary}
          returnKeyType="search"
          style={styles.searchInput}
          testID="history-search-input"
          value={searchQuery}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setSearchQuery('')}
            testID="history-search-clear"
          >
            <Icon color={colors.textSecondary} name="close" size={18} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.filterRow}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
      >
        <Button
          compact
          label="All"
          onPress={() => setSportFilter('all')}
          variant={sportFilter === 'all' ? 'primary' : 'secondaryDark'}
        />
        {unresolvedConflictCount > 0 || sportFilter === 'conflicts' ? (
          <Button
            compact
            label={unresolvedConflictCount > 0 ? `Conflicts (${unresolvedConflictCount})` : 'Conflicts'}
            onPress={() => setSportFilter('conflicts')}
            variant={sportFilter === 'conflicts' ? 'destructive' : 'secondaryDark'}
          />
        ) : null}
        {ALL_ACTIVITIES.map((sport) => (
          <Button
            compact
            key={sport}
            label={formatSportLabel(sport)}
            onPress={() => setSportFilter(sport)}
            variant={sportFilter === sport ? 'primary' : 'secondaryDark'}
          />
        ))}
      </ScrollView>

      <View style={styles.secondaryFilterRow}>
        <Button
          compact
          label="All time"
          onPress={() => setDateRange('all')}
          variant={dateRange === 'all' ? 'primary' : 'secondaryDark'}
        />
        <Button
          compact
          label="This week"
          onPress={() => setDateRange('week')}
          variant={dateRange === 'week' ? 'primary' : 'secondaryDark'}
        />
        <Button
          compact
          label="30 days"
          onPress={() => setDateRange('30d')}
          variant={dateRange === '30d' ? 'primary' : 'secondaryDark'}
        />
        <Button
          compact
          label={sortOrder === 'desc' ? 'Newest' : 'Oldest'}
          leadingIcon={sortOrder === 'desc' ? 'arrowDown' : 'arrowUp'}
          onPress={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
          testID="history-sort-toggle"
          variant="secondaryDark"
        />
      </View>

      <View style={styles.syncRow}>
        <Badge
          label={
            isSyncing
              ? 'Syncing...'
              : isOffline
                ? `Offline · ${ordinaryPendingCount} pending`
                : syncSummary.failed > 0 && ordinaryPendingCount === syncSummary.failed
                  ? `${syncSummary.failed} failed sync`
                  : ordinaryPendingCount > 0
                    ? `${ordinaryPendingCount} pending sync`
                    : unresolvedConflictCount > 0
                      ? formatConflictCountLabel(unresolvedConflictCount)
                      : 'All synced'
          }
          tone={
            isSyncing
              ? 'info'
              : syncSummary.failed > 0 || unresolvedConflictCount > 0
                ? 'error'
                : ordinaryPendingCount > 0 || isOffline
                  ? 'warning'
                  : 'neutral'
          }
        />
        {ordinaryPendingCount > 0 || isOffline ? (
          <Button
            compact
            disabled={isSyncing}
            label={isSyncing ? 'Syncing' : 'Sync now'}
            leadingIcon="sync"
            onPress={() => void syncNow()}
            variant="secondaryDark"
          />
        ) : null}
        <Text style={styles.syncNote}>
          {isOffline
            ? 'Saved on this device until you reconnect.'
            : lastSyncError
              ? lastSyncError
              : unresolvedConflictCount > 0
                ? 'Conflicts require review.'
                : ordinaryPendingCount > 0
                  ? 'Waiting to upload.'
                  : 'Up to date.'}
        </Text>
      </View>

      {errorMessage ? (
        <ErrorState
          message={errorMessage}
          onRetry={() => void refresh(activeRefreshFilter)}
          title="Couldn't load workouts"
        />
      ) : (isLoading || filtering) && items.length === 0 ? (
        <LoadingState message="Loading workouts..." />
      ) : items.length === 0 ? (
        <EmptyState
          actionLabel={hasActiveFilters ? 'Clear filters' : 'Start a workout'}
          description={
            sportFilter === 'conflicts'
              ? 'No unresolved conflicts right now.'
              : searchQuery.trim().length > 0
                ? `No saved workouts match "${searchQuery.trim()}".`
                : dateRange !== 'all'
                  ? 'No workouts found in the selected date range.'
                  : sportFilter === 'all'
                    ? 'Nothing logged yet. Start your first workout.'
                    : `No ${formatSportLabel(sportFilter).toLowerCase()} workouts yet.`
          }
          icon={sportFilter === 'conflicts' ? 'check' : searchQuery.trim() ? 'search' : 'activity'}
          onAction={
            hasActiveFilters
              ? () => {
                  setSportFilter('all');
                  setSearchQuery('');
                  setDateRange('all');
                }
              : onOpenActivity
          }
          title={
            sportFilter === 'conflicts'
              ? 'No conflicts'
              : hasActiveFilters
                ? 'No matching workouts'
                : 'No workouts yet'
          }
        />
      ) : (
        <View style={styles.list}>
          {items.map((activity) => {
            const effectiveStatus = resolveAuthoritativeSyncStatus({
              activitySyncStatus: activity.syncStatus,
              hasOpenConflict: openConflictActivityIds.has(activity.id),
            });
            return (
              <Card
                accessibilityLabel={`Open details for ${activity.title}`}
                key={activity.id}
                onPress={() => onOpenDetail(activity.id)}
                style={styles.itemCard}
              >
                <View style={styles.itemHeader}>
                  <View style={styles.sportIconWrap}>
                    <Icon color={colors.brandPrimary} name={activity.sportType} size={18} />
                  </View>
                  <Text numberOfLines={1} style={styles.itemTitle}>
                    {activity.title}
                  </Text>
                  <Badge
                    label={formatSyncStatusLabel(effectiveStatus)}
                    tone={SYNC_BADGE_TONE[effectiveStatus]}
                  />
                  <Icon color={colors.textSecondary} name="chevronRight" size={18} />
                </View>
                <Text style={styles.itemMeta}>
                  {formatSportLabel(activity.sportType)} · {activity.localDate} ·{' '}
                  {formatActivityDuration(activity.durationSeconds)}
                  {activity.sportType === 'gym'
                    ? ` · ${activity.metadata.exerciseCount ?? 0} ex · ${activity.metadata.setCount ?? 0} sets`
                    : activity.sportType === 'swimming'
                      ? ` · ${activity.metadata.lapCount ?? 0} laps · ${activity.metadata.poolLengthValue ?? '—'} ${activity.metadata.poolLengthUnit ?? 'm'}`
                      : activity.distanceMeters > 0
                        ? ` · ${formatDistanceValue(activity.distanceMeters, distanceUnit)}`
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
            );
          })}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  conflictBanner: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
    gap: spacing.xs,
  },
  conflictBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  conflictBannerText: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  conflictBannerTitle: {
    ...typography.cardTitle,
    color: colors.statusError,
  },
  conflictBannerNote: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    paddingVertical: spacing.xs,
  },
  secondaryFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 2,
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
  sportIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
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
