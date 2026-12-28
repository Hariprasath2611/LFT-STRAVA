import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Icon,
  ScreenContainer,
} from '../../../components';
import {
  colors,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
} from '../../../theme/tokens';
import { useActivityData } from '../../activity/ActivityDataContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ChallengeSegment = 'active' | 'discover';

export interface ChallengesScreenProps {
  onOpenGoals?: () => void;
}

/**
 * Challenges screen — distinct competitive-targets composition:
 * - Condensed italic display header
 * - Compact pill-rail segment switch (Active / Discover)
 * - Honest empty state with real next action
 * - Real personal workout count card linking to Goals (zero fabricated challenges)
 */
export function ChallengesScreen({ onOpenGoals }: ChallengesScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { activities } = useActivityData();
  const [segment, setSegment] = useState<ChallengeSegment>('active');

  const completedCount = activities.filter((a) => a.status === 'completed').length;

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-challenges"
    >
      <View style={styles.header}>
        <Text style={styles.title}>CHALLENGES</Text>
        <Text style={styles.subtitle}>Weekly and monthly targets.</Text>
      </View>

      {/* Compact Segmented Rail */}
      <View style={styles.segmentRail}>
        {(['active', 'discover'] as const).map((tab) => {
          const active = segment === tab;
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              key={tab}
              onPress={() => setSegment(tab)}
              style={({ pressed }) => [
                styles.segmentItem,
                active && styles.segmentItemActive,
                pressed && styles.pressed,
              ]}
            >
              <Icon
                active={active}
                color={active ? colors.textInverse : colors.textSecondary}
                name={tab === 'active' ? 'flag' : 'challenges'}
                size={iconSizes.sm}
              />
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                {tab === 'active' ? 'Active' : 'Discover'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Focused Empty State */}
      <View style={styles.emptyCard}>
        <View style={styles.emptyIconCircle}>
          <Icon
            color={colors.brandPrimary}
            name={segment === 'active' ? 'flag' : 'challenges'}
            size={iconSizes.lg}
          />
        </View>
        <Text style={styles.emptyTitle}>
          {segment === 'active' ? 'No active challenges' : 'No challenges right now'}
        </Text>
        <Text style={styles.emptyDesc}>
          {segment === 'active'
            ? "You haven't joined any challenges yet."
            : 'Community challenges will appear here when available.'}
        </Text>
        {segment === 'active' ? (
          <Button
            compact
            label="Browse Discover"
            onPress={() => setSegment('discover')}
            style={styles.ctaBtn}
            variant="primary"
          />
        ) : onOpenGoals ? (
          <Button
            compact
            label="View goals"
            onPress={onOpenGoals}
            style={styles.ctaBtn}
            variant="secondaryOutline"
          />
        ) : null}
      </View>

      {/* Real Personal Progress Strip + Goals Destination */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your pace</Text>
        <View style={styles.progressCard}>
          <View style={styles.progressTop}>
            <View style={styles.progressIcon}>
              <Icon color={colors.brandPrimary} name="activity" size={18} />
            </View>
            <View style={styles.progressMeta}>
              <Text style={styles.progressLabel}>Completed workouts</Text>
              <Text style={styles.progressHint}>Tracked locally on this device</Text>
            </View>
            <Text style={styles.progressCount}>{completedCount}</Text>
          </View>
          {onOpenGoals ? (
            <>
              <View style={styles.divider} />
              <Pressable
                accessibilityLabel="Goals"
                accessibilityRole="button"
                onPress={onOpenGoals}
                style={({ pressed }) => [styles.goalRow, pressed && styles.goalRowPressed]}
              >
                <Icon color={colors.brandPrimary} name="target" size={18} />
                <Text style={styles.goalTitle}>Manage personal goals</Text>
                <Icon color={colors.textSecondary} name="chevronRight" size={18} />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: 12,
  },
  header: {
    gap: 2,
    paddingTop: 2,
  },
  title: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  segmentRail: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    height: 36,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentItemActive: {
    backgroundColor: colors.brandPrimary,
  },
  segmentText: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13,
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.textInverse,
  },
  pressed: {
    opacity: 0.85,
  },
  emptyCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconCircle: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ctaBtn: {
    marginTop: 6,
    minWidth: 164,
    minHeight: 42,
  },
  section: {
    gap: 8,
    marginTop: 2,
  },
  sectionTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.textPrimary,
    paddingHorizontal: 2,
  },
  progressCard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    overflow: 'hidden',
  },
  progressTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  progressIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressMeta: {
    flex: 1,
    gap: 1,
  },
  progressLabel: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  progressHint: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  progressCount: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 24,
    lineHeight: 28,
    fontVariant: ['tabular-nums'],
    color: colors.brandPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 14,
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  goalRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  goalTitle: {
    flex: 1,
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
});
