import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  ScreenContainer,
  ScreenHeader,
  SessionExpiredBanner,
  TextField,
} from '../../../components';
import type { AuthStackParamList } from '../../../navigation/types';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../AuthContext';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation }: Props): React.JSX.Element {
  const { forgotPassword, firebaseConfigured, error, clearError, isBusy } = useAuth();
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState<string | null>(null);

  async function handleSubmit(): Promise<void> {
    if (!email.trim()) return;
    try {
      const msg = await forgotPassword(email);
      setConfirmation(msg);
    } catch {
      // AuthContext displays backend error state.
    }
  }

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="stripes" scroll>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.content}>
          <ScreenHeader
            eyebrow="LFT-STRAVA"
            onBack={() => {
              clearError();
              navigation.goBack();
            }}
            subtitle="Enter your email to receive a short-lived, single-use reset link."
            title="Reset password"
          />

          {!firebaseConfigured ? (
            <SessionExpiredBanner message="Firebase Authentication is not configured yet. Add EXPO_PUBLIC_FIREBASE_* values in apps/mobile/.env." />
          ) : null}
          {error ? <SessionExpiredBanner message={error} /> : null}

          {confirmation ? (
            <Card style={styles.confirmationCard}>
              <Text style={styles.confirmationText}>{confirmation}</Text>
            </Card>
          ) : null}

          <TextField
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            label="Email"
            onChangeText={(val) => {
              if (error) clearError();
              setEmail(val);
            }}
            placeholder="athlete@example.com"
            value={email}
          />

          <Button
            label="Send reset link"
            loading={isBusy}
            onPress={() => void handleSubmit()}
            variant="primary"
          />

          <Button
            compact
            label="Back to Log in"
            onPress={() => {
              clearError();
              navigation.goBack();
            }}
            variant="ghost"
          />
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xl,
  },
  confirmationCard: {
    borderColor: colors.brandPrimary,
  },
  confirmationText: {
    ...typography.body,
    color: colors.brandPrimary,
  },
});
