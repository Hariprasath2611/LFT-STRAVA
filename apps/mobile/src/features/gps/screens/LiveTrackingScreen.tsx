import React, { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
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
import { formatPacePerUnit, type GpsSignalQuality } from '../gpsCalculations';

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

  // Guard hardware Back on Android so an active workout is never silently destroyed.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (snapshot && (snapshot.status === 'in_progress' || snapshot.status === 'paused')) {
        setConfirmMode('finish');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [snapshot]);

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

  return (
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
            ? `Paused for ${formatDurationSeconds(snapshot?.pausedSeconds ?? 0)}`
            : snapshot?.backgroundActive
              ? 'Offline-safe · Background tracking active'
              : 'Offline-safe · Foreground tracking'
        }
        title={isPaused ? 'Paused' : SPORT_TITLES[snapshot?.sportType ?? sportType]}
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
            Your timer is still running. Distance resumes when a valid GPS fix returns. Move into open sky and keep location on.
          </Text>
        </Card>
      ) : null}

      <View style={styles.timerBlock}>
        <Text style={styles.timerValue} testID="live-timer">
          {formatDurationSeconds(snapshot?.elapsedSeconds ?? 0)}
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
          <Text style={styles.metricValue}>
            {formatPacePerUnit(snapshot?.averagePaceSecPerKm ?? null, distanceUnit)}
          </Text>
        </Card>
        <Card style={styles.metricCard}>
          <Text style={styles.metricLabel}>Elevation gain</Text>
          <Text style={styles.metricValue}>
            {Math.round(snapshot?.elevationGainMeters ?? 0)} m
          </Text>
        </Card>
      </View>

      <Card style={styles.mapPlaceholder}>
        <Badge label="MapAdapter pending (ADR-009)" tone="neutral" />
        <Text style={styles.mapTitle}>
          {snapshot?.pointCount ?? 0} accepted GPS point{(snapshot?.pointCount ?? 0) === 1 ? '' : 's'} recorded locally
        </Text>
        <Text style={styles.mapSubtitle}>
          Live vector route rendering connects once the Map SDK evaluation is approved. All coordinates persist offline in SQLite.
        </Text>
      </Card>

      <View style={styles.actions}>
        <Button
          label={isPaused ? 'Resume' : 'Pause'}
          loading={isBusy}
          onPress={() => void (isPaused ? resumeRecording() : pauseRecording())}
          testID="live-toggle-pause"
          variant="primary"
        />
        <Button
          disabled={isBusy}
          label="Finish activity"
          onPress={() => setConfirmMode('finish')}
          testID="live-finish-btn"
          variant="secondaryOutline"
        />
        <Button
          compact
          disabled={isBusy}
          label="Discard"
          onPress={() => setConfirmMode('discard')}
          variant="destructive"
        />
      </View>

      <ConfirmDialog
        confirmLabel={confirmMode === 'finish' ? 'Save & finish' : 'Discard'}
        destructive={confirmMode === 'discard'}
        loading={isBusy}
        message={
          confirmMode === 'finish'
            ? 'End this recording and save it locally to your offline sync queue?'
            : 'Discard this recording permanently? Recorded GPS points will be deleted.'
        }
        onCancel={() => setConfirmMode('none')}
        onConfirm={() => void handleConfirm()}
        title={confirmMode === 'finish' ? 'Finish activity?' : 'Discard workout?'}
        visible={confirmMode !== 'none'}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
