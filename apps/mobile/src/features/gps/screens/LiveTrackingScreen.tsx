import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, View } from 'react-native';
import {
  formatDurationSeconds,
  metersToKilometers,
  metersToMiles,
  type OutdoorGpsActivity,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ScreenContainer,
  ScreenHeader,
  type BadgeTone,
} from '../../../components';
import { colors, componentDimensions, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useGpsTracking } from '../GpsTrackingContext';
import { ScreenLockOverlay } from '../components/ScreenLockOverlay';
import { formatPacePerUnit, type GpsSignalQuality } from '../gpsCalculations';
import {
  HOLD_TO_UNLOCK_DURATION_MS,
  SCREEN_LOCK_HINTS,
  UNLOCK_PROGRESS_TICK_MS,
  beginHoldUnlock,
  canTriggerTrackingAction,
  cancelHoldUnlock,
  createInitialScreenLockState,
  lockScreen,
  resolveHardwareBackWhileTracking,
  setLockHint,
  shouldCancelHoldOnAppState,
  shouldResetLockOnTrackingChange,
  tickHoldUnlock,
  unlockScreen,
  type ScreenLockState,
} from '../screenLock';

export interface LiveTrackingScreenProps {
  sportType: OutdoorGpsActivity;
  onExit: () => void;
}

const SPORT_TITLES: Record<OutdoorGpsActivity, string> = {
  running: 'Running',
  walking: 'Walking',
  cycling: 'Cycling',
  hiking: 'Hiking',
};

function signalBadge(
  quality: GpsSignalQuality,
  accuracyMeters: number | null,
): { label: string; tone: BadgeTone } {
  const accSuffix = accuracyMeters !== null ? ` · ±${Math.round(accuracyMeters)} m` : '';
  switch (quality) {
    case 'strong':
      return { label: `GPS strong${accSuffix}`, tone: 'brand' };
    case 'moderate':
      return { label: `GPS moderate${accSuffix}`, tone: 'info' };
    case 'weak':
      return { label: `GPS weak${accSuffix}`, tone: 'warning' };
    case 'lost':
      return { label: 'GPS signal lost', tone: 'error' };
    case 'searching':
    default:
      return { label: 'Searching GPS...', tone: 'warning' };
  }
}

/**
 * Approved Live Tracking / Paused / GPS Signal Lost screen (UI-desing/Live tracking.png,
 * Paused.png, GPS signal lost.png). Zero GPS math inside React and zero fabricated routes.
 */
export function LiveTrackingScreen({
  sportType,
  onExit,
}: LiveTrackingScreenProps): React.JSX.Element {
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const {
    snapshot,
    isBusy,
    error,
    pauseRecording,
    resumeRecording,
    finishRecording,
    discardRecording,
  } = useGpsTracking();

  const [confirmMode, setConfirmMode] = useState<'none' | 'finish' | 'discard'>('none');
  const [lockState, setLockState] = useState<ScreenLockState>(createInitialScreenLockState);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearHoldTimer = useCallback(() => {
    if (holdIntervalRef.current !== null) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => clearHoldTimer, [clearHoldTimer]);

  // Never trap the user on a locked screen once tracking finishes, discards, or disappears.
  useEffect(() => {
    if (shouldResetLockOnTrackingChange(lockState.isLocked, snapshot?.status ?? null)) {
      clearHoldTimer();
      setLockState(unlockScreen());
    }
  }, [clearHoldTimer, lockState.isLocked, snapshot?.status]);

  // Cancel any in-progress unlock hold when backgrounding / turning the screen off,
  // while preserving `isLocked: true` so the screen remains protected on return.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (shouldCancelHoldOnAppState(nextState)) {
        clearHoldTimer();
        setLockState((prev) =>
          prev.isHoldingUnlock ? cancelHoldUnlock(prev, { showHint: false }) : prev,
        );
      }
    });
    return () => sub.remove();
  }, [clearHoldTimer]);

  const isTrackingActive = Boolean(
    snapshot && (snapshot.status === 'in_progress' || snapshot.status === 'paused'),
  );

  // Guard hardware Back on Android: block navigation silently with hint when locked,
  // otherwise keep existing Finish confirmation behavior.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const decision = resolveHardwareBackWhileTracking(lockState.isLocked, isTrackingActive);
      if (decision === 'locked_hint') {
        setLockState((prev) => setLockHint(prev, SCREEN_LOCK_HINTS.backBlocked));
        return true;
      }
      if (decision === 'confirm_finish') {
        setConfirmMode('finish');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isTrackingActive, lockState.isLocked]);

  const handleActivateLock = useCallback(() => {
    if (!isTrackingActive) {
      return;
    }
    clearHoldTimer();
    setConfirmMode('none');
    setLockState((prev) => lockScreen(prev));
  }, [clearHoldTimer, isTrackingActive]);

  const handleHoldUnlockStart = useCallback(() => {
    clearHoldTimer();
    const startedAt = Date.now();
    setLockState((prev) => beginHoldUnlock(prev, startedAt));
    holdIntervalRef.current = setInterval(() => {
      setLockState((prev) => {
        const result = tickHoldUnlock(prev, Date.now(), HOLD_TO_UNLOCK_DURATION_MS);
        if (result.unlocked) {
          clearHoldTimer();
        }
        return result.state;
      });
    }, UNLOCK_PROGRESS_TICK_MS);
  }, [clearHoldTimer]);

  const handleHoldUnlockEnd = useCallback(() => {
    clearHoldTimer();
    setLockState((prev) =>
      prev.isLocked && prev.isHoldingUnlock
        ? cancelHoldUnlock(prev, { showHint: true })
        : prev,
    );
  }, [clearHoldTimer]);

  const isPaused = snapshot?.status === 'paused';
  const distanceValue = snapshot
    ? (distanceUnit === 'mi'
        ? metersToMiles(snapshot.distanceMeters)
        : metersToKilometers(snapshot.distanceMeters)
      ).toFixed(2)
    : '0.00';

  const sig = signalBadge(
    snapshot?.signalQuality ?? 'searching',
    snapshot?.lastAccuracyMeters ?? null,
  );

  async function handleConfirm(): Promise<void> {
    if (!canTriggerTrackingAction(lockState.isLocked)) {
      return;
    }
    const mode = confirmMode;
    setConfirmMode('none');
    if (mode === 'finish') {
      await finishRecording();
      onExit();
    } else if (mode === 'discard') {
      await discardRecording();
      onExit();
    }
  }

  const activeSportLabel = SPORT_TITLES[snapshot?.sportType ?? sportType];
  const elapsedLabel = formatDurationSeconds(snapshot?.elapsedSeconds ?? 0);
  const avgPaceLabel = formatPacePerUnit(snapshot?.averagePaceSecPerKm ?? null, distanceUnit);

  return (
    <View style={styles.root}>
      <View
        importantForAccessibility={lockState.isLocked ? 'no-hide-descendants' : 'auto'}
        pointerEvents={lockState.isLocked ? 'none' : 'auto'}
        style={styles.root}
      >
        <ScreenContainer
          edges={['top', 'bottom', 'left', 'right']}
          motif="topo"
          reduceMotion={reduceMotion}
          scroll
          testID="screen-live-tracking"
        >
        <ScreenHeader
          rightSlot={<Badge label={sig.label} tone={sig.tone} />}
          subtitle={
            isPaused
              ? `Paused · ${formatDurationSeconds(snapshot?.pausedSeconds ?? 0)}`
              : snapshot?.backgroundActive
                ? 'Background GPS · Offline'
                : 'Foreground GPS · Offline'
          }
          title={isPaused ? 'Paused' : activeSportLabel}
        />

        {error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        {snapshot?.gpsSignalLost && !isPaused ? (
          <Card style={styles.signalLostCard}>
            <Text style={styles.signalLostTitle}>GPS signal lost</Text>
            <Text style={styles.signalLostBody}>
              Timer is still running. Distance resumes once a signal returns.
            </Text>
          </Card>
        ) : null}

        <View style={styles.timerBlock}>
          <Text style={styles.timerValue} testID="live-timer">
            {elapsedLabel}
          </Text>
          <Text style={styles.timerLabel}>Elapsed time</Text>
        </View>

        <View style={styles.metricsGrid}>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Distance, {distanceUnit}</Text>
            <Text style={styles.metricValue}>{distanceValue}</Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Current pace</Text>
            <Text style={styles.metricValue}>
              {formatPacePerUnit(snapshot?.currentPaceSecPerKm ?? null, distanceUnit)}
            </Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Average pace</Text>
            <Text style={styles.metricValue}>{avgPaceLabel}</Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Elevation gain</Text>
            <Text style={styles.metricValue}>
              {Math.round(snapshot?.elevationGainMeters ?? 0)} m
            </Text>
          </Card>
        </View>

        <Card style={styles.mapPlaceholder}>
          <Badge label="Route map coming soon" tone="neutral" />
          <Text style={styles.mapTitle}>
            {snapshot?.pointCount ?? 0} GPS point{(snapshot?.pointCount ?? 0) === 1 ? '' : 's'} saved
          </Text>
          <Text style={styles.mapSubtitle}>
            Coordinates are stored offline on this device.
          </Text>
        </Card>

        <View style={styles.actions}>
          <Button
            disabled={lockState.isLocked}
            label={isPaused ? 'Resume' : 'Pause'}
            leadingIcon={isPaused ? 'play' : 'pause'}
            loading={isBusy}
            onPress={() => {
              if (!canTriggerTrackingAction(lockState.isLocked)) return;
              void (isPaused ? resumeRecording() : pauseRecording());
            }}
            testID="live-toggle-pause"
            variant="primary"
          />
          <Button
            disabled={isBusy || lockState.isLocked}
            label="Finish activity"
            leadingIcon="stop"
            onPress={() => {
              if (!canTriggerTrackingAction(lockState.isLocked)) return;
              setConfirmMode('finish');
            }}
            testID="live-finish-btn"
            variant="secondaryOutline"
          />
          <Button
            accessibilityLabel="Lock workout screen to block accidental touches"
            compact
            disabled={!isTrackingActive || lockState.isLocked}
            label="Lock screen"
            leadingIcon="lock"
            onPress={handleActivateLock}
            testID="live-lock-btn"
            variant="secondaryDark"
          />
          <Button
            compact
            disabled={isBusy || lockState.isLocked}
            label="Discard"
            leadingIcon="trash"
            onPress={() => {
              if (!canTriggerTrackingAction(lockState.isLocked)) return;
              setConfirmMode('discard');
            }}
            testID="live-discard-btn"
            variant="destructive"
          />
        </View>

        <ConfirmDialog
          confirmLabel={confirmMode === 'finish' ? 'Save & finish' : 'Discard'}
          destructive={confirmMode === 'discard'}
          loading={isBusy}
          message={
            confirmMode === 'finish'
              ? 'End this workout and save it to your history?'
              : 'Delete this workout and all recorded GPS points?'
          }
          onCancel={() => setConfirmMode('none')}
          onConfirm={() => void handleConfirm()}
          title={confirmMode === 'finish' ? 'Finish activity?' : 'Discard workout?'}
          visible={!lockState.isLocked && confirmMode !== 'none'}
        />
      </ScreenContainer>
      </View>

      <ScreenLockOverlay
        distanceLabel={distanceValue}
        distanceUnit={distanceUnit}
        elapsedLabel={elapsedLabel}
        hintMessage={lockState.hintMessage}
        isHoldingUnlock={lockState.isHoldingUnlock}
        isPaused={isPaused}
        onHoldEnd={handleHoldUnlockEnd}
        onHoldStart={handleHoldUnlockStart}
        paceLabel={avgPaceLabel}
        signalLabel={sig.label}
        signalTone={sig.tone}
        sportLabel={activeSportLabel}
        unlockProgress={lockState.unlockProgress}
        visible={lockState.isLocked}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  timerBlock: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.xs,
  },
  timerValue: {
    ...typography.heroMetric,
    fontSize: 60,
    lineHeight: 64,
    color: colors.textPrimary,
  },
  timerLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: componentDimensions.gridGutter,
  },
  metricCard: {
    width: '48.5%',
    gap: spacing.xs,
  },
  metricLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  metricValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  mapPlaceholder: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  mapTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  mapSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  signalLostCard: {
    borderColor: colors.statusWarning,
    backgroundColor: colors.statusWarningTint,
    gap: spacing.xs,
  },
  signalLostTitle: {
    ...typography.cardTitle,
    color: colors.statusWarning,
  },
  signalLostBody: {
    ...typography.label,
    color: colors.textPrimary,
  },
  errorCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  errorText: {
    ...typography.label,
    color: colors.statusError,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
