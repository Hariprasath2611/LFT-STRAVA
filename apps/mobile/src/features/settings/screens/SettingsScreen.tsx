import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Icon,
  ScreenContainer,
  ScreenHeader,
  ToggleRow,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface SettingsScreenProps {
  onBack: () => void;
  onOpenEditProfile: () => void;
  onOpenPrivacy: () => void;
}

/**
 * Approved Settings layout (UI-desing/Settings.png):
 * - Replaces bare "On"/"Off" text with accessible native Switch ToggleRow controls (M-03).
 * - Adds ConfirmDialog for Log out & Log out all devices (H-09).
 */
export function SettingsScreen({
  onBack,
  onOpenEditProfile,
  onOpenPrivacy,
}: SettingsScreenProps): React.JSX.Element {
  const { logout, logoutAll, isBusy } = useAuth();
  const {
    distanceUnit,
    notificationsEnabled,
    reduceMotion,
    setDistanceUnit,
    setNotificationsEnabled,
    setReduceMotion,
  } = useAppPreferences();

  const [confirmMode, setConfirmMode] = useState<'none' | 'logout' | 'logoutAll'>('none');

  async function handleConfirmedLogout(): Promise<void> {
    const mode = confirmMode;
    setConfirmMode('none');
    if (mode === 'logoutAll') {
      await logoutAll();
    } else if (mode === 'logout') {
      await logout();
    }
  }

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
      <ScreenHeader onBack={onBack} title="Settings" />

      <Card onPress={onOpenEditProfile} style={styles.navRow}>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Account</Text>
          <Text style={styles.navSubtitle}>Profile details and email</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      <Card onPress={onOpenPrivacy} style={styles.navRow}>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Privacy</Text>
          <Text style={styles.navSubtitle}>Activity visibility and route masking</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      <Card style={styles.navRow}>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Connected devices</Text>
          <Text style={styles.navSubtitle}>Health sync & wearables</Text>
        </View>
        <Badge label="v1.1 / Phase 2+" tone="neutral" />
      </Card>

      <Text style={styles.sectionLabel}>Preferences (local shell preview)</Text>

      <ToggleRow
        description="Display distances in kilometres instead of miles."
        label="Kilometres"
        onValueChange={(next) => setDistanceUnit(next ? 'km' : 'mi')}
        value={distanceUnit === 'km'}
      />

      <ToggleRow
        description="Goal reminders and social activity alerts."
        label="Notifications"
        onValueChange={setNotificationsEnabled}
        value={notificationsEnabled}
      />

      <ToggleRow
        description="Disables ambient background motifs."
        label="Reduce motion"
        onValueChange={setReduceMotion}
        value={reduceMotion}
      />

      <View style={styles.logoutGroup}>
        <Button
          disabled={isBusy}
          label="Log out"
          onPress={() => setConfirmMode('logout')}
          testID="settings-logout-btn"
          variant="secondaryOutline"
        />
        <Button
          disabled={isBusy}
          label="Log out from all devices"
          onPress={() => setConfirmMode('logoutAll')}
          variant="destructive"
        />
      </View>

      <ConfirmDialog
        confirmLabel={confirmMode === 'logoutAll' ? 'Log out all' : 'Log out'}
        destructive
        loading={isBusy}
        message={
          confirmMode === 'logoutAll'
            ? 'This revokes every active refresh session across all your devices.'
            : 'Are you sure you want to sign out of this device?'
        }
        onCancel={() => setConfirmMode('none')}
        onConfirm={() => void handleConfirmedLogout()}
        title={confirmMode === 'logoutAll' ? 'Log out everywhere?' : 'Log out?'}
        visible={confirmMode !== 'none'}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  navText: {
    flex: 1,
    gap: 2,
  },
  navTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  navSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  logoutGroup: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
