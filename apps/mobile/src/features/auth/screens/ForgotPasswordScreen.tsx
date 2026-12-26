import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../../navigation/RootNavigator';
import { colors, radii, spacing } from '../../../theme/tokens';
import { useAuth } from '../AuthContext';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation }: Props): React.JSX.Element {
  const { forgotPassword, error, clearError, isBusy } = useAuth();
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState<string | null>(null);

  async function handleSubmit(): Promise<void> {
    if (!email.trim()) return;
    try {
      const msg = await forgotPassword(email);
      setConfirmation(msg);
    } catch {
      // Error surfaced through AuthContext.
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>LFT-STRAVA</Text>
        <Text style={styles.title}>Reset Password</Text>
        <Text style={styles.subtitle}>
          Enter your email to receive a short-lived, single-use reset link.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {confirmation ? (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{confirmation}</Text>
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            onChangeText={(val) => {
              if (error) clearError();
              setEmail(val);
            }}
            placeholder="athlete@example.com"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
            value={email}
          />
        </View>

        <Pressable
          disabled={isBusy}
          onPress={() => void handleSubmit()}
          style={[styles.primaryButton, isBusy && styles.disabled]}
        >
          {isBusy ? (
            <ActivityIndicator color={colors.textInverse} />
          ) : (
            <Text style={styles.primaryButtonText}>Send Reset Link</Text>
          )}
        </Pressable>

        <Pressable onPress={() => navigation.goBack()} style={styles.backLink}>
          <Text style={styles.linkText}>Back to Sign In</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgCanvas },
  container: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  eyebrow: { color: colors.brandPrimary, fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 13 },
  errorBox: {
    borderColor: colors.statusError,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.md,
    backgroundColor: colors.surfaceCard,
  },
  errorText: { color: colors.statusError, fontSize: 13 },
  infoBox: {
    borderColor: colors.brandPrimary,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.md,
    backgroundColor: colors.surfaceCard,
  },
  infoText: { color: colors.brandPrimary, fontSize: 13 },
  fieldGroup: { gap: spacing.xs },
  label: { color: colors.textSecondary, fontSize: 12 },
  input: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.button,
    color: colors.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 15,
  },
  primaryButton: {
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  primaryButtonText: { color: colors.textInverse, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  backLink: { alignItems: 'center', marginTop: spacing.sm },
  linkText: { color: colors.textSecondary, fontSize: 13 },
});
