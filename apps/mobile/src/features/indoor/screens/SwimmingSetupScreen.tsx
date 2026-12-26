import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SwimPoolUnit } from '@lft-strava/shared';
import { Badge, Button, Card, ScreenContainer, ScreenHeader, TextField } from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useIndoorActivity } from '../IndoorActivityContext';
import { POOL_LENGTH_PRESETS, validatePoolLength } from '../swimmingDomain';

export interface SwimmingSetupScreenProps {
  onBack: () => void;
  onStarted: () => void;
}

/**
 * Swimming session setup screen — explicitly requires pool length & unit selection.
 * Zero GPS / location permission dependency.
 */
export function SwimmingSetupScreen({
  onBack,
  onStarted,
}: SwimmingSetupScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { startSwimSession, isBusy, error } = useIndoorActivity();
  const [title, setTitle] = useState('');
  const [poolValue, setPoolValue] = useState<string>('');
  const [poolUnit, setPoolUnit] = useState<SwimPoolUnit>('m');
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleStart(): Promise<void> {
    setLocalError(null);
    const parsed = Number(poolValue);
    try {
      validatePoolLength(parsed, poolUnit);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Select a valid pool length.');
      return;
    }

    try {
      await startSwimSession({
        poolLengthValue: parsed,
        poolLengthUnit: poolUnit,
        title: title.trim() || undefined,
      });
      onStarted();
    } catch {
      // Surfaced via context error.
    }
  }

  return (
    <ScreenContainer motif="stripes" reduceMotion={reduceMotion} scroll testID="screen-swim-setup">
      <ScreenHeader
        eyebrow="INDOOR · MANUAL"
        onBack={onBack}
        subtitle="Select your pool length explicitly before recording laps."
        title="Swimming session"
      />

      <Card style={styles.badgeCard}>
        <Badge label="Zero GPS required" tone="brand" />
        <Text style={styles.badgeText}>
          1 lap equals 1 pool length. Distance is calculated from completed laps × pool length.
        </Text>
      </Card>

      <TextField
        label="Session name (optional)"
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
            label="m"
            onPress={() => setPoolUnit('m')}
            variant={poolUnit === 'm' ? 'primary' : 'secondaryDark'}
          />
          <Button
            compact
            label="yd"
            onPress={() => setPoolUnit('yd')}
            variant={poolUnit === 'yd' ? 'primary' : 'secondaryDark'}
          />
        </View>
      </View>

      {localError || error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{localError ?? error}</Text>
        </Card>
      ) : null}

      <Button
        label="Start swimming session"
        loading={isBusy}
        onPress={() => void handleStart()}
        testID="swim-start-btn"
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  badgeCard: { gap: spacing.sm },
  badgeText: { ...typography.body, color: colors.textSecondary },
  sectionLabel: { ...typography.label, color: colors.textSecondary },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  presetBtn: { width: '48.5%' },
  customRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  customInput: { flex: 1 },
  unitButtons: { flexDirection: 'row', gap: spacing.xs },
  errorCard: { borderColor: colors.statusError, backgroundColor: colors.statusErrorTint },
  errorText: { ...typography.label, color: colors.statusError },
});
