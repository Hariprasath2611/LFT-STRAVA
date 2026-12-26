import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, componentDimensions, radii } from '../theme/tokens';

export interface ProgressBarProps {
  progress: number;
  tone?: 'onDark' | 'onPrimary';
  accessibilityLabel?: string;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function ProgressBar({
  progress,
  tone = 'onDark',
  accessibilityLabel = 'Progress',
}: ProgressBarProps): React.JSX.Element {
  const clamped = clampProgress(progress);
  const trackColor = tone === 'onPrimary' ? colors.trackOnPrimary : colors.borderSubtle;
  const fillColor = tone === 'onPrimary' ? colors.textInverse : colors.brandPrimary;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.track, { backgroundColor: trackColor }]}
    >
      <View
        style={[
          styles.fill,
          {
            width: `${Math.round(clamped * 100)}%`,
            backgroundColor: fillColor,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: componentDimensions.progressBarHeight,
    borderRadius: radii.pill,
    overflow: 'hidden',
    width: '100%',
  },
  fill: {
    height: '100%',
    borderRadius: radii.pill,
  },
});
