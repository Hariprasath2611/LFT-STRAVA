import React, { useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { formatDurationSeconds } from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, componentDimensions, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useIndoorActivity } from '../IndoorActivityContext';
import { METERS_PER_YARD, formatSwimPace } from '../swimmingDomain';

export interface SwimmingSessionScreenProps {
  onExit: () => void;
}

export function SwimmingSessionScreen({ onExit }: SwimmingSessionScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const {
    snapshot,
    lastCompletedSummary,
    isBusy,
    error,
    clearSummary,
    addSwimLap,
    undoLastSwimLap,
    pauseRecording,
    resumeRecording,
    finishRecording,
    discardRecording,
  } = useIndoorActivity();

  const [confirmMode, setConfirmMode] = useState<'none' | 'finish' | 'discard'>('none');

  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (
        snapshot?.kind === 'swimming' &&
        (snapshot.status === 'in_progress' || snapshot.status === 'paused')
      ) {
        setConfirmMode('finish');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [snapshot]);

  // Completed summary view
  if (!snapshot && lastCompletedSummary?.kind === 'swimming') {
    const sum = lastCompletedSummary.summary;
    const displayDist =
      sum.poolLengthUnit === 'yd'
        ? `${Math.round(sum.totalDistanceMeters / METERS_PER_YARD)} yd (${Math.round(sum.totalDistanceMeters)} m)`
        : `${Math.round(sum.totalDistanceMeters)} m`;
    const paceStr =
      sum.poolLengthUnit === 'yd'
        ? formatSwimPace(sum.averagePaceSecPer100yd, 'yd')
        : formatSwimPace(sum.averagePaceSecPer100m, 'm');

    const isManual = lastCompletedSummary.entryMode === 'manual';
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
        <ScreenHeader
          eyebrow="Saved"
          rightSlot={
            <Badge
              label={isManual ? 'Manual entry' : 'Live timer'}
              tone={isManual ? 'info' : 'brand'}
            />
          }
          subtitle={
            isManual
              ? 'Added to your activity history without individual lap splits.'
              : 'Added to your activity history.'
          }
          title="Swim complete"
        />
        <View style={styles.grid}>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>
              {isManual ? 'Reported laps' : 'Completed laps'}
            </Text>
            <Text style={styles.metricValue}>
              {isManual && sum.completedLaps === 0 ? '—' : sum.completedLaps}
            </Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Distance</Text>
            <Text style={styles.metricValue}>{displayDist}</Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Duration</Text>
            <Text style={styles.metricValue}>
              {formatDurationSeconds(lastCompletedSummary.elapsedSeconds)}
            </Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>Avg pace</Text>
            <Text style={styles.metricValue}>{paceStr}</Text>
          </Card>
        </View>
        <Button
          label="Done"
          onPress={() => {
            clearSummary();
            onExit();
          }}
          variant="primary"
        />
      </ScreenContainer>
    );
  }

  if (!snapshot || snapshot.kind !== 'swimming') {
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onExit} title="Swimming" />
        <EmptyState
          actionLabel="Back"
          description="No active swimming session found."
          icon="swimming"
          onAction={onExit}
          title="No active swim"
        />
      </ScreenContainer>
    );
  }

  const isPaused = snapshot.status === 'paused';
  const sum = snapshot.summary;
  const distanceLabel =
    sum.poolLengthUnit === 'yd'
      ? `${Math.round(sum.totalDistanceMeters / METERS_PER_YARD)} yd`
      : `${Math.round(sum.totalDistanceMeters)} m`;
  const paceLabel =
    sum.poolLengthUnit === 'yd'
      ? formatSwimPace(sum.averagePaceSecPer100yd, 'yd')
      : formatSwimPace(sum.averagePaceSecPer100m, 'm');

  async function handleConfirm(): Promise<void> {
    const mode = confirmMode;
    setConfirmMode('none');
    if (mode === 'finish') {
      await finishRecording();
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
      testID="screen-swim-session"
    >
      <ScreenHeader
        rightSlot={
          <Badge
            label={`Pool ${snapshot.poolLengthValue} ${snapshot.poolLengthUnit}`}
            tone="brand"
          />
        }
        subtitle={
          isPaused
            ? `Paused · ${formatDurationSeconds(snapshot.pausedSeconds)}`
            : 'Manual laps · Offline'
        }
        title={snapshot.title}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </Card>
      ) : null}

      <View style={styles.timerBlock}>
        <Text style={styles.timerValue}>{formatDurationSeconds(snapshot.elapsedSeconds)}</Text>
        <Text style={styles.metricLabel}>Elapsed time</Text>
      </View>

      <View style={styles.grid}>
        <Card style={styles.metricCard}>
          <Text style={styles.metricLabel}>Completed laps</Text>
          <Text style={styles.metricValue}>{sum.completedLaps}</Text>
        </Card>
        <Card style={styles.metricCard}>
          <Text style={styles.metricLabel}>Total distance</Text>
          <Text style={styles.metricValue}>{distanceLabel}</Text>
        </Card>
        <Card style={styles.metricCard}>
          <Text style={styles.metricLabel}>Avg lap</Text>
          <Text style={styles.metricValue}>
            {sum.averageLapDurationSeconds !== null
              ? `${sum.averageLapDurationSeconds.toFixed(1)} s`
              : '—'}
          </Text>
        </Card>
        <Card style={styles.metricCard}>
          <Text style={styles.metricLabel}>Avg pace</Text>
          <Text style={styles.metricValue}>{paceLabel}</Text>
        </Card>
      </View>

      <View style={styles.lapControls}>
        <Button
          disabled={isBusy || isPaused}
          label="Add lap"
          leadingIcon="plus"
          onPress={() => void addSwimLap()}
          style={styles.flexTwo}
          testID="swim-add-lap-btn"
          variant="primary"
        />
        <Button
          disabled={isBusy || snapshot.laps.length === 0}
          label="Undo"
          leadingIcon="undo"
          onPress={() => void undoLastSwimLap()}
          style={styles.flexOne}
          testID="swim-undo-lap-btn"
          variant="secondaryDark"
        />
      </View>

      <View style={styles.actions}>
        <Button
          label={isPaused ? 'Resume' : 'Pause'}
          leadingIcon={isPaused ? 'play' : 'pause'}
          loading={isBusy}
          onPress={() => void (isPaused ? resumeRecording() : pauseRecording())}
          variant="secondaryOutline"
        />
        <Button
          disabled={isBusy}
          label="Finish session"
          leadingIcon="stop"
          onPress={() => setConfirmMode('finish')}
          variant="secondaryDark"
        />
        <Button
          compact
          disabled={isBusy}
          label="Discard"
          leadingIcon="trash"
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
            ? 'Save this swim to your history?'
            : 'Delete this swim and all recorded laps?'
        }
        onCancel={() => setConfirmMode('none')}
        onConfirm={() => void handleConfirm()}
        title={confirmMode === 'finish' ? 'Finish swim session?' : 'Discard swim session?'}
        visible={confirmMode !== 'none'}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  timerBlock: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  timerValue: { ...typography.heroMetric, fontSize: 58, lineHeight: 62, color: colors.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: componentDimensions.gridGutter },
  metricCard: { width: '48.5%', gap: spacing.xs },
  metricLabel: { ...typography.label, color: colors.textSecondary },
  metricValue: { ...typography.statValue, color: colors.textPrimary },
  lapControls: { flexDirection: 'row', gap: spacing.sm },
  flexOne: { flex: 1 },
  flexTwo: { flex: 2 },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
  errorCard: { borderColor: colors.statusError, backgroundColor: colors.statusErrorTint },
  errorText: { ...typography.label, color: colors.statusError },
});
