import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, componentDimensions, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

export interface ScreenHeaderProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export function ScreenHeader({
  title,
  eyebrow,
  subtitle,
  onBack,
  rightSlot,
}: ScreenHeaderProps): React.JSX.Element {
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <View style={styles.left}>
          {onBack ? (
            <Pressable
              accessibilityLabel="Go back"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onBack}
              style={styles.backButton}
            >
              <Icon color={colors.textPrimary} name="chevronLeft" size={22} />
            </Pressable>
          ) : null}
          <View style={styles.titleBlock}>
            {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>
          </View>
        </View>
        {rightSlot ? <View style={styles.right}>{rightSlot}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: componentDimensions.headerHeight,
    gap: spacing.sm,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  backButton: {
    width: componentDimensions.minTouchTarget,
    height: componentDimensions.minTouchTarget,
    marginLeft: -spacing.sm,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...typography.eyebrow,
    color: colors.brandPrimary,
  },
  title: {
    ...typography.screenTitle,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
