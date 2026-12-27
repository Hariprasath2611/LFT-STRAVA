import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, componentDimensions, iconSizes, radii, spacing, typography } from '../theme/tokens';
import { Icon, type IconName } from './Icon';

export type ButtonVariant =
  | 'primary'
  | 'secondaryDark'
  | 'secondaryOutline'
  | 'destructive'
  | 'ghost';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  leadingIcon?: IconName;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  compact = false,
  leadingIcon,
  style,
  accessibilityLabel,
  testID,
}: ButtonProps): React.JSX.Element {
  const isDisabled = disabled || loading;

  const textColor =
    variant === 'primary'
      ? colors.textInverse
      : variant === 'destructive'
        ? colors.statusError
        : variant === 'ghost' || variant === 'secondaryOutline'
          ? colors.brandPrimary
          : colors.textPrimary;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.regular,
        variantStyles[variant],
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <View style={styles.content}>
          {leadingIcon ? (
            <Icon
              color={textColor}
              name={leadingIcon}
              size={compact ? iconSizes.sm : iconSizes.md}
            />
          ) : null}
          <Text style={[styles.label, { color: textColor }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const variantStyles: Record<ButtonVariant, ViewStyle> = {
  primary: {
    backgroundColor: colors.brandPrimary,
    borderWidth: 0,
  },
  secondaryDark: {
    backgroundColor: colors.surfaceButtonSecondary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  secondaryOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
  },
  destructive: {
    backgroundColor: colors.statusErrorTint,
    borderWidth: 1,
    borderColor: colors.statusError,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: componentDimensions.minTouchTarget,
  },
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  regular: {
    minHeight: componentDimensions.buttonHeight,
  },
  compact: {
    minHeight: componentDimensions.buttonCompactHeight,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  label: {
    ...typography.buttonLabel,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.55,
  },
});
