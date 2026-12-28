import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Icon,
  ScreenContainer,
  type IconName,
} from '../../../components';
import {
  colors,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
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
        <Icon active color={colors.brandPrimary} name={icon} size={22} />
      </View>
      <View style={styles.navText}>
        <Text style={styles.navTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.navSubtitle}>
          {subtitle}
        </Text>
      </View>
      <Icon color={colors.textSecondary} name="chevronRight" size={18} />
    </Pressable>
  );
}

/**
 * Profile screen — open athlete identity composition:
 * - Compact top bar with Settings gear matching Home
 * - Open identity header (avatar, display handle, verification badges, resend link)
 * - Unified architectural 2x2 KPI hairline grid (zero vs unavailable `—` distinct)
 * - Grouped navigation card (Goals / Activity history) + outlined Edit profile CTA
 * - Zero fabricated activity totals or follower counts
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
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-profile"
    >
      {/* Compact Header matching Home */}
      <View style={styles.headerRow}>
        <Text numberOfLines={1} style={styles.eyebrow}>
          PROFILE
        </Text>
        <Pressable
          accessibilityLabel="Open settings"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onOpenSettings}
          style={({ pressed }) => [styles.gearButton, pressed && styles.pressed]}
          testID="profile-settings-btn"
        >
          <Icon color={colors.textPrimary} name="settings" size={18} />
        </Pressable>
      </View>

      {/* Open Athlete Identity Header (avoids heavy stacked boxes) */}
      <View style={styles.identitySection}>
        <View style={styles.identityRow}>
          <Avatar name={displayName} size="lg" />
          <View style={styles.identityMeta}>
            <Text numberOfLines={1} style={styles.displayName}>
              {displayName}
            </Text>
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
        ) : null}
      </View>

      {/* Unified Architectural 2x2 KPI Grid */}
      <View style={styles.kpiCard}>
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>Activities</Text>
            <Text style={styles.kpiValue}>0</Text>
          </View>
          <View style={styles.kpiVDivider} />
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>Distance ({distanceUnit})</Text>
            <Text style={styles.kpiValue}>0</Text>
          </View>
        </View>
        <View style={styles.kpiHDivider} />
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>Followers</Text>
            <Text style={styles.kpiValue}>—</Text>
          </View>
          <View style={styles.kpiVDivider} />
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>Following</Text>
            <Text style={styles.kpiValue}>—</Text>
          </View>
        </View>
      </View>

      {/* Compact Navigation List */}
      <View style={styles.listCard}>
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
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 36,
    paddingTop: 2,
  },
  eyebrow: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 0.4,
    color: colors.textPrimary,
  },
  gearButton: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  identitySection: {
    gap: 10,
    paddingVertical: 4,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  identityMeta: {
    flex: 1,
    gap: 3,
  },
  displayName: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 25,
    lineHeight: 29,
    color: colors.textPrimary,
  },
  handle: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  verifyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    borderWidth: 1,
    borderColor: colors.brandBorder,
  },
  verifyText: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  kpiCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 16,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  kpiVDivider: {
    width: 1,
    backgroundColor: colors.borderSubtle,
  },
  kpiHDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
  kpiLabel: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  kpiValue: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 21,
    lineHeight: 25,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  listCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  navRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  navIconWrap: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    flex: 1,
    gap: 1,
  },
  navTitle: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  navSubtitle: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 14,
  },
  editBtn: {
    minHeight: 46,
    borderRadius: 13,
  },
});
