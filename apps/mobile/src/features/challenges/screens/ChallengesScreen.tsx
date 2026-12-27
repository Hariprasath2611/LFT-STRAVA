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
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ChallengeSegment = 'active' | 'discover';

export interface ChallengesScreenProps {
  onOpenGoals?: () => void;
}

/**
 * Challenges screen aligned to the compact Home visual system.
 * Honest empty states with real navigation to Personal goals (zero fabricated challenges).
 */
export function ChallengesScreen({ onOpenGoals }: ChallengesScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [segment, setSegment] = useState<ChallengeSegment>('active');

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

      {/* Compact Segmented Rail matching Explore */}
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
            : 'Community challenges will appear here once live.'}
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

      {/* Useful Real Destination */}
      {onOpenGoals ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Personal targets</Text>
          <Pressable
            accessibilityLabel="Goals"
            accessibilityRole="button"
            onPress={onOpenGoals}
            style={({ pressed }) => [styles.goalCard, pressed && styles.goalCardPressed]}
          >
            <Icon color={colors.brandPrimary} name="target" size={22} />
            <View style={styles.goalText}>
              <Text style={styles.goalTitle}>Goals</Text>
              <Text style={styles.goalSubtitle}>Set your own distance or time target</Text>
            </View>
            <Icon color={colors.textSecondary} name="chevronRight" size={18} />
          </Pressable>
        </View>
      ) : null}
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
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  goalCardPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  goalText: {
    flex: 1,
    gap: 1,
  },
  goalTitle: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 14.5,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  goalSubtitle: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
});
