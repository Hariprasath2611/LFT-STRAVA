import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Badge, Button, Card, ScreenContainer, ScreenHeader, TextField } from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useIndoorActivity } from '../IndoorActivityContext';

export interface GymSetupScreenProps {
  onBack: () => void;
  onStarted: () => void;
}

/**
 * Gym workout entry screen — zero GPS or location permission dependency.
 */
export function GymSetupScreen({ onBack, onStarted }: GymSetupScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { startGymWorkout, isBusy, error } = useIndoorActivity();
  const [title, setTitle] = useState('');

  async function handleStart(): Promise<void> {
    try {
      await startGymWorkout(title.trim() || undefined);
      onStarted();
    } catch {
      // Error surfaced via context.
    }
  }

  return (
    <ScreenContainer motif="stripes" reduceMotion={reduceMotion} scroll testID="screen-gym-setup">
      <ScreenHeader
        eyebrow="INDOOR · MANUAL"
        onBack={onBack}
        subtitle="Log exercises, sets, reps, weights, and rest timer offline."
        title="Gym workout"
      />

      <Card style={styles.badgeCard}>
        <Badge label="Zero GPS required" tone="brand" />
        <Text style={styles.badgeText}>
          Gym recording never asks for location permission and persists every set locally in SQLite.
        </Text>
      </Card>

      <TextField
        label="Workout name (optional)"
        onChangeText={setTitle}
        placeholder="Push day, Full body, Upper..."
        value={title}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </Card>
      ) : null}

      <Button
        label="Start gym workout"
        loading={isBusy}
        onPress={() => void handleStart()}
        testID="gym-start-btn"
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  badgeCard: {
    gap: spacing.sm,
  },
  badgeText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  errorCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  errorText: {
    ...typography.label,
    color: colors.statusError,
  },
});
