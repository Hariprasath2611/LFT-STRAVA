import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Icon,
  ScreenContainer,
  TextField,
} from '../../../components';
import {
  colors,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
} from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ExploreSegment = 'routes' | 'people';

/**
 * Explore screen aligned to the compact Home visual system:
 * - Condensed italic display header, compact search input, pill-rail segment switch,
 *   and one focused empty state (no redundant placeholders, no fake routes or athletes).
 */
export function ExploreScreen(): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<ExploreSegment>('routes');
  const trimmedQuery = query.trim();

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-explore"
    >
      <View style={styles.header}>
        <Text style={styles.title}>EXPLORE</Text>
        <Text style={styles.subtitle}>Find routes and athletes.</Text>
      </View>

      <TextField
        leading={<Icon color={colors.textSecondary} name="search" size={18} />}
        onChangeText={setQuery}
        placeholder={segment === 'routes' ? 'Search routes' : 'Search athletes'}
        value={query}
      />

      {/* Compact Segmented Rail */}
      <View style={styles.segmentRail}>
        {(['routes', 'people'] as const).map((tab) => {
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
                name={tab === 'routes' ? 'routes' : 'profile'}
                size={iconSizes.sm}
              />
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                {tab === 'routes' ? 'Routes' : 'People'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Single Focused Empty State */}
      <View style={styles.emptyCard}>
        <View style={styles.emptyIconCircle}>
          <Icon
            color={colors.brandPrimary}
            name={segment === 'routes' ? 'routes' : 'profile'}
            size={iconSizes.lg}
          />
        </View>
        <Text style={styles.emptyTitle}>
          {trimmedQuery
            ? segment === 'routes'
              ? 'No matching routes'
              : 'No matching athletes'
            : segment === 'routes'
              ? 'No routes yet'
              : 'No athletes yet'}
        </Text>
        <Text style={styles.emptyDesc}>
          {trimmedQuery
            ? `Nothing matched "${trimmedQuery}".`
            : segment === 'routes'
              ? "Curated routes and maps aren't live yet."
              : "Athlete discovery isn't live yet."}
        </Text>
        {trimmedQuery ? (
          <Button
            compact
            label="Clear search"
            onPress={() => setQuery('')}
            style={styles.clearBtn}
            variant="secondaryOutline"
          />
        ) : null}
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
  clearBtn: {
    marginTop: 6,
    minWidth: 140,
  },
});
