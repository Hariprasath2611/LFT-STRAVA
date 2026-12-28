import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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

type ExploreSegment = 'routes' | 'people';

export interface ExploreScreenProps {
  onOpenActivity?: () => void;
}

/**
 * Explore screen — distinct discovery composition:
 * - Condensed italic display header
 * - Compact search bar with inline clear control
 * - Minimal underline tabs (distinct from Challenges' pill rail)
 * - Open, calm empty state (no heavy nested cards, no fabricated routes or athletes)
 */
export function ExploreScreen({ onOpenActivity }: ExploreScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<ExploreSegment>('routes');
  const [focused, setFocused] = useState(false);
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
        <Text style={styles.subtitle}>Curated routes and athletes.</Text>
      </View>

      {/* Compact Search Bar with Inline Clear */}
      <View style={[styles.searchBar, focused && styles.searchBarFocused]}>
        <Icon color={focused ? colors.brandPrimary : colors.textSecondary} name="search" size={18} />
        <TextInput
          accessibilityLabel={segment === 'routes' ? 'Search routes' : 'Search athletes'}
          autoCapitalize="none"
          autoCorrect={false}
          onBlur={() => setFocused(false)}
          onChangeText={setQuery}
          onFocus={() => setFocused(true)}
          placeholder={segment === 'routes' ? 'Search routes' : 'Search athletes'}
          placeholderTextColor={colors.textSecondary}
          returnKeyType="search"
          style={styles.searchInput}
          value={query}
        />
        {trimmedQuery ? (
          <Pressable
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setQuery('')}
            style={styles.clearIconBtn}
          >
            <Icon color={colors.textSecondary} name="close" size={16} />
          </Pressable>
        ) : null}
      </View>

      {/* Minimal Underline Tabs */}
      <View style={styles.tabBar}>
        {(['routes', 'people'] as const).map((tab) => {
          const active = segment === tab;
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              key={tab}
              onPress={() => setSegment(tab)}
              style={styles.tabItem}
            >
              <View style={styles.tabLabelRow}>
                <Icon
                  active={active}
                  color={active ? colors.brandPrimary : colors.textSecondary}
                  name={tab === 'routes' ? 'routes' : 'profile'}
                  size={iconSizes.sm}
                />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tab === 'routes' ? 'Routes' : 'People'}
                </Text>
              </View>
              <View style={[styles.tabIndicator, active && styles.tabIndicatorActive]} />
            </Pressable>
          );
        })}
      </View>

      {/* Open Empty State (no heavy redundant boxes) */}
      <View style={styles.emptyWrap}>
        <View style={styles.emptyIconRing}>
          <Icon
            color={colors.brandPrimary}
            name={segment === 'routes' ? 'route' : 'profile'}
            size={iconSizes.xl}
          />
        </View>
        <Text style={styles.emptyTitle}>
          {trimmedQuery
            ? segment === 'routes'
              ? 'No matching routes'
              : 'No matching athletes'
            : segment === 'routes'
              ? 'No curated routes yet'
              : 'No athletes to show yet'}
        </Text>
        <Text style={styles.emptyDesc}>
          {trimmedQuery
            ? `Nothing matched "${trimmedQuery}".`
            : segment === 'routes'
              ? 'Route discovery and maps are not available yet. You can still record outdoor GPS workouts offline.'
              : 'Athlete search and following are not available yet.'}
        </Text>
        {trimmedQuery ? (
          <Button
            compact
            label="Clear search"
            onPress={() => setQuery('')}
            style={styles.actionBtn}
            variant="secondaryOutline"
          />
        ) : segment === 'routes' && onOpenActivity ? (
          <Button
            compact
            label="Open Activity"
            leadingIcon="play"
            onPress={onOpenActivity}
            style={styles.actionBtn}
            variant="primary"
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 12,
    gap: 8,
    borderRadius: 12,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  searchBarFocused: {
    borderColor: colors.brandPrimary,
  },
  searchInput: {
    flex: 1,
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 14,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  clearIconBtn: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    marginTop: 2,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tabText: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13.5,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.textPrimary,
  },
  tabIndicator: {
    height: 2.5,
    width: '100%',
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    backgroundColor: 'transparent',
  },
  tabIndicatorActive: {
    backgroundColor: colors.brandPrimary,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  emptyIconRing: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 19,
    lineHeight: 23,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 290,
  },
  actionBtn: {
    marginTop: 6,
    minWidth: 156,
    minHeight: 42,
  },
});
