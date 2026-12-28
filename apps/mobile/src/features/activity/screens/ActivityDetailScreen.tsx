import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { resolveSyncDisplayInfo } from '../../../services/sync/syncStatusManager';
import type { SyncOutboxJob } from '../../../services/sync/syncQueueRepository';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';
import type { ActivityDetailViewModel } from '../activityDetailsDomain';
import {
  formatActivityDateTimeRange,
  formatSportLabel,
  formatVisibilityLabel,
} from '../activityFormatters';
import {
  GymDetailSection,
  OutdoorDetailSection,
  SwimmingDetailSection,
} from '../components/ActivityDetailSections';

export interface ActivityDetailScreenProps {
  activityId: string;
  onBack: () => void;
}

/**
 * Persisted Activity Detail screen (UI-desing/Activity details.png) supporting all 6 sports.
 * Loads strictly from SQLite via LocalActivityDetailRepository — never transient nav params.
 */
export function ActivityDetailScreen({
  activityId,
  onBack,
}: ActivityDetailScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const { loadActivityDetail, getLatestSyncJob, retrySyncForActivity, isSyncing } =
    useActivityData();

  const [detail, setDetail] = useState<ActivityDetailViewModel | null>(null);
  const [syncJob, setSyncJob] = useState<SyncOutboxJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [result, latestJob] = await Promise.all([
        loadActivityDetail(activityId),
        getLatestSyncJob(activityId),
      ]);
      setDetail(result);
      setSyncJob(latestJob);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load persisted activity details.',
      );
    } finally {
      setLoading(false);
    }
  }, [activityId, getLatestSyncJob, loadActivityDetail]);

  const handleRetrySync = useCallback(async () => {
    await retrySyncForActivity(activityId);
    await load();
  }, [activityId, load, retrySyncForActivity]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onBack} title="Activity details" />
        <LoadingState message="Loading activity details..." />
      </ScreenContainer>
    );
  }

  if (error) {
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onBack} title="Activity details" />
        <ErrorState
          message={error}
          onRetry={() => void load()}
          title="Could not load details"
        />
      </ScreenContainer>
    );
  }

  if (!detail) {
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onBack} title="Activity details" />
        <EmptyState
          actionLabel="Back to history"
          description="This workout is no longer available."
          icon="activity"
          onAction={onBack}
          title="Workout not found"
        />
      </ScreenContainer>
    );
  }

  const { activity } = detail;
  const syncInfo = resolveSyncDisplayInfo({
    activitySyncStatus: activity.syncStatus,
    queueState: syncJob?.state,
    errorMessage: syncJob?.lastErrorMessage,
    nextRetryAtUtc: syncJob?.nextRetryAtUtc,
  });
  const dateTimes = formatActivityDateTimeRange(
    activity.startedAtUtc,
    activity.endedAtUtc,
    activity.localTimezone,
  );

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-activity-detail"
    >
      <ScreenHeader
        eyebrow={formatSportLabel(activity.sportType)}
        onBack={onBack}
        subtitle={`${dateTimes.dateLabel} · ${dateTimes.timeRangeLabel}`}
        title={activity.title}
      />

      <View style={styles.badgeRow}>
        <Badge label={syncInfo.label} tone={syncInfo.tone} />
        <Badge
          label={formatVisibilityLabel(activity.visibility)}
          tone="neutral"
        />
        <Badge label={`v${activity.version}`} tone="neutral" />
      </View>

      {syncInfo.state !== 'synced' && syncInfo.state !== 'local_only' ? (
        <Card style={styles.notesCard}>
          <View style={styles.syncHeaderRow}>
            <Text style={styles.notesTitle}>Sync status</Text>
            {syncInfo.canRetry ? (
              <Button
                compact
                disabled={isSyncing}
                label={isSyncing ? 'Syncing' : 'Retry sync'}
                leadingIcon="sync"
                onPress={() => void handleRetrySync()}
                variant="secondaryDark"
              />
            ) : null}
          </View>
          <Text style={styles.notesBody}>{syncInfo.explanation}</Text>
        </Card>
      ) : null}

      {detail.kind === 'outdoor' ? (
        <OutdoorDetailSection detail={detail} distanceUnit={distanceUnit} />
      ) : detail.kind === 'gym' ? (
        <GymDetailSection detail={detail} />
      ) : (
        <SwimmingDetailSection detail={detail} />
      )}

      {activity.notes ? (
        <Card style={styles.notesCard}>
          <Text style={styles.notesTitle}>Notes</Text>
          <Text style={styles.notesBody}>{activity.notes}</Text>
        </Card>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  syncHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  notesCard: {
    gap: spacing.xs,
  },
  notesTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  notesBody: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
