import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, componentDimensions, radii, spacing, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface ProfileScreenProps {
  onOpenSettings: () => void;
  onOpenEditProfile: () => void;
  onOpenGoals: () => void;
  onOpenActivityHistory: () => void;
}

/**
 * Approved Profile layout (UI-desing/Profile.png) — fixes missing Settings gear icon (C-01).
 * Uses real AuthContext user summary; zero fabricated activity totals or follower counts.
 */
export function ProfileScreen({
  onOpenSettings,
  onOpenEditProfile,
  onOpenGoals,
  onOpenActivityHistory,
}: ProfileScreenProps): React.JSX.Element {
  const { user, resendVerificationEmail, isBusy } = useAuth();
  const { distanceUnit, reduceMotion } = useAppPreferences();
  const [verifyNotice, setVerifyNotice] = React.useState<string | null>(null);

  const displayName = user?.displayName ?? 'Athlete';
  const username = user?.username ?? 'athlete';

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll testID="screen-profile">
      <ScreenHeader
        rightSlot={
          <Pressable
            accessibilityLabel="Open settings"
            accessibilityRole="button"
            hitSlop={6}
            onPress={onOpenSettings}
            style={styles.gearButton}
            testID="profile-settings-btn"
          >
            <Icon color={colors.textPrimary} name="settings" size={20} />
          </Pressable>
        }
        title={displayName}
      />

      <View style={styles.identityRow}>
        <Avatar name={displayName} size="lg" />
        <View style={styles.identityMeta}>
          <Text style={styles.handle}>@{username}</Text>
          <View style={styles.badgeRow}>
            <Badge label={`Level: ${user?.experienceLevel ?? 'new'}`} tone="brand" />
            <Badge
              label={user?.emailVerified ? 'Email verified' : 'Unverified email'}
              tone={user?.emailVerified ? 'brand' : 'warning'}
            />
          </View>
          {!user?.emailVerified ? (
            <View style={{ marginTop: spacing.xs }}>
              <Button
                compact
                disabled={isBusy}
                label={verifyNotice ?? 'Resend verification email'}
                onPress={() => {
                  void resendVerificationEmail()
                    .then((msg) => setVerifyNotice(msg))
                    .catch(() => setVerifyNotice('Could not send email right now.'));
                }}
                variant="ghost"
              />
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.statGrid}>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Activities</Text>
          <Text style={styles.statValue}>0</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Distance ({distanceUnit})</Text>
          <Text style={styles.statValue}>0</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Followers</Text>
          <Text style={styles.statValue}>—</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Following</Text>
          <Text style={styles.statValue}>—</Text>
        </Card>
      </View>

      <Card onPress={onOpenGoals} style={styles.navCard}>
        <View style={styles.navIconWrap}>
          <Icon color={colors.brandPrimary} name="target" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Goals</Text>
          <Text style={styles.navSubtitle}>Weekly distance and consistency</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      <Card onPress={onOpenActivityHistory} style={styles.navCard}>
        <View style={styles.navIconWrap}>
          <Icon color={colors.brandPrimary} name="history" size={20} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navTitle}>Activity history</Text>
          <Text style={styles.navSubtitle}>All recorded workouts</Text>
        </View>
        <Icon color={colors.textSecondary} name="chevronRight" size={20} />
      </Card>

      <Button
        label="Edit profile"
        leadingIcon="edit"
        onPress={onOpenEditProfile}
        variant="secondaryOutline"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  gearButton: {
    width: componentDimensions.avatarMd,
    height: componentDimensions.avatarMd,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  identityMeta: {
    flex: 1,
    gap: spacing.xs,
  },
  handle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: componentDimensions.gridGutter,
  },
  statCard: {
    width: '48.5%',
    gap: spacing.xs,
  },
  statLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  statValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  navIconWrap: {
    width: componentDimensions.iconBadgeSm,
    height: componentDimensions.iconBadgeSm,
    borderRadius: radii.sm,
    backgroundColor: colors.brandTint,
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
});
