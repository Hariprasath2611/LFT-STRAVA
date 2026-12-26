import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): React.JSX.Element {
  const { login, loginWithOAuth, error, clearError, isBusy } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function handleSubmit(): Promise<void> {
    if (!email.trim() || !password) return;
    try {
      await login(email, password);
    } catch {
      // Error surfaced through AuthContext.
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <Text style={styles.eyebrow}>LFT-STRAVA</Text>
        <Text style={styles.title}>Sign In</Text>
        <Text style={styles.subtitle}>MOVE. TRACK. COMPETE. EVOLVE.</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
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

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Password</Text>
          <TextInput
            autoComplete="password"
            onChangeText={(val) => {
              if (error) clearError();
              setPassword(val);
            }}
            placeholder="Enter password"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            style={styles.input}
            value={password}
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
            <Text style={styles.primaryButtonText}>Sign In</Text>
          )}
        </Pressable>

        <View style={styles.oauthRow}>
          <Pressable
            disabled={isBusy}
            onPress={() => void loginWithOAuth('google')}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Continue with Google</Text>
          </Pressable>
          <Pressable
            disabled={isBusy}
            onPress={() => void loginWithOAuth('apple')}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Continue with Apple</Text>
          </Pressable>
        </View>

        <View style={styles.footerLinks}>
          <Pressable onPress={() => navigation.navigate('ForgotPassword')}>
            <Text style={styles.linkText}>Forgot password?</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Register')}>
            <Text style={styles.linkTextAccent}>Create account</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgCanvas },
  container: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  eyebrow: { color: colors.brandPrimary, fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 13, marginBottom: spacing.xs },
  errorBox: {
    borderColor: colors.statusError,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.md,
    backgroundColor: colors.surfaceCard,
  },
  errorText: { color: colors.statusError, fontSize: 13 },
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
    marginTop: spacing.xs,
  },
  primaryButtonText: { color: colors.textInverse, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  oauthRow: { gap: spacing.sm, marginTop: spacing.xs },
  secondaryButton: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  secondaryButtonText: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  footerLinks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  linkText: { color: colors.textSecondary, fontSize: 13 },
  linkTextAccent: { color: colors.brandPrimary, fontSize: 13, fontWeight: '600' },
});
