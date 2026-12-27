import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { Button, ScreenContainer, ScreenHeader, SessionExpiredBanner, TextField } from '../../../components';
import type { AuthStackParamList } from '../../../navigation/types';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../AuthContext';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export function RegisterScreen({ navigation }: Props): React.JSX.Element {
  const { register, loginWithOAuth, firebaseConfigured, error, clearError, isBusy } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  async function handleSubmit(): Promise<void> {
    if (fullName.trim().length < 2 || !email.trim() || password.length < 6) {
      setValidationError('Enter your name, valid email, and a 6+ character password.');
      return;
    }
    setValidationError(null);
    try {
      await register(fullName, email, password);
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
            subtitle="Every run, ride and rep in one place."
            title="Create account"
          />

          {!firebaseConfigured ? (
            <SessionExpiredBanner message="Firebase Authentication is not configured yet. Add EXPO_PUBLIC_FIREBASE_* values in apps/mobile/.env." />
          ) : null}
          {error || validationError ? (
            <SessionExpiredBanner message={error ?? validationError ?? ''} />
          ) : null}

          <View style={styles.form}>
            <TextField
              autoComplete="name"
              label="Full name"
              onChangeText={(val) => {
                if (error) clearError();
                if (validationError) setValidationError(null);
                setFullName(val);
              }}
              placeholder="Your name"
              value={fullName}
            />

            <TextField
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              label="Email"
              onChangeText={(val) => {
                if (error) clearError();
                if (validationError) setValidationError(null);
                setEmail(val);
              }}
              placeholder="athlete@example.com"
              value={email}
            />

            <TextField
              autoComplete="new-password"
              helperText="Minimum 6 characters (stronger passwords recommended)."
              isPassword
              label="Password"
              onChangeText={(val) => {
                if (error) clearError();
                if (validationError) setValidationError(null);
                setPassword(val);
              }}
              placeholder="Create a strong password"
              value={password}
            />
          </View>

          <View style={styles.actions}>
            <Button
              label="Create account"
              loading={isBusy}
              onPress={() => void handleSubmit()}
              testID="register-submit"
              variant="primary"
            />
            <Button
              disabled={isBusy}
              label="Continue with Google"
              onPress={() => void loginWithOAuth('google')}
              variant="secondaryOutline"
            />
            <Button
              disabled={isBusy}
              label="Continue with Apple"
              onPress={() => void loginWithOAuth('apple')}
              variant="secondaryOutline"
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerLabel}>Already have an account?</Text>
            <Button
              compact
              label="Log in"
              onPress={() => {
                clearError();
                navigation.navigate('Login');
              }}
              variant="ghost"
            />
          </View>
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
  form: {
    gap: spacing.md,
  },
  actions: {
    gap: spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  footerLabel: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
