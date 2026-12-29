import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Icon,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface DeleteAccountScreenProps {
  onBack: () => void;
}

const CONFIRM_PHRASE = 'DELETE';

/**
 * Multi-step in-app Account Deletion screen reusing existing
 * `AuthContext.deleteAccount()` -> `executeAccountDeletion()`:
 * - Marks account pending_deletion on backend & disables sign-in first.
 * - Purges strictly this account's local SQLite records ONLY after server success.
 * - Never deletes local records if server deletion fails.
 */
export function DeleteAccountScreen({ onBack }: DeleteAccountScreenProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAppPreferences();
  const { user, deleteAccount } = useAuth();
  const { syncSummary } = useActivityData();

  const [confirmationInput, setConfirmationInput] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const phraseMatches = confirmationInput.trim().toUpperCase() === CONFIRM_PHRASE;

  async function handleConfirmedDeletion(): Promise<void> {
    if (inFlightRef.current) {
      return;
    }
    setConfirmOpen(false);
    setErrorMessage(null);
    inFlightRef.current = true;
    setSubmitting(true);
    try {
      await deleteAccount();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not delete your account right now. Your local workouts remain intact.';
      setErrorMessage(msg);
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
      testID="screen-delete-account"
    >
      <ScreenHeader
        onBack={onBack}
        subtitle="Permanently close your LFT-STRAVA account."
        title="Delete account"
      />

      <Card style={styles.warningCard}>
        <View style={styles.warningHeader}>
          <Icon color={colors.statusError} name="alert" size={20} />
          <Badge label="Irreversible action" tone="error" />
        </View>
        <Text style={styles.warningTitle}>What happens when you delete your account</Text>
        <View style={styles.bulletList}>
          <Text style={styles.bullet}>
            • Your account ({user?.email ?? 'signed-in user'}) is marked pending deletion and
            sign-in is disabled immediately.
          </Text>
          <Text style={styles.bullet}>
            • Active Firebase sessions and refresh tokens are revoked across devices.
          </Text>
          <Text style={styles.bullet}>
            • After the server confirms deletion, all workouts, GPS tracks, Gym/Swim logs, and
            conflict records stored for this account on this device are removed.
          </Text>
          <Text style={styles.bullet}>
            • If the server request fails or you are offline, nothing on this device is deleted.
          </Text>
          <Text style={styles.bullet}>
            • Deleted activity content on the server follows the approved retention schedule (90-day
            content purge with minimal tombstone metadata kept while required).
          </Text>
        </View>
      </Card>

      {syncSummary.totalUnsynced > 0 ? (
        <Card style={styles.unsyncedCard} testID="delete-account-unsynced-warning">
          <Text style={styles.unsyncedTitle}>
            {syncSummary.totalUnsynced} unsynchronized{' '}
            {syncSummary.totalUnsynced === 1 ? 'activity' : 'activities'} on this device
          </Text>
          <Text style={styles.unsyncedBody}>
            Deleting your account removes unsynchronized local workouts for this account once the
            server confirms deletion.
          </Text>
        </Card>
      ) : null}

      {errorMessage ? (
        <Card style={styles.errorCard} testID="delete-account-error">
          <Text style={styles.errorText}>{errorMessage}</Text>
        </Card>
      ) : null}

      <TextField
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!submitting}
        helperText={`Type ${CONFIRM_PHRASE} to enable account deletion.`}
        label="Confirmation"
        onChangeText={(val) => {
          setConfirmationInput(val);
          if (errorMessage) setErrorMessage(null);
        }}
        placeholder={CONFIRM_PHRASE}
        testID="input-delete-confirm"
        value={confirmationInput}
      />

      <Button
        disabled={!phraseMatches || submitting}
        label="Delete my account"
        leadingIcon="trash"
        loading={submitting}
        onPress={() => setConfirmOpen(true)}
        testID="delete-account-submit"
        variant="destructive"
      />
      <Button
        disabled={submitting}
        label="Cancel"
        onPress={onBack}
        variant="secondaryOutline"
      />

      <ConfirmDialog
        confirmLabel="Permanently delete"
        destructive
        loading={submitting}
        message="This will immediately disable sign-in and remove this account's local data after the server confirms deletion. This cannot be undone."
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmedDeletion()}
        title="Permanently delete your account?"
        visible={confirmOpen}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.xs,
    gap: spacing.md,
  },
  warningCard: {
    gap: spacing.sm,
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  warningTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  bulletList: {
    gap: spacing.xs,
  },
  bullet: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  unsyncedCard: {
    gap: 4,
    borderColor: colors.statusWarning,
    backgroundColor: colors.statusWarningTint,
  },
  unsyncedTitle: {
    ...typography.cardTitle,
    color: colors.statusWarning,
  },
  unsyncedBody: {
    ...typography.label,
    color: colors.textSecondary,
  },
  errorCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  errorText: {
    ...typography.body,
    color: colors.statusError,
  },
});
