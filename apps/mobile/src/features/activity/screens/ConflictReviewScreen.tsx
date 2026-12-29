import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  InvalidConflictTransitionError,
  type ActivityConflictRecord,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  OfflineBanner,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { logger } from '../../../services/logger';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';
import type { ActivityDetailViewModel } from '../activityDetailsDomain';
import {
  formatActivityDuration,
  formatDistanceValue,
  formatSportLabel,
  formatVisibilityLabel,
} from '../activityFormatters';
import {
  buildConflictComparisonRows,
  formatConflictStatusInfo,
  formatConflictTypeExplanation,
  formatConflictTypeLabel,
  getAvailableConflictActions,
  type ConflictActionOption,
} from '../conflictPresentation';

export interface ConflictReviewScreenProps {
  activityId: string;
  onBack: () => void;
  onResolvedNavigate?: (nextActivityId?: string) => void;
}

/**
 * Dedicated Conflict Review screen integrated with Phase 4.3 ConflictResolutionService.
 * Zero resolution business logic runs in this component; all mutations execute through
 * ActivityDataContext -> ConflictResolutionService.
 */
export function ConflictReviewScreen({
  activityId,
  onBack,
  onResolvedNavigate,
}: ConflictReviewScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const {
    isOffline,
    getOpenConflictForActivity,
    loadActivityDetail,
    resolveConflict,
    dismissConflict,
  } = useActivityData();

  const [conflict, setConflict] = useState<ActivityConflictRecord | null>(null);
  const [detail, setDetail] = useState<ActivityDetailViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<ConflictActionOption | null>(null);
  const [dismissConfirmOpen, setDismissConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [foundConflict, loadedDetail] = await Promise.all([
        getOpenConflictForActivity(activityId),
        loadActivityDetail(activityId),
      ]);
      setConflict(foundConflict);
      setDetail(loadedDetail);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load synchronization conflict details.';
      logger.error('Failed to load conflict review screen', { error: message });
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [activityId, getOpenConflictForActivity, loadActivityDetail]);

  useEffect(() => {
    void load();
  }, [load]);

  const executeResolution = useCallback(
    async (option: ConflictActionOption) => {
      if (!conflict || actionBusy) {
        return;
      }
      setPendingConfirm(null);
      setActionBusy(true);
      setActionFeedback(null);
      try {
        const result = await resolveConflict({
          conflictId: conflict.id,
          action: option.action,
          mergedValues:
            option.action === 'merge_fields' && conflict.proposedMerge
              ? conflict.proposedMerge
              : undefined,
        });
        if (!result) {
          setActionFeedback({
            tone: 'error',
            message: 'Sign in with a verified account to resolve this conflict.',
          });
          return;
        }
        setConflict(result.conflict);
        const message =
          option.action === 'save_as_new'
            ? 'Saved as a new workout with all recorded details intact.'
            : option.action === 'remove_local'
              ? 'Removed from this device to match the server deletion.'
              : option.action === 'use_server'
                ? 'Applied server metadata. Recorded sport details remain intact.'
                : option.action === 'delete_anyway'
                  ? 'Workout marked for deletion and queued for sync.'
                  : option.action === 'merge_fields'
                    ? 'Merged non-overlapping fields and queued for sync.'
                    : 'Kept your local version and queued for sync.';
        setActionFeedback({ tone: 'success', message });
        if (option.action === 'save_as_new' && result.clonedActivityId) {
          onResolvedNavigate?.(result.clonedActivityId);
        } else if (option.action === 'remove_local' || option.action === 'delete_anyway') {
          onResolvedNavigate?.();
        }
      } catch (err) {
        if (err instanceof InvalidConflictTransitionError) {
          const latestConflict = await getOpenConflictForActivity(activityId);
          setConflict(latestConflict);
          setActionFeedback({
            tone: 'info',
            message: latestConflict
              ? 'This conflict was refreshed by a recent sync. Please review the latest version and choose an action.'
              : 'This conflict is no longer open.',
          });
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not resolve this conflict. Your local workout remains untouched.';
        logger.error('Conflict resolution failed', { error: msg });
        setActionFeedback({ tone: 'error', message: msg });
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, activityId, conflict, getOpenConflictForActivity, onResolvedNavigate, resolveConflict],
  );

  const executeDismiss = useCallback(async () => {
    if (!conflict || actionBusy) {
      return;
    }
    setDismissConfirmOpen(false);
    setActionBusy(true);
    setActionFeedback(null);
    try {
      await dismissConflict(conflict.id);
      setConflict((prev) => (prev ? { ...prev, status: 'dismissed' } : null));
      setActionFeedback({
        tone: 'success',
        message: 'Conflict dismissed. Your local data remains saved, though syncing may still need attention.',
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to dismiss conflict right now.';
      logger.error('Conflict dismissal failed', { error: msg });
      setActionFeedback({ tone: 'error', message: msg });
    } finally {
      setActionBusy(false);
    }
  }, [actionBusy, conflict, dismissConflict]);

  if (loading) {
    return (
      <ScreenContainer motif="none" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onBack} title="Conflict review" />
        <LoadingState message="Loading conflict details..." />
      </ScreenContainer>
    );
  }

  if (loadError) {
    return (
      <ScreenContainer motif="none" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onBack} title="Conflict review" />
        <ErrorState message={loadError} onRetry={() => void load()} title="Could not load conflict" />
      </ScreenContainer>
    );
  }

  if (!conflict) {
    return (
      <ScreenContainer motif="none" reduceMotion={reduceMotion} scroll testID="screen-conflict-review">
        <ScreenHeader onBack={onBack} title="Conflict review" />
        {actionFeedback ? (
          <Card
            style={[
              styles.feedbackCard,
              actionFeedback.tone === 'success'
                ? styles.feedbackSuccess
                : actionFeedback.tone === 'error'
                  ? styles.feedbackError
                  : undefined,
            ]}
          >
            <Text style={styles.feedbackText}>{actionFeedback.message}</Text>
          </Card>
        ) : null}
        <EmptyState
          actionLabel="Go back"
          description="No unresolved conflict exists for this workout."
          icon="check"
          onAction={onBack}
          title="No conflict to review"
        />
      </ScreenContainer>
    );
  }

  const statusInfo = formatConflictStatusInfo(conflict.status);
  const rows = buildConflictComparisonRows(conflict);
  const actions = getAvailableConflictActions(conflict);
  const isTerminal = conflict.status === 'resolved' || conflict.status === 'dismissed';
  const isResolvingState = actionBusy || conflict.status === 'resolving';

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-conflict-review"
    >
      <ScreenHeader
        eyebrow="SYNC CONFLICT"
        onBack={onBack}
        subtitle={formatSportLabel(conflict.localSnapshot.sportType)}
        title={conflict.localSnapshot.title}
      />

      {isOffline ? <OfflineBanner /> : null}

      <View style={styles.badgeRow}>
        <Badge label={statusInfo.label} tone={statusInfo.tone} />
        <Badge label={formatConflictTypeLabel(conflict.conflictType)} tone="warning" />
      </View>

      {actionFeedback ? (
        <Card
          style={[
            styles.feedbackCard,
            actionFeedback.tone === 'success' ? styles.feedbackSuccess : styles.feedbackError,
          ]}
        >
          <Text style={styles.feedbackText}>{actionFeedback.message}</Text>
        </Card>
      ) : null}

      {/* Overview Card */}
      <Card style={styles.sectionCard}>
        <View style={styles.titleWithIcon}>
          <Icon
            color={conflict.status === 'resolved' ? colors.brandPrimary : colors.statusError}
            name={conflict.status === 'resolved' ? 'check' : 'alert'}
            size={18}
          />
          <Text style={styles.sectionHeading}>{formatConflictTypeLabel(conflict.conflictType)}</Text>
        </View>
        <Text style={styles.bodyText}>{formatConflictTypeExplanation(conflict.conflictType)}</Text>
        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Local version</Text>
            <Text style={styles.metaValue}>
              {detail ? `v${detail.activity.version}` : conflict.localSnapshot.version ? `v${conflict.localSnapshot.version}` : '—'}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Server version</Text>
            <Text style={styles.metaValue}>
              {conflict.serverSnapshot?.version ? `v${conflict.serverSnapshot.version}` : 'Unavailable'}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Detected</Text>
            <Text style={styles.metaValue}>{conflict.createdAtUtc.slice(0, 10)}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Last synced</Text>
            <Text style={styles.metaValue}>
              {detail?.activity.lastSyncedAtUtc
                ? detail.activity.lastSyncedAtUtc.slice(0, 10)
                : 'Not recorded'}
            </Text>
          </View>
        </View>
      </Card>

      {/* Remote deletion notice */}
      {conflict.serverSnapshot?.deleted ? (
        <Card style={styles.deletedCard}>
          <Text style={styles.deletedTitle}>Deleted on the server</Text>
          <Text style={styles.bodyText}>
            Deleted at: {conflict.serverSnapshot.deletedAtUtc ?? 'Unknown time'}. Your local workout and recorded details remain saved on this device until you choose an action below.
          </Text>
        </Card>
      ) : null}

      {/* Metadata Comparison */}
      <View style={styles.section}>
        <Text style={styles.groupHeading}>Local vs server comparison</Text>
        {rows.map((row) => {
          const isOverlap = row.status === 'conflict';
          const badgeTone =
            row.status === 'conflict'
              ? 'error'
              : row.status === 'local_only' || row.status === 'remote_only'
                ? 'warning'
                : row.status === 'unavailable'
                  ? 'neutral'
                  : 'brand';
          const badgeLabel =
            row.status === 'conflict'
              ? 'Conflict'
              : row.status === 'local_only'
                ? 'Local change'
                : row.status === 'remote_only'
                  ? 'Server change'
                  : row.status === 'both_same'
                    ? 'Matches'
                    : row.status === 'unavailable'
                      ? 'Server unavailable'
                      : 'Unchanged';

          return (
            <Card key={row.field} style={[styles.diffCard, isOverlap && styles.diffCardConflict]}>
              <View style={styles.diffHeader}>
                <Text style={styles.diffLabel}>{row.label}</Text>
                <Badge label={badgeLabel} tone={badgeTone} />
              </View>
              <View style={styles.compareColumns}>
                <View style={styles.compareBox}>
                  <Text style={styles.compareSide}>This device</Text>
                  <Text style={[styles.compareValue, row.localIsNull && styles.nullValue]}>
                    {row.localDisplay}
                  </Text>
                </View>
                <View style={styles.compareBox}>
                  <Text style={styles.compareSide}>Server</Text>
                  <Text style={[styles.compareValue, row.serverIsNull && styles.nullValue]}>
                    {row.serverDisplay}
                  </Text>
                </View>
              </View>
            </Card>
          );
        })}
      </View>

      {/* Disjoint merge preview (strictly shown when valid proposedMerge exists) */}
      {conflict.proposedMerge && conflict.conflictingFields.length === 0 && !isTerminal ? (
        <Card style={styles.mergePreviewCard}>
          <Badge label="Safe disjoint merge preview" tone="brand" />
          <Text style={styles.mergeLine}>Title: {conflict.proposedMerge.title}</Text>
          <Text style={styles.mergeLine}>
            Notes: {conflict.proposedMerge.notes === null ? 'Cleared (no notes)' : conflict.proposedMerge.notes}
          </Text>
          <Text style={styles.mergeLine}>
            Visibility: {formatVisibilityLabel(conflict.proposedMerge.visibility)}
          </Text>
        </Card>
      ) : null}

      {/* Sport-specific Protected Data Summary */}
      {detail ? (
        <Card style={styles.sectionCard}>
          <View style={styles.titleWithIcon}>
            <Icon color={colors.brandPrimary} name="shield" size={18} />
            <Text style={styles.sectionHeading}>Protected workout data</Text>
          </View>
          <Text style={styles.bodyText}>
            Metadata conflict actions never overwrite or erase recorded sport data.
          </Text>
          {detail.kind === 'outdoor' ? (
            <Text style={styles.sportSummary}>
              {formatSportLabel(detail.activity.sportType)} · {formatDistanceValue(detail.distanceMeters, distanceUnit)} · {formatActivityDuration(detail.totalDurationSeconds)}
              {detail.acceptedPointCount > 0 ? ` · ${detail.acceptedPointCount} GPS points` : ' · No local route points'}
            </Text>
          ) : detail.kind === 'gym' ? (
            <Text style={styles.sportSummary}>
              Gym · {detail.exercises.length} exercises · {detail.summary.totalSetCount} sets · {formatActivityDuration(detail.totalDurationSeconds)}
            </Text>
          ) : (
            <Text style={styles.sportSummary}>
              Swimming · {formatDistanceValue(detail.activity.distanceMeters, distanceUnit)} · {detail.summary?.completedLaps ?? detail.laps.length} laps · {detail.poolLengthValue ?? '—'} {detail.poolLengthUnit ?? 'm'} pool · {formatActivityDuration(detail.totalDurationSeconds)}
            </Text>
          )}
        </Card>
      ) : null}

      {/* Resolution Actions */}
      {!isTerminal ? (
        <View style={styles.section}>
          <Text style={styles.groupHeading}>Choose how to resolve</Text>
          {actions.map((opt) => (
            <View key={opt.action} style={styles.actionItem}>
              <Button
                accessibilityLabel={opt.label}
                disabled={isResolvingState}
                label={opt.label}
                loading={isResolvingState}
                onPress={() => {
                  if (opt.requiresConfirm) {
                    setPendingConfirm(opt);
                  } else {
                    void executeResolution(opt);
                  }
                }}
                variant={opt.variant}
              />
              <Text style={styles.actionDesc}>{opt.description}</Text>
            </View>
          ))}

          <View style={styles.actionItem}>
            <Button
              accessibilityLabel="Dismiss conflict for now"
              disabled={isResolvingState}
              label="Dismiss for now"
              onPress={() => setDismissConfirmOpen(true)}
              variant="secondaryDark"
            />
            <Text style={styles.actionDesc}>
              Hides this prompt without deleting local data. The underlying sync issue may remain unresolved.
            </Text>
          </View>
        </View>
      ) : null}

      <ConfirmDialog
        cancelLabel="Cancel"
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Confirm'}
        destructive={pendingConfirm?.variant === 'destructive'}
        loading={actionBusy}
        message={pendingConfirm?.confirmMessage ?? ''}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (pendingConfirm) {
            void executeResolution(pendingConfirm);
          }
        }}
        title={pendingConfirm?.confirmTitle ?? ''}
        visible={pendingConfirm !== null}
      />

      <ConfirmDialog
        cancelLabel="Keep open"
        confirmLabel="Dismiss"
        loading={actionBusy}
        message="Dismissing this conflict keeps your local workout saved, but does not automatically resolve differences with the server."
        onCancel={() => setDismissConfirmOpen(false)}
        onConfirm={() => void executeDismiss()}
        title="Dismiss conflict?"
        visible={dismissConfirmOpen}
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
  section: {
    gap: spacing.sm,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  groupHeading: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
  },
  sectionHeading: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  bodyText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaItem: {
    width: '47%',
    gap: 2,
  },
  metaLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  metaValue: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  deletedCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
    gap: spacing.xs,
  },
  deletedTitle: {
    ...typography.cardTitle,
    color: colors.statusError,
  },
  diffCard: {
    gap: spacing.sm,
  },
  diffCardConflict: {
    borderColor: colors.statusError,
  },
  diffHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  diffLabel: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  compareColumns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  compareBox: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.sm,
    gap: 3,
  },
  compareSide: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  compareValue: {
    ...typography.body,
    color: colors.textPrimary,
  },
  nullValue: {
    fontStyle: 'italic',
    color: colors.textSecondary,
  },
  mergePreviewCard: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTint,
    gap: spacing.xs,
  },
  mergeLine: {
    ...typography.body,
    color: colors.textPrimary,
  },
  sportSummary: {
    ...typography.label,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  actionItem: {
    gap: 4,
  },
  actionDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingHorizontal: 2,
  },
  feedbackCard: {
    gap: spacing.xs,
  },
  feedbackSuccess: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTint,
  },
  feedbackError: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  feedbackText: {
    ...typography.body,
    color: colors.textPrimary,
  },
});
