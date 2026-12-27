import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors, componentDimensions, iconSizes, radii, spacing, typography } from '../theme/tokens';
import { Icon, type IconName } from './Icon';

export interface ToggleRowProps {
  label: string;
  description?: string;
  icon?: IconName;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}

export function ToggleRow({
  label,
  description,
  icon,
  value,
  onValueChange,
  disabled = false,
}: ToggleRowProps): React.JSX.Element {
  return (
    <View style={styles.row}>
      {icon ? (
        <View style={styles.iconWrap}>
          <Icon
            color={value ? colors.brandPrimary : colors.textSecondary}
            name={icon}
            size={iconSizes.md}
          />
        </View>
      ) : null}
      <View style={styles.textBlock}>
        <Text style={styles.label}>{label}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        onValueChange={onValueChange}
        thumbColor={value ? colors.textInverse : colors.textPrimary}
        trackColor={{ false: colors.borderSubtle, true: colors.brandPrimary }}
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: componentDimensions.buttonHeight,
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: componentDimensions.cardBorderWidth,
    borderRadius: radii.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  iconWrap: {
    width: componentDimensions.iconBadgeSm,
    height: componentDimensions.iconBadgeSm,
    borderRadius: radii.sm,
    backgroundColor: colors.bgCanvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
  label: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  description: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
