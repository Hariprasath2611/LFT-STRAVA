import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, ScreenContainer, ScreenHeader, TextField } from '../../../components';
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
        eyebrow="Indoor"
        onBack={onBack}
        subtitle="Track sets, reps, weights, and rest time."
        title="Gym workout"
      />

      <View style={styles.modeNote}>
        <Text style={styles.modeNoteText}>Works offline · No GPS required</Text>
      </View>

      <TextField
        label="Workout name (optional)"
        onChangeText={setTitle}
        placeholder="Push day, Upper body, Full body"
        value={title}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </Card>
      ) : null}

      <Button
        label="Start Gym"
        leadingIcon="gym"
        loading={isBusy}
        onPress={() => void handleStart()}
        testID="gym-start-btn"
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  modeNote: {
    paddingVertical: spacing.xs,
  },
  modeNoteText: {
    ...typography.label,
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
