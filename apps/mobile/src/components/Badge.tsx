import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';

export type BadgeTone = 'brand' | 'neutral' | 'warning' | 'error' | 'info';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
}

const TONE_MAP: Record<BadgeTone, { bg: string; border: string; text: string }> = {
  brand: { bg: colors.brandTint, border: colors.brandPrimary, text: colors.brandPrimary },
  neutral: { bg: colors.surfaceCard, border: colors.borderSubtle, text: colors.textSecondary },
  warning: { bg: colors.statusWarningTint, border: colors.statusWarning, text: colors.statusWarning },
  error: { bg: colors.statusErrorTint, border: colors.statusError, text: colors.statusError },
  info: { bg: colors.statusInfoTint, border: colors.statusInfo, text: colors.statusInfo },
};

export function Badge({ label, tone = 'neutral' }: BadgeProps): React.JSX.Element {
  const palette = TONE_MAP[tone];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  text: {
    ...typography.caption,
    fontFamily: 'IBMPlexSans_600SemiBold',
  },
});
