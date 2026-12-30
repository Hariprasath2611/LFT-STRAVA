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
import { buildLogoutWarningMessage } from '../../../services/auth/accountSafety';
import { colors, componentDimensions, radii, spacing, typography } from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import { countUnresolvedConflicts } from '../../activity/conflictPresentation';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface SettingsScreenProps {
  onBack: () => void;
  onOpenEditProfile: () => void;
  onOpenPrivacy: () => void;
  onOpenChangePassword: () => void;
  onOpenDeleteAccount: () => void;
  onOpenNotifications?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacyPolicy?: () => void;
}

/**
 * Settings screen aligned to the compact LFT-STRAVA design system.
 */
export function SettingsScreen({
  onBack,
  onOpenEditProfile,
  onOpenPrivacy,
  onOpenChangePassword,
  onOpenDeleteAccount,
  onOpenNotifications,
  onOpenTerms,
  onOpenPrivacyPolicy,
}: SettingsScreenProps): React.JSX.Element {
  const { logout, logoutAll, hasPasswordProvider, isBusy } = useAuth();
  const { syncSummary, openConflicts } = useActivityData();
  const {
    distanceUnit,
    gymMassUnit,
    notificationsEnabled,
    reduceMotion,
    setDistanceUnit,
    setGymMassUnit,
    setNotificationsEnabled,
    setReduceMotion,
  } = useAppPreferences();

  const [confirmMode, setConfirmMode] = useState<'none' | 'logout' | 'logoutAll'>('none');
  const unresolvedConflictCount = countUnresolvedConflicts(openConflicts);
  const ordinaryUnsyncedCount = Math.max(0, syncSummary.totalUnsynced - syncSummary.conflict);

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

      <Card onPress={onOpenChangePassword} style={styles.navRow} testID="settings-change-password-row">
        <View style={styles.navIconWrap}>
          <Icon color={colors.brandPrimary} name="lock" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Change password</Text>
          <Text style={styles.navSubtitle}>
            {hasPasswordProvider ? 'Update your email password' : 'Managed through Google'}
          </Text>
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
        description={
          gymMassUnit === 'kg'
            ? 'Display gym weights in kilograms (kg).'
            : 'Display gym weights in pounds (lb).'
        }
        icon="gym"
        label="Gym weights in kg"
        onValueChange={(next) => setGymMassUnit(next ? 'kg' : 'lb')}
        value={gymMassUnit === 'kg'}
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

      {onOpenTerms || onOpenPrivacyPolicy ? (
        <>
          <Text style={styles.sectionLabel}>Legal</Text>
          {onOpenTerms ? (
            <Card onPress={onOpenTerms} style={styles.navRow} testID="settings-terms-row">
              <View style={styles.navIconWrap}>
                <Icon color={colors.textSecondary} name="flag" size={20} />
              </View>
              <View style={styles.navText}>
                <Text style={styles.navTitle}>Terms of Service</Text>
                <Text style={styles.navSubtitle}>Pending legal review</Text>
              </View>
              <Icon color={colors.textSecondary} name="chevronRight" size={20} />
            </Card>
          ) : null}
          {onOpenPrivacyPolicy ? (
            <Card
              onPress={onOpenPrivacyPolicy}
              style={styles.navRow}
              testID="settings-privacy-policy-row"
            >
              <View style={styles.navIconWrap}>
                <Icon color={colors.textSecondary} name="shield" size={20} />
              </View>
              <View style={styles.navText}>
                <Text style={styles.navTitle}>Privacy Policy</Text>
                <Text style={styles.navSubtitle}>Pending legal review</Text>
              </View>
              <Icon color={colors.textSecondary} name="chevronRight" size={20} />
            </Card>
          ) : null}
        </>
      ) : null}

      <Card onPress={onOpenDeleteAccount} style={styles.navRow} testID="settings-delete-account-row">
        <View style={styles.navIconWrap}>
          <Icon color={colors.statusError} name="trash" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={[styles.navTitle, styles.dangerTitle]}>Delete account</Text>
          <Text style={styles.navSubtitle}>Close account and remove local data</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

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
        message={buildLogoutWarningMessage({
          mode: confirmMode === 'logoutAll' ? 'logoutAll' : 'logout',
          totalUnsynced: ordinaryUnsyncedCount,
          conflictCount: unresolvedConflictCount,
        })}
        onCancel={() => setConfirmMode('none')}
        onConfirm={() => void handleConfirmedLogout()}
        title={
          confirmMode === 'logoutAll'
            ? ordinaryUnsyncedCount > 0 || unresolvedConflictCount > 0
              ? 'Unsynced workouts — log out everywhere?'
              : 'Log out everywhere?'
            : ordinaryUnsyncedCount > 0 || unresolvedConflictCount > 0
              ? 'Unsynced workouts — log out?'
              : 'Log out?'
        }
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
  dangerTitle: {
    color: colors.statusError,
  },
});
