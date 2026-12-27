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
  type IconName,
} from '../../../components';
import {
  colors,
  componentDimensions,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
  typography,
} from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface ProfileScreenProps {
  onOpenSettings: () => void;
  onOpenEditProfile: () => void;
  onOpenGoals: () => void;
  onOpenActivityHistory: () => void;
}

function ProfileNavRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.navRow, pressed && styles.navRowPressed]}
    >
      <View style={styles.navIconWrap}>
        <Icon color={colors.brandPrimary} name={icon} size={iconSizes.md} />
      </View>
      <View style={styles.navText}>
        <Text style={styles.navTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.navSubtitle}>
          {subtitle}
        </Text>
      </View>
      <Icon color={colors.textSecondary} name="chevronRight" size={iconSizes.md} />
    </Pressable>
  );
}

/**
 * Profile screen using real AuthContext user summary.
 * Zero fabricated activity totals or follower counts.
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
    <ScreenContainer motif="none" reduceMotion={reduceMotion} scroll testID="screen-profile">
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
            <Icon color={colors.textPrimary} name="settings" size={iconSizes.md} />
          </Pressable>
        }
        title={displayName}
      />

      <Card style={styles.identityCard}>
        <View style={styles.identityRow}>
          <Avatar name={displayName} size="lg" />
          <View style={styles.identityMeta}>
            <Text style={styles.handle}>@{username}</Text>
            <View style={styles.badgeRow}>
              <Badge label={`Level: ${user?.experienceLevel ?? 'new'}`} tone="brand" />
              <Badge
                label={user?.emailVerified ? 'Verified' : 'Unverified email'}
                tone={user?.emailVerified ? 'brand' : 'warning'}
              />
            </View>
          </View>
        </View>

        {!user?.emailVerified ? (
          <View style={styles.verifyRow}>
            <Pressable
              accessibilityLabel="Resend verification email"
              accessibilityRole="button"
              disabled={isBusy}
              onPress={() => {
                void resendVerificationEmail()
                  .then((msg) => setVerifyNotice(msg))
                  .catch(() => setVerifyNotice('Could not send email right now.'));
              }}
              style={({ pressed }) => [styles.verifyAction, pressed && styles.pressed]}
            >
              <Icon color={colors.brandPrimary} name="sync" size={iconSizes.sm} />
              <Text style={styles.verifyText}>
                {verifyNotice ?? 'Resend verification email'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </Card>

      {/* Symmetrical 2x2 statistics grid */}
      <View style={styles.statGrid}>
        <View style={styles.statRow}>
          <Card style={styles.statCard}>
            <Text style={styles.statLabel}>Activities</Text>
            <Text style={styles.statValue}>0</Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={styles.statLabel}>Distance ({distanceUnit})</Text>
            <Text style={styles.statValue}>0</Text>
          </Card>
        </View>
        <View style={styles.statRow}>
          <Card style={styles.statCard}>
            <Text style={styles.statLabel}>Followers</Text>
            <Text style={styles.statValue}>—</Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={styles.statLabel}>Following</Text>
            <Text style={styles.statValue}>—</Text>
          </Card>
        </View>
      </View>

      {/* Grouped navigation rows matching Home Overview */}
      <View style={styles.listGroup}>
        <ProfileNavRow
          icon="target"
          onPress={onOpenGoals}
          subtitle="Weekly distance and consistency"
          title="Goals"
        />
        <View style={styles.rowDivider} />
        <ProfileNavRow
          icon="history"
          onPress={onOpenActivityHistory}
          subtitle="All recorded workouts"
          title="Activity history"
        />
      </View>

      <Button
        label="Edit profile"
        leadingIcon="edit"
        onPress={onOpenEditProfile}
        style={styles.editBtn}
        variant="secondaryOutline"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  gearButton: {
    width: componentDimensions.avatarSm + 4,
    height: componentDimensions.avatarSm + 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCard: {
    gap: spacing.md,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  identityMeta: {
    flex: 1,
    gap: spacing.xs + 2,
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
  verifyRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm + 2,
  },
  verifyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs + 2,
    paddingVertical: 2,
  },
  verifyText: {
    ...typography.label,
    fontFamily: fontFamilies.bodySemiBold,
    color: colors.brandPrimary,
  },
  pressed: {
    opacity: 0.78,
  },
  statGrid: {
    gap: componentDimensions.gridGutter,
  },
  statRow: {
    flexDirection: 'row',
    gap: componentDimensions.gridGutter,
  },
  statCard: {
    flex: 1,
    paddingVertical: spacing.md + 2,
    gap: spacing.xs,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  statValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  listGroup: {
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: spacing.md,
  },
  navRowPressed: {
    backgroundColor: colors.surfaceElevated,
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
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginLeft: spacing.lg + componentDimensions.iconBadgeSm + spacing.md,
  },
  editBtn: {
    marginTop: spacing.xs,
  },
});
