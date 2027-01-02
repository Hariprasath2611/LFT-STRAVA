import React, { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native';
import { formatDurationSeconds, type SwimPoolUnit } from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { generateSecureUuid } from '../../../services/random';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useIndoorActivity } from '../IndoorActivityContext';
import {
  METERS_PER_YARD,
  POOL_LENGTH_PRESETS,
  formatSwimPace,
  validateManualSwimInput,
  validatePoolLength,
  type ManualSwimDistanceSource,
} from '../swimmingDomain';

export interface SwimmingSetupScreenProps {
  onBack: () => void;
  onStarted: () => void;
}

type SetupMode = 'live_timer' | 'manual';

/**
 * Swimming session setup screen — supports both live lap-timer recording and
 * quick manual post-swim entry (without fabricating individual lap rows).
 * Zero GPS / location permission dependency.
 */
export function SwimmingSetupScreen({
  onBack,
  onStarted,
}: SwimmingSetupScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { startSwimSession, saveManualSwimSession, isBusy, error } = useIndoorActivity();

  const [mode, setMode] = useState<SetupMode>('live_timer');
  const [title, setTitle] = useState('');
  const [poolValue, setPoolValue] = useState<string>('');
  const [poolUnit, setPoolUnit] = useState<SwimPoolUnit>('m');

  // Manual entry fields
  const [distanceSource, setDistanceSource] = useState<ManualSwimDistanceSource>('laps');
  const [lapsInput, setLapsInput] = useState('');
  const [distanceInput, setDistanceInput] = useState('');
  const [hoursInput, setHoursInput] = useState('');
  const [minutesInput, setMinutesInput] = useState('');
  const [secondsInput, setSecondsInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Stable draft UUID prevents duplicate activity creation when retrying a failed manual save.
  const manualSessionUuidRef = useRef<string>(generateSecureUuid());

  const manualPreview = useMemo(() => {
    if (mode !== 'manual') return null;
    const parsedPool = Number(poolValue);
    try {
      return validateManualSwimInput({
        poolLengthValue: parsedPool,
        poolLengthUnit: poolUnit,
        distanceSource,
        lapsInput,
        distanceInput,
        hoursInput,
        minutesInput,
        secondsInput,
        title,
        notes: notesInput,
      });
    } catch {
      return null;
    }
  }, [
    distanceInput,
    distanceSource,
    hoursInput,
    lapsInput,
    minutesInput,
    mode,
    notesInput,
    poolUnit,
    poolValue,
    secondsInput,
    title,
  ]);

  async function handleStartLive(): Promise<void> {
    if (submitting || isBusy) return;
    setLocalError(null);
    const parsed = Number(poolValue);
    try {
      validatePoolLength(parsed, poolUnit);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Select a valid pool length.');
      return;
    }

    setSubmitting(true);
    try {
      await startSwimSession({
        poolLengthValue: parsed,
        poolLengthUnit: poolUnit,
        title: title.trim() || undefined,
      });
      onStarted();
    } catch {
      // Surfaced via context error.
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveManual(): Promise<void> {
    if (submitting || isBusy) return;
    setLocalError(null);
    const parsedPool = Number(poolValue);
    try {
      validateManualSwimInput({
        poolLengthValue: parsedPool,
        poolLengthUnit: poolUnit,
        distanceSource,
        lapsInput,
        distanceInput,
        hoursInput,
        minutesInput,
        secondsInput,
        title,
        notes: notesInput,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Check your swimming session inputs.');
      return;
    }

    setSubmitting(true);
    try {
      await saveManualSwimSession(manualSessionUuidRef.current, {
        poolLengthValue: parsedPool,
        poolLengthUnit: poolUnit,
        distanceSource,
        lapsInput,
        distanceInput,
        hoursInput,
        minutesInput,
        secondsInput,
        title,
        notes: notesInput,
      });
      // Rotate draft ID only after a confirmed save.
      manualSessionUuidRef.current = generateSecureUuid();
      onStarted();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to save manual swim right now. Your inputs are preserved — tap Retry.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const busy = submitting || isBusy;
  const previewDistanceLabel = manualPreview
    ? poolUnit === 'yd'
      ? `${Math.round(manualPreview.totalDistanceMeters / METERS_PER_YARD)} yd`
      : `${Math.round(manualPreview.totalDistanceMeters)} m`
    : '—';
  const previewPaceLabel = manualPreview
    ? poolUnit === 'yd'
      ? formatSwimPace(manualPreview.averagePaceSecPer100yd, 'yd')
      : formatSwimPace(manualPreview.averagePaceSecPer100m, 'm')
    : '—';

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.flexOne}>
      <ScreenContainer
        edges={['top', 'bottom', 'left', 'right']}
        motif="none"
        reduceMotion={reduceMotion}
        scroll
        testID="screen-swim-setup"
      >
        <ScreenHeader
          eyebrow="Indoor"
          onBack={onBack}
          subtitle={
            mode === 'manual'
              ? 'Log a completed pool swim without individual lap splits.'
              : 'Set your pool length before you start.'
          }
          title="Swimming session"
        />

        {/* Mode toggle: Live timer | Manual entry */}
        <View style={styles.segmentRow}>
          <Button
            compact
            disabled={busy}
            label="Live timer"
            onPress={() => {
              setMode('live_timer');
              setLocalError(null);
            }}
            style={styles.flexOne}
            testID="swim-mode-live"
            variant={mode === 'live_timer' ? 'primary' : 'secondaryDark'}
          />
          <Button
            compact
            disabled={busy}
            label="Manual entry"
            onPress={() => {
              setMode('manual');
              setLocalError(null);
            }}
            style={styles.flexOne}
            testID="swim-mode-manual"
            variant={mode === 'manual' ? 'primary' : 'secondaryDark'}
          />
        </View>

        <View style={styles.modeNote}>
          <Text style={styles.modeNoteText}>
            {mode === 'manual'
              ? 'Manual entry · Saves offline without fabricating laps'
              : '1 lap = 1 pool length · Works offline without GPS'}
          </Text>
        </View>

        <TextField
          editable={!busy}
          label="Session name (optional)"
          maxLength={160}
          onChangeText={setTitle}
          placeholder="Morning laps, Endurance swim..."
          value={title}
        />

        <Text style={styles.sectionLabel}>Pool length presets</Text>
        <View style={styles.presetGrid}>
          {POOL_LENGTH_PRESETS.map((preset) => {
            const selected = Number(poolValue) === preset.value && poolUnit === preset.unit;
            return (
              <Button
                compact
                disabled={busy}
                key={preset.label}
                label={preset.label}
                onPress={() => {
                  setPoolValue(String(preset.value));
                  setPoolUnit(preset.unit);
                  setLocalError(null);
                }}
                style={styles.presetBtn}
                variant={selected ? 'primary' : 'secondaryDark'}
              />
            );
          })}
        </View>

        <View style={styles.customRow}>
          <View style={styles.customInput}>
            <TextField
              editable={!busy}
              keyboardType="decimal-pad"
              label="Custom length (5–100)"
              onChangeText={(val) => {
                setPoolValue(val);
                setLocalError(null);
              }}
              placeholder="e.g. 25"
              value={poolValue}
            />
          </View>
          <View style={styles.unitButtons}>
            <Button
              compact
              disabled={busy}
              label="m"
              onPress={() => setPoolUnit('m')}
              variant={poolUnit === 'm' ? 'primary' : 'secondaryDark'}
            />
            <Button
              compact
              disabled={busy}
              label="yd"
              onPress={() => setPoolUnit('yd')}
              variant={poolUnit === 'yd' ? 'primary' : 'secondaryDark'}
            />
          </View>
        </View>

        {mode === 'manual' ? (
          <View style={styles.manualSection} testID="swim-manual-form">
            <Text style={styles.sectionLabel}>Distance input</Text>
            <View style={styles.segmentRow}>
              <Button
                compact
                disabled={busy}
                label="Total laps"
                onPress={() => {
                  setDistanceSource('laps');
                  setLocalError(null);
                }}
                style={styles.flexOne}
                testID="swim-source-laps"
                variant={distanceSource === 'laps' ? 'primary' : 'secondaryDark'}
              />
              <Button
                compact
                disabled={busy}
                label={`Distance (${poolUnit})`}
                onPress={() => {
                  setDistanceSource('distance');
                  setLocalError(null);
                }}
                style={styles.flexOne}
                testID="swim-source-distance"
                variant={distanceSource === 'distance' ? 'primary' : 'secondaryDark'}
              />
            </View>

            {distanceSource === 'laps' ? (
              <TextField
                editable={!busy}
                keyboardType="number-pad"
                label="Completed laps (1–2000)"
                onChangeText={(val) => {
                  setLapsInput(val);
                  setLocalError(null);
                }}
                placeholder="e.g. 40"
                testID="swim-manual-laps-input"
                value={lapsInput}
              />
            ) : (
              <TextField
                editable={!busy}
                keyboardType="decimal-pad"
                label={`Total distance (${poolUnit})`}
                onChangeText={(val) => {
                  setDistanceInput(val);
                  setLocalError(null);
                }}
                placeholder={poolUnit === 'yd' ? 'e.g. 1000' : 'e.g. 1000'}
                testID="swim-manual-distance-input"
                value={distanceInput}
              />
            )}

            <Text style={styles.sectionLabel}>Total duration</Text>
            <View style={styles.durationRow}>
              <View style={styles.flexOne}>
                <TextField
                  editable={!busy}
                  keyboardType="number-pad"
                  label="Hours"
                  onChangeText={(val) => {
                    setHoursInput(val);
                    setLocalError(null);
                  }}
                  placeholder="0"
                  value={hoursInput}
                />
              </View>
              <View style={styles.flexOne}>
                <TextField
                  editable={!busy}
                  keyboardType="number-pad"
                  label="Min"
                  onChangeText={(val) => {
                    setMinutesInput(val);
                    setLocalError(null);
                  }}
                  placeholder="30"
                  testID="swim-manual-min-input"
                  value={minutesInput}
                />
              </View>
              <View style={styles.flexOne}>
                <TextField
                  editable={!busy}
                  keyboardType="number-pad"
                  label="Sec"
                  onChangeText={(val) => {
                    setSecondsInput(val);
                    setLocalError(null);
                  }}
                  placeholder="00"
                  testID="swim-manual-sec-input"
                  value={secondsInput}
                />
              </View>
            </View>

            <TextField
              editable={!busy}
              label="Notes (optional)"
              maxLength={2000}
              multiline
              onChangeText={setNotesInput}
              placeholder="Drills, effort, pool conditions..."
              value={notesInput}
            />

            <Card style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <Text style={styles.previewTitle}>Summary preview</Text>
                <Badge label="Manual entry" tone="info" />
              </View>
              <View style={styles.previewGrid}>
                <View style={styles.flexOne}>
                  <Text style={styles.previewLabel}>Distance</Text>
                  <Text style={styles.previewValue}>{previewDistanceLabel}</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.previewLabel}>Duration</Text>
                  <Text style={styles.previewValue}>
                    {manualPreview ? formatDurationSeconds(manualPreview.durationSeconds) : '—'}
                  </Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.previewLabel}>Avg pace</Text>
                  <Text style={styles.previewValue}>{previewPaceLabel}</Text>
                </View>
              </View>
              <Text style={styles.modeNoteText}>No individual lap splits will be fabricated.</Text>
            </Card>
          </View>
        ) : null}

        {localError || error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{localError ?? error}</Text>
          </Card>
        ) : null}

        {mode === 'manual' ? (
          <Button
            label="Save manual swim"
            leadingIcon="check"
            loading={busy}
            onPress={() => void handleSaveManual()}
            testID="swim-save-manual-btn"
            variant="primary"
          />
        ) : (
          <Button
            label="Start Swimming"
            leadingIcon="swimming"
            loading={busy}
            onPress={() => void handleStartLive()}
            testID="swim-start-btn"
            variant="primary"
          />
        )}
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  segmentRow: { flexDirection: 'row', gap: spacing.sm },
  modeNote: { paddingVertical: spacing.xs },
  modeNoteText: { ...typography.label, color: colors.textSecondary },
  sectionLabel: { ...typography.label, color: colors.textSecondary },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  presetBtn: { width: '48.5%' },
  customRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  customInput: { flex: 1 },
  unitButtons: { flexDirection: 'row', gap: spacing.xs },
  manualSection: { gap: spacing.sm },
  durationRow: { flexDirection: 'row', gap: spacing.sm },
  previewCard: { gap: spacing.sm },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  previewTitle: { ...typography.cardTitle, color: colors.textPrimary },
  previewGrid: { flexDirection: 'row', gap: spacing.sm },
  previewLabel: { ...typography.caption, color: colors.textSecondary },
  previewValue: { ...typography.statValue, fontSize: 18, lineHeight: 22, color: colors.textPrimary },
  errorCard: { borderColor: colors.statusError, backgroundColor: colors.statusErrorTint },
  errorText: { ...typography.label, color: colors.statusError },
});
