import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Icon, type BadgeTone } from '../../../components';
import { colors, fontFamilies, radii, spacing, typography } from '../../../theme/tokens';
import { HOLD_TO_UNLOCK_DURATION_MS } from '../screenLock';

export interface ScreenLockOverlayProps {
  visible: boolean;
  sportLabel: string;
  isPaused: boolean;
  elapsedLabel: string;
  distanceLabel: string;
  distanceUnit: string;
  paceLabel: string;
  signalLabel: string;
  signalTone: BadgeTone;
  isHoldingUnlock: boolean;
  /** Progress in [0, 1]. */
  unlockProgress: number;
  hintMessage: string | null;
  onHoldStart: () => void;
  onHoldEnd: () => void;
}

/**
 * Full-screen in-app touch-lock overlay for active outdoor GPS sessions.
 * Blocks all accidental interactions with Pause / Resume / Finish / Discard controls
 * while keeping key workout metrics readable outdoors and requiring a deliberate
 * continuous hold to unlock. Does not alter GPS recording or permissions.
 */
export function ScreenLockOverlay({
  visible,
  sportLabel,
  isPaused,
  elapsedLabel,
  distanceLabel,
  distanceUnit,
  paceLabel,
  signalLabel,
  signalTone,
  isHoldingUnlock,
  unlockProgress,
  hintMessage,
  onHoldStart,
  onHoldEnd,
}: ScreenLockOverlayProps): React.JSX.Element | null {
  const insets = useSafeAreaInsets();

  if (!visible) {
    return null;
  }

  const clampedProgress = Math.max(0, Math.min(1, unlockProgress));
  const progressPercent = Math.round(clampedProgress * 100);
  const holdSecondsLabel = (HOLD_TO_UNLOCK_DURATION_MS / 1000).toFixed(1);

  return (
    <View
      accessibilityViewIsModal
      pointerEvents="auto"
      style={[
        styles.overlay,
        {
          paddingTop: Math.max(spacing.xl, insets.top + spacing.lg),
          paddingBottom: Math.max(spacing.xxl, insets.bottom + spacing.xl),
        },
      ]}
      testID="screen-lock-overlay"
    >
      {/* Sibling touch-blocking backdrop swallows all accidental taps/swipes without stealing the unlock hold */}
      <View
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={styles.backdropBlocker}
        testID="screen-lock-backdrop"
      />

      {/* Top status bar: sport + lock state + GPS badge */}
      <View pointerEvents="none" style={styles.topRow}>
        <View style={styles.lockPill} testID="screen-lock-indicator">
          <Icon active color={colors.textInverse} name="lock" size={16} />
          <Text style={styles.lockPillText}>Screen locked</Text>
        </View>
        <Badge label={signalLabel} tone={signalTone} />
      </View>

      {/* Center: high-contrast glanceable workout telemetry */}
      <View pointerEvents="none" style={styles.telemetry}>
        <Text style={styles.sportSubtitle}>
          {isPaused ? `${sportLabel} · Paused` : `${sportLabel} · Recording`}
        </Text>
        <Text style={styles.heroTimer} testID="screen-lock-timer">
          {elapsedLabel}
        </Text>
        <View style={styles.secondaryMetrics}>
          <View style={styles.secondaryItem}>
            <Text style={styles.secondaryValue}>{distanceLabel}</Text>
            <Text style={styles.secondaryLabel}>Distance ({distanceUnit})</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.secondaryItem}>
            <Text style={styles.secondaryValue}>{paceLabel}</Text>
            <Text style={styles.secondaryLabel}>Avg pace</Text>
          </View>
        </View>
      </View>

      {/* Bottom: deliberate hold-to-unlock control (above sibling backdrop) */}
      <View style={styles.unlockArea}>
        <Text
          accessibilityLiveRegion="polite"
          style={styles.hintText}
          testID="screen-lock-hint"
        >
          {hintMessage ??
            (isHoldingUnlock
              ? `Keep holding... ${progressPercent}%`
              : `Touches blocked · Hold ${holdSecondsLabel}s to unlock`)}
        </Text>

        <Pressable
          accessibilityHint={`Press and hold continuously for ${holdSecondsLabel} seconds to unlock workout controls.`}
          accessibilityLabel="Hold to unlock tracking screen"
          accessibilityRole="button"
          accessibilityState={{ busy: isHoldingUnlock }}
          onPressIn={onHoldStart}
          onPressOut={onHoldEnd}
          onTouchCancel={onHoldEnd}
          pressRetentionOffset={{ top: 40, bottom: 40, left: 40, right: 40 }}
          style={[
            styles.unlockButton,
            isHoldingUnlock ? styles.unlockButtonActive : null,
          ]}
          testID="screen-lock-unlock-btn"
        >
          <View
            pointerEvents="none"
            style={[
              styles.unlockProgressFill,
              { width: `${progressPercent}%` },
            ]}
            testID="screen-lock-unlock-progress"
          />
          <View pointerEvents="none" style={styles.unlockContent}>
            <Icon
              color={clampedProgress > 0.5 ? colors.textInverse : colors.brandPrimary}
              name={isHoldingUnlock ? 'lockOpen' : 'lock'}
              size={22}
            />
            <Text
              style={[
                styles.unlockLabel,
                clampedProgress > 0.5 ? styles.unlockLabelInverted : null,
              ]}
            >
              {isHoldingUnlock ? `Unlocking ${progressPercent}%` : 'Hold to unlock'}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 20,
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: spacing.lg,
    justifyContent: 'space-between',
  },
  backdropBlocker: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  lockPillText: {
    ...typography.label,
    color: colors.textInverse,
    fontFamily: fontFamilies.bodySemiBold,
  },
  telemetry: {
    alignItems: 'center',
    gap: spacing.md,
  },
  sportSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  heroTimer: {
    ...typography.heroMetric,
    fontSize: 64,
    lineHeight: 68,
    color: colors.textPrimary,
  },
  secondaryMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    paddingTop: spacing.sm,
  },
  secondaryItem: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  secondaryValue: {
    ...typography.statValue,
    fontSize: 28,
    lineHeight: 32,
    color: colors.textPrimary,
  },
  secondaryLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: colors.borderSubtle,
  },
  unlockArea: {
    gap: spacing.md,
    alignItems: 'stretch',
  },
  hintText: {
    ...typography.label,
    color: colors.textSecondary,
    textAlign: 'center',
    minHeight: 20,
  },
  unlockButton: {
    height: 72,
    borderRadius: radii.button,
    borderWidth: 2,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surfaceCard,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  unlockButtonActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surfaceElevated,
  },
  unlockProgressFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.brandPrimary,
  },
  unlockContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  unlockLabel: {
    ...typography.buttonLabel,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  unlockLabelInverted: {
    color: colors.textInverse,
  },
});
