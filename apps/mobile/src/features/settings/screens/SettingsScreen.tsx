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
import { colors, componentDimensions, radii, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface SettingsScreenProps {
  onBack: () => void;
  onOpenEditProfile: () => void;
  onOpenPrivacy: () => void;
  onOpenNotifications?: () => void;
}

/**
 * Settings screen aligned to the compact LFT-STRAVA design system.
 */
export function SettingsScreen({
  onBack,
  onOpenEditProfile,
  onOpenPrivacy,
  onOpenNotifications,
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
    <ScreenContainer
      contentStyle={styles.scrollContent}
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
    >
      <ScreenHeader onBack={onBack} title="Settings" />

      <Card onPress={onOpenEditProfile} style={styles.navRow}>
        <View style={styles.navIconWrap}>
          <Icon color={colors.brandPrimary} name="profile" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Account</Text>
          <Text style={styles.navSubtitle}>Name, username, and email</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      <Card onPress={onOpenPrivacy} style={styles.navRow}>
        <View style={styles.navIconWrap}>
          <Icon color={colors.brandPrimary} name="shield" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Privacy</Text>
          <Text style={styles.navSubtitle}>Visibility and route masking</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      {onOpenNotifications ? (
        <Card onPress={onOpenNotifications} style={styles.navRow}>
          <View style={styles.navIconWrap}>
            <Icon color={colors.brandPrimary} name="bell" size={20} />
          </View>
          <View style={styles.navText}>
            <Text style={styles.navTitle}>Notifications</Text>
            <Text style={styles.navSubtitle}>Alerts and sync updates</Text>
          </View>
          <Icon color={colors.textSecondary} name="chevronRight" size={20} />
        </Card>
      ) : null}

      <Card style={styles.navRow}>
        <View style={styles.navIconWrap}>
          <Icon color={colors.textSecondary} name="watch" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Connected devices</Text>
          <Text style={styles.navSubtitle}>Health apps and wearables</Text>
        </View>
        <Badge label="Coming soon" tone="neutral" />
      </Card>

      <Text style={styles.sectionLabel}>Preferences</Text>

      <ToggleRow
        description="Use kilometres instead of miles."
        icon="speed"
        label="Kilometres"
        onValueChange={(next) => setDistanceUnit(next ? 'km' : 'mi')}
        value={distanceUnit === 'km'}
      />

      <ToggleRow
        description="Workout and goal alerts."
        icon="bell"
        label="Workout alerts"
        onValueChange={setNotificationsEnabled}
        value={notificationsEnabled}
      />

      <ToggleRow
        description="Turn off background graphics."
        icon="eyeOff"
        label="Reduce motion"
        onValueChange={setReduceMotion}
        value={reduceMotion}
      />

      <View style={styles.logoutGroup}>
        <Button
          disabled={isBusy}
          label="Log out"
          leadingIcon="logout"
          onPress={() => setConfirmMode('logout')}
          testID="settings-logout-btn"
          variant="secondaryOutline"
        />
        <Button
          disabled={isBusy}
          label="Log out everywhere"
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
            ? 'Sign out of every active device on your account?'
            : 'Sign out of this device?'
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
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: 10,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 12,
  },
  navIconWrap: {
    width: componentDimensions.iconBadgeSm,
    height: componentDimensions.iconBadgeSm,
    borderRadius: radii.sm,
    backgroundColor: colors.bgCanvas,
    alignItems: 'center',
    justifyContent: 'center',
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
