import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, componentDimensions, elevation, radii, spacing } from '../theme/tokens';

export type CardVariant = 'standard' | 'hero' | 'selected';

export interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function Card({
  children,
  variant = 'standard',
  onPress,
  style,
  accessibilityLabel,
  testID,
}: CardProps): React.JSX.Element {
  const variantStyle =
    variant === 'hero' || variant === 'selected' ? styles.hero : styles.standard;

  if (onPress) {
    return (
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.base,
          variantStyle,
          pressed && styles.pressed,
          style,
        ]}
        testID={testID}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View style={[styles.base, variantStyle, style]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
    ...elevation.card,
  },
  standard: {
    backgroundColor: colors.surfaceCard,
    borderWidth: componentDimensions.cardBorderWidth,
    borderColor: colors.borderSubtle,
  },
  hero: {
    backgroundColor: colors.brandPrimary,
    borderWidth: 0,
  },
  pressed: {
    opacity: 0.88,
  },
});
