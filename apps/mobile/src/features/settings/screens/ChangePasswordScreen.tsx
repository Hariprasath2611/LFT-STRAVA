import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Badge,
  Button,
  Card,
  Icon,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { validatePasswordChangeInput } from '../../../services/auth/accountSafety';
import { FirebaseAuthServiceError } from '../../../services/auth/firebaseErrors';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface ChangePasswordScreenProps {
  onBack: () => void;
}

/**
 * Authenticated Change Password screen backed by Firebase JS SDK
 * (`EmailAuthProvider` + `reauthenticateWithCredential` + `updatePassword`).
 * - Shows form only for email/password accounts.
 * - Explains Google-managed passwords cleanly for Google-only accounts.
 * - Never logs or persists passwords; clears inputs on success and unmount.
 */
export function ChangePasswordScreen({ onBack }: ChangePasswordScreenProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAppPreferences();
  const { hasPasswordProvider, changePassword } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const inFlightRef = useRef(false);

  // Clear all password fields whenever leaving this screen.
  useEffect(() => {
    return () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    };
  }, []);

  function clearFields(): void {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  }

  async function handleSubmit(): Promise<void> {
    if (inFlightRef.current) {
      return;
    }
    setFeedback(null);
    const validation = validatePasswordChangeInput(currentPassword, newPassword, confirmPassword);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }

    setFieldErrors({});
    inFlightRef.current = true;
    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      clearFields();
      setFeedback({
        tone: 'success',
        message: 'Your password has been updated.',
      });
    } catch (err) {
      const message =
        err instanceof FirebaseAuthServiceError
          ? err.message
          : 'Could not update your password. Please try again.';
      setFeedback({ tone: 'error', message });
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <ScreenContainer
      contentStyle={[
        styles.content,
        { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
      ]}
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-change-password"
    >
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={styles.inner}>
          <ScreenHeader
            onBack={onBack}
            subtitle="Re-enter your current password to set a new one."
            title="Change password"
          />

          {!hasPasswordProvider ? (
            <Card style={styles.infoCard} testID="change-password-oauth-notice">
              <View style={styles.infoHeader}>
                <Icon color={colors.statusInfo} name="shield" size={20} />
                <Badge label="Google account" tone="info" />
              </View>
              <Text style={styles.infoTitle}>Managed by Google</Text>
              <Text style={styles.infoBody}>
                Your LFT-STRAVA account uses Google Sign-In without a separate email password.
                Manage or update your password directly in your Google Account security settings.
              </Text>
              <Button label="Back to Settings" onPress={onBack} variant="secondaryOutline" />
            </Card>
          ) : (
            <View style={styles.form}>
              {feedback ? (
                <Card
                  style={[
                    styles.feedbackCard,
                    feedback.tone === 'success' ? styles.feedbackSuccess : styles.feedbackError,
                  ]}
                  testID="change-password-feedback"
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      feedback.tone === 'success' ? styles.textSuccess : styles.textError,
                    ]}
                  >
                    {feedback.message}
                  </Text>
                </Card>
              ) : null}

              <TextField
                autoComplete="password"
                editable={!submitting}
                error={fieldErrors.currentPassword}
                isPassword
                label="Current password"
                onChangeText={(val) => {
                  setCurrentPassword(val);
                  if (fieldErrors.currentPassword) {
                    setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                  }
                  if (feedback) setFeedback(null);
                }}
                placeholder="Enter current password"
                testID="input-current-password"
                value={currentPassword}
              />

              <TextField
                autoComplete="new-password"
                editable={!submitting}
                error={fieldErrors.newPassword}
                helperText="At least 6 characters."
                isPassword
                label="New password"
                onChangeText={(val) => {
                  setNewPassword(val);
                  if (fieldErrors.newPassword) {
                    setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                  }
                  if (feedback) setFeedback(null);
                }}
                placeholder="Enter new password"
                testID="input-new-password"
                value={newPassword}
              />

              <TextField
                autoComplete="new-password"
                editable={!submitting}
                error={fieldErrors.confirmPassword}
                isPassword
                label="Confirm new password"
                onChangeText={(val) => {
                  setConfirmPassword(val);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                  if (feedback) setFeedback(null);
                }}
                placeholder="Re-enter new password"
                testID="input-confirm-password"
                value={confirmPassword}
              />

              <Button
                disabled={submitting}
                label="Update password"
                loading={submitting}
                onPress={() => void handleSubmit()}
                testID="change-password-submit"
                variant="primary"
              />
              <Button
                disabled={submitting}
                label="Cancel"
                onPress={onBack}
                variant="secondaryOutline"
              />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: spacing.xs,
  },
  inner: {
    gap: spacing.md,
  },
  form: {
    gap: spacing.md,
  },
  infoCard: {
    gap: spacing.sm,
    borderColor: colors.statusInfo,
    backgroundColor: colors.statusInfoTint,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  infoTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  infoBody: {
    ...typography.body,
    color: colors.textSecondary,
  },
  feedbackCard: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  feedbackSuccess: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTint,
  },
  feedbackError: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  feedbackText: {
    ...typography.body,
  },
  textSuccess: {
    color: colors.brandPrimary,
  },
  textError: {
    color: colors.statusError,
  },
});
