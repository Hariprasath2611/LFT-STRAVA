import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  colors,
  componentDimensions,
  navigationStates,
  radii,
  spacing,
  typography,
} from '../theme/tokens';
import { Icon, type IconName } from './Icon';

export type MainTabKey = 'Home' | 'Explore' | 'Activity' | 'Challenges' | 'Profile';

export interface MainTabItem {
  key: MainTabKey;
  label: string;
  icon: IconName;
  isPrimaryPill?: boolean;
}

/**
 * Exact 5 authenticated tabs mandated by Milestone 04:
 * Home, Activity, Explore, Challenges, Profile.
 * Activity sits centered in the signature athletic green pill matching UI-desing/.
 */
export const MAIN_TAB_ITEMS: readonly MainTabItem[] = [
  { key: 'Home', label: 'Home', icon: 'home' },
  { key: 'Explore', label: 'Explore', icon: 'explore' },
  { key: 'Activity', label: 'Activity', icon: 'activity', isPrimaryPill: true },
  { key: 'Challenges', label: 'Challenges', icon: 'challenges' },
  { key: 'Profile', label: 'Profile', icon: 'profile' },
] as const;

export interface BottomTabBarProps {
  activeTab: MainTabKey;
  onSelectTab: (tab: MainTabKey) => void;
}

export function BottomTabBar({ activeTab, onSelectTab }: BottomTabBarProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, spacing.sm);

  return (
    <View style={[styles.container, { paddingBottom: bottomPad }]}>
      <View style={styles.row}>
        {MAIN_TAB_ITEMS.map((item) => {
          const isActive = item.key === activeTab;
          if (item.isPrimaryPill) {
            return (
              <Pressable
                accessibilityLabel={item.label}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                key={item.key}
                onPress={() => onSelectTab(item.key)}
                style={({ pressed }) => [
                  styles.pillTab,
                  isActive && styles.pillTabActive,
                  pressed && styles.pressed,
                ]}
                testID={`tab-${item.key}`}
              >
                <Icon color={navigationStates.pillTint} name={item.icon} size={18} />
                <Text style={styles.pillLabel}>{item.label}</Text>
              </Pressable>
            );
          }

          const tint = isActive ? navigationStates.activeTint : navigationStates.inactiveTint;
          return (
            <Pressable
              accessibilityLabel={item.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              key={item.key}
              onPress={() => onSelectTab(item.key)}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
              testID={`tab-${item.key}`}
            >
              <Icon active={isActive} color={tint} name={item.icon} size={22} />
              <Text
                numberOfLines={1}
                style={[styles.label, { color: tint }, isActive && styles.labelActive]}
              >
                {item.label}
              </Text>
              {isActive ? <View style={styles.activeDot} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bgCanvas,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: componentDimensions.minTouchTarget,
    gap: 2,
  },
  tab: {
    flex: 1,
    minHeight: componentDimensions.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  pillTab: {
    flex: 1.1,
    height: componentDimensions.recordPillHeight,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
  },
  pillTabActive: {
    borderWidth: 1.5,
    borderColor: colors.textPrimary,
  },
  pillLabel: {
    ...typography.navLabel,
    fontFamily: 'IBMPlexSans_700Bold',
    color: colors.textInverse,
  },
  label: {
    ...typography.navLabel,
  },
  labelActive: {
    fontFamily: 'IBMPlexSans_600SemiBold',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  pressed: {
    opacity: 0.8,
  },
});
