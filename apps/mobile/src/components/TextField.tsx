import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { colors, componentDimensions, iconSizes, radii, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string | null;
  helperText?: string;
  isPassword?: boolean;
  leading?: React.ReactNode;
}

export function TextField({
  label,
  error,
  helperText,
  isPassword = false,
  leading,
  multiline,
  ...rest
}: TextFieldProps): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(isPassword);

  const borderColor = error
    ? colors.statusError
    : focused
      ? colors.brandPrimary
      : colors.borderSubtle;

  return (
    <View style={styles.group}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputRow,
          multiline && styles.multilineRow,
          { borderColor },
        ]}
      >
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <TextInput
          accessibilityLabel={label ?? rest.placeholder}
          multiline={multiline}
          onBlur={(event) => {
            setFocused(false);
            rest.onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            rest.onFocus?.(event);
          }}
          placeholderTextColor={colors.textSecondary}
          secureTextEntry={isPassword ? hidden : rest.secureTextEntry}
          style={[styles.input, multiline && styles.multilineInput]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setHidden((prev) => !prev)}
            style={styles.toggle}
          >
            <Icon
              color={colors.textSecondary}
              name={hidden ? 'eye' : 'eyeOff'}
              size={iconSizes.md}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
  },
  inputRow: {
    minHeight: componentDimensions.inputHeight,
    backgroundColor: colors.surfaceInput,
    borderWidth: 1,
    borderRadius: radii.input,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  multilineRow: {
    minHeight: 96,
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
  },
  leading: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    paddingVertical: spacing.sm,
  },
  multilineInput: {
    textAlignVertical: 'top',
    minHeight: 72,
  },
  toggle: {
    minHeight: componentDimensions.minTouchTarget,
    width: componentDimensions.iconBadgeSm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    ...typography.label,
    color: colors.statusError,
  },
  helperText: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
