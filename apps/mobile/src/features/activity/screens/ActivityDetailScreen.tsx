import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ActivityConflictRecord } from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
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
import { ActivityEditModal } from '../components/ActivityEditModal';
import {
  GymDetailSection,
  OutdoorDetailSection,
  SwimmingDetailSection,
} from '../components/ActivityDetailSections';
import {
  formatConflictStatusInfo,
  formatConflictTypeLabel,
  resolveAuthoritativeSyncStatus,
} from '../conflictPresentation';

export interface ActivityDetailScreenProps {
  activityId: string;
  onBack: () => void;
  onOpenConflictReview?: (activityId: string) => void;
  refreshToken?: number;
}

/**
 * Persisted Activity Detail screen supporting all 6 sports, metadata Edit/Delete,
 * and independent conflict detection (fixes BUG-02: a newer pending job never hides
 * an unresolved conflict).
 */
export function ActivityDetailScreen({
  activityId,
  onBack,
  onOpenConflictReview,
  refreshToken = 0,
}: ActivityDetailScreenProps): React.JSX.Element {
  const { distanceUnit, gymMassUnit, reduceMotion } = useAppPreferences();
  const {
    isOffline,
    isSyncing,
    openConflicts,
    loadActivityDetail,
    getLatestSyncJob,
    getOpenConflictForActivity,
    retrySyncForActivity,
    updateActivityMetadata,
    deleteActivity,
  } = useActivityData();

  const [detail, setDetail] = useState<ActivityDetailViewModel | null>(null);
  const [syncJob, setSyncJob] = useState<SyncOutboxJob | null>(null);
  const [openConflict, setOpenConflict] = useState<ActivityConflictRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // BUG-02 fix: query unresolved conflict independently of getLatestSyncJob(activityId).
      const [result, latestJob, conflictRecord] = await Promise.all([
        loadActivityDetail(activityId),
        getLatestSyncJob(activityId),
        getOpenConflictForActivity(activityId),
      ]);
      setDetail(result);
      setSyncJob(latestJob);
      setOpenConflict(conflictRecord);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load persisted activity details.',
      );
    } finally {
      setLoading(false);
    }
  }, [activityId, getLatestSyncJob, getOpenConflictForActivity, loadActivityDetail]);

  const handleRetrySync = useCallback(async () => {
    await retrySyncForActivity(activityId);
    await load();
  }, [activityId, load, retrySyncForActivity]);

  useEffect(() => {
    void load();
  }, [load, openConflicts.length, refreshToken]);

  const handleSaveEdit = useCallback(
    async (patch: { title: string; notes: string | null; visibility: ActivityDetailViewModel['activity']['visibility'] }) => {
      setSavingEdit(true);
      setActionMessage(null);
      try {
        await updateActivityMetadata(activityId, patch);
        setEditOpen(false);
        await load();
        setActionMessage(
          isOffline
            ? 'Workout updated offline. Changes will sync when connected.'
            : 'Workout updated.',
        );
      } finally {
        setSavingEdit(false);
      }
    },
    [activityId, isOffline, load, updateActivityMetadata],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (deleting) {
      return;
    }
    setDeleting(true);
    try {
      await deleteActivity(activityId);
      setDeleteOpen(false);
      onBack();
    } catch (err) {
      setDeleteOpen(false);
      setActionMessage(
        err instanceof Error ? err.message : 'Unable to delete this workout right now.',
      );
    } finally {
      setDeleting(false);
    }
  }, [activityId, deleteActivity, deleting, onBack]);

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
  const hasOpenConflict = openConflict !== null;
  const effectiveSyncStatus = resolveAuthoritativeSyncStatus({
    activitySyncStatus: activity.syncStatus,
    hasOpenConflict,
  });
  const syncInfo = resolveSyncDisplayInfo({
    activitySyncStatus: effectiveSyncStatus,
    queueState: hasOpenConflict ? 'conflict' : syncJob?.state,
    errorMessage: hasOpenConflict
      ? `${formatConflictTypeLabel(openConflict.conflictType)}. Review both versions before making further edits.`
      : syncJob?.lastErrorMessage,
    nextRetryAtUtc: syncJob?.nextRetryAtUtc,
  });
  const conflictStatusInfo = openConflict ? formatConflictStatusInfo(openConflict.status) : null;
  const dateTimes = formatActivityDateTimeRange(
    activity.startedAtUtc,
    activity.endedAtUtc,
    activity.localTimezone,
  );
  const isLocalOnly = activity.serverId === null;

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
        <Badge
          label={conflictStatusInfo ? conflictStatusInfo.label : syncInfo.label}
          tone={conflictStatusInfo ? conflictStatusInfo.tone : syncInfo.tone}
        />
        <Badge
          label={formatVisibilityLabel(activity.visibility)}
          tone="neutral"
        />
        <Badge label={`v${activity.version}`} tone="neutral" />
      </View>

      {actionMessage ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.notesBody}>{actionMessage}</Text>
        </Card>
      ) : null}

      {/* Unresolved conflict always takes precedence over newer pending sync jobs (BUG-02) */}
      {hasOpenConflict ? (
        <Card style={styles.conflictCard} testID="detail-conflict-card">
          <View style={styles.syncHeaderRow}>
            <View style={styles.conflictTitleRow}>
              <Icon color={colors.statusError} name="alert" size={18} />
              <Text style={styles.conflictTitle}>
                {formatConflictTypeLabel(openConflict.conflictType)}
              </Text>
            </View>
            {onOpenConflictReview ? (
              <Button
                accessibilityLabel="Review sync conflict"
                compact
                label="Review conflict"
                onPress={() => onOpenConflictReview(activityId)}
                variant="primary"
              />
            ) : null}
          </View>
          <Text style={styles.notesBody}>{syncInfo.explanation}</Text>
        </Card>
      ) : syncInfo.state !== 'synced' && syncInfo.state !== 'local_only' ? (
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
        <GymDetailSection detail={detail} gymMassUnit={gymMassUnit} />
      ) : (
        <SwimmingDetailSection detail={detail} />
      )}

      {activity.notes ? (
        <Card style={styles.notesCard}>
          <Text style={styles.notesTitle}>Notes</Text>
          <Text style={styles.notesBody}>{activity.notes}</Text>
        </Card>
      ) : null}

      {/* Activity Management Controls */}
      <View style={styles.manageRow}>
        <Button
          accessibilityLabel="Edit workout metadata"
          compact
          disabled={hasOpenConflict || deleting}
          label="Edit workout"
          leadingIcon="edit"
          onPress={() => setEditOpen(true)}
          style={styles.manageBtn}
          variant="secondaryDark"
        />
        <Button
          accessibilityLabel="Delete workout"
          compact
          disabled={deleting}
          label="Delete"
          leadingIcon="trash"
          onPress={() => setDeleteOpen(true)}
          style={styles.manageBtn}
          variant="destructive"
        />
      </View>
      {hasOpenConflict ? (
        <Text style={styles.conflictHint}>
          Resolve the open sync conflict before editing this workout.
        </Text>
      ) : null}

      <ActivityEditModal
        initialNotes={activity.notes}
        initialTitle={activity.title}
        initialVisibility={activity.visibility}
        isOffline={isOffline}
        onCancel={() => setEditOpen(false)}
        onSave={handleSaveEdit}
        saving={savingEdit}
        visible={editOpen}
      />

      <ConfirmDialog
        cancelLabel="Cancel"
        confirmLabel="Delete workout"
        destructive
        loading={deleting}
        message={
          hasOpenConflict
            ? 'This workout has an unresolved sync conflict. Deleting it removes it locally and queues deletion when connected. This cannot easily be undone.'
            : isLocalOnly
              ? 'This local-only workout will be removed from this device and pending uploads will be cancelled. This cannot easily be undone.'
              : 'This workout will be deleted from your history and queued for deletion on the server. This cannot easily be undone.'
        }
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete workout?"
        visible={deleteOpen}
      />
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
    flexWrap: 'wrap',
  },
  conflictCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
    gap: spacing.xs,
  },
  conflictTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  conflictTitle: {
    ...typography.cardTitle,
    color: colors.statusError,
  },
  noticeCard: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTint,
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
  manageRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  manageBtn: {
    flex: 1,
  },
  conflictHint: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
