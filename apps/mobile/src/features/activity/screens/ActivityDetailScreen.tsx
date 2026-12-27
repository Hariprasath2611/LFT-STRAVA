import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ActivitySyncStatus } from '@lft-strava/shared';
import {
  Badge,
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
import type { ActivityDetailViewModel } from '../activityDetailsDomain';
import {
  formatActivityDateTimeRange,
  formatSportLabel,
  formatSyncStatusLabel,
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

const SYNC_TONE: Record<ActivitySyncStatus, BadgeTone> = {
  local_only: 'neutral',
  pending: 'warning',
  uploading: 'info',
  synced: 'brand',
  failed: 'error',
  conflict: 'error',
};

/**
 * Persisted Activity Detail screen (UI-desing/Activity details.png) supporting all 6 sports.
 * Loads strictly from SQLite via LocalActivityDetailRepository — never transient nav params.
 */
export function ActivityDetailScreen({
  activityId,
  onBack,
}: ActivityDetailScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const { loadActivityDetail } = useActivityData();

  const [detail, setDetail] = useState<ActivityDetailViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await loadActivityDetail(activityId);
      setDetail(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load persisted activity details.',
      );
    } finally {
      setLoading(false);
    }
  }, [activityId, loadActivityDetail]);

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
          description="This activity could not be found or was deleted."
          icon="activity"
          onAction={onBack}
          title="Activity unavailable"
        />
      </ScreenContainer>
    );
  }

  const { activity } = detail;
  const dateTimes = formatActivityDateTimeRange(
    activity.startedAtUtc,
    activity.endedAtUtc,
    activity.localTimezone,
  );

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll testID="screen-activity-detail">
      <ScreenHeader
        eyebrow={formatSportLabel(activity.sportType)}
        onBack={onBack}
        subtitle={`${dateTimes.dateLabel} · ${dateTimes.timeRangeLabel}`}
        title={activity.title}
      />

      <View style={styles.badgeRow}>
        <Badge
          label={formatSyncStatusLabel(activity.syncStatus)}
          tone={SYNC_TONE[activity.syncStatus]}
        />
        <Badge
          label={formatVisibilityLabel(activity.visibility)}
          tone="neutral"
        />
        <Badge label={`v${activity.version}`} tone="neutral" />
      </View>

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
