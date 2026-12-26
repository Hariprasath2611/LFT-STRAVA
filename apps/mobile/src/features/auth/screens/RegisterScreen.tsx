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

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export function RegisterScreen({ navigation }: Props): React.JSX.Element {
  const { register, loginWithOAuth, error, clearError, isBusy } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function handleSubmit(): Promise<void> {
    if (!fullName.trim() || !email.trim() || !password) return;
    try {
      await register(fullName, email, password);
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
        <Text style={styles.title}>Create Account</Text>
        <Text style={styles.subtitle}>Min 10 characters with upper, lower, and a digit.</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput
            autoComplete="name"
            onChangeText={(val) => {
              if (error) clearError();
              setFullName(val);
            }}
            placeholder="Your name"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
            value={fullName}
          />
        </View>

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
            autoComplete="new-password"
            onChangeText={(val) => {
              if (error) clearError();
              setPassword(val);
            }}
            placeholder="At least 10 characters"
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
            <Text style={styles.primaryButtonText}>Create Account</Text>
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

        <Pressable onPress={() => navigation.navigate('Login')} style={styles.backLink}>
          <Text style={styles.linkText}>Already have an account? Sign In</Text>
        </Pressable>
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
  backLink: { alignItems: 'center', marginTop: spacing.sm },
  linkText: { color: colors.brandPrimary, fontSize: 13, fontWeight: '600' },
});
