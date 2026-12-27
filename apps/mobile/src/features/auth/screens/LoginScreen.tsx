import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { Button, ScreenContainer, ScreenHeader, SessionExpiredBanner, TextField } from '../../../components';
import type { AuthStackParamList } from '../../../navigation/types';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../AuthContext';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): React.JSX.Element {
  const { login, loginWithOAuth, firebaseConfigured, error, clearError, isBusy } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(): Promise<void> {
    if (!email.trim() || !password) {
      setLocalError('Enter both your email and password.');
      return;
    }
    setLocalError(null);
    try {
      await login(email, password);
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
            subtitle="Sign in to track, review, and evolve."
            title="Welcome back"
          />

          {!firebaseConfigured ? (
            <SessionExpiredBanner message="Firebase Authentication is not configured yet. Add EXPO_PUBLIC_FIREBASE_* values in apps/mobile/.env." />
          ) : null}
          {error ? <SessionExpiredBanner message={error} /> : null}

          <View style={styles.form}>
            <TextField
              autoCapitalize="none"
              autoComplete="email"
              error={localError && !email.trim() ? 'Email is required.' : null}
              keyboardType="email-address"
              label="Email"
              onChangeText={(val) => {
                if (error) clearError();
                if (localError) setLocalError(null);
                setEmail(val);
              }}
              placeholder="athlete@example.com"
              value={email}
            />

            <TextField
              autoComplete="password"
              error={localError && !password ? 'Password is required.' : null}
              isPassword
              label="Password"
              onChangeText={(val) => {
                if (error) clearError();
                if (localError) setLocalError(null);
                setPassword(val);
              }}
              placeholder="Enter password"
              value={password}
            />

            <View style={styles.forgotRow}>
              <Button
                compact
                label="Forgot password?"
                onPress={() => {
                  clearError();
                  navigation.navigate('ForgotPassword');
                }}
                variant="ghost"
              />
            </View>
          </View>

          <View style={styles.actions}>
            <Button
              label="Log in"
              loading={isBusy}
              onPress={() => void handleSubmit()}
              testID="login-submit"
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
            <Text style={styles.footerLabel}>New to LFT-STRAVA?</Text>
            <Button
              compact
              label="Create account"
              onPress={() => {
                clearError();
                navigation.navigate('Register');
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
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -spacing.xs,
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
