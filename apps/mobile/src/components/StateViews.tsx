import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';
import { Button } from './Button';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';

export function LoadingState({ message = 'Loading...' }: { message?: string }): React.JSX.Element {
  return (
    <View accessibilityLabel={message} style={styles.center}>
      <ActivityIndicator color={colors.brandPrimary} size="large" />
      <Text style={styles.muted}>{message}</Text>
    </View>
  );
}

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon = 'target',
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps): React.JSX.Element {
  return (
    <Card style={styles.stateCard}>
      <View style={styles.iconCircle}>
        <Icon color={colors.brandPrimary} name={icon} size={24} />
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateDescription}>{description}</Text>
      {actionLabel && onAction ? (
        <Button compact label={actionLabel} onPress={onAction} style={styles.cta} />
      ) : null}
    </Card>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  retryLabel = 'Try again',
  onRetry,
}: ErrorStateProps): React.JSX.Element {
  return (
    <Card style={[styles.stateCard, styles.errorCard]}>
      <View style={[styles.iconCircle, styles.errorCircle]}>
        <Icon color={colors.statusError} name="alert" size={24} />
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateDescription}>{message}</Text>
      {onRetry ? (
        <Button
          compact
          label={retryLabel}
          onPress={onRetry}
          style={styles.cta}
          variant="secondaryOutline"
        />
      ) : null}
    </Card>
  );
}

export interface OfflineBannerProps {
  message?: string;
}

/**
 * Explicitly warns that offline state has NOT synchronized data with the backend.
 */
export const DEFAULT_OFFLINE_MESSAGE =
  'Offline — not synced yet. Changes save locally and sync when connected.';

export function OfflineBanner({
  message = DEFAULT_OFFLINE_MESSAGE,
}: OfflineBannerProps): React.JSX.Element {
  return (
    <View accessibilityRole="alert" style={styles.offlineBanner}>
      <Icon color={colors.statusWarning} name="wifiOff" size={18} />
      <Text style={styles.offlineText}>{message}</Text>
    </View>
  );
}

export function SessionExpiredBanner({
  message = 'Session expired. Sign in again to continue.',
  onSignIn,
}: {
  message?: string;
  onSignIn?: () => void;
}): React.JSX.Element {
  return (
    <View accessibilityRole="alert" style={styles.sessionBanner}>
      <Text style={styles.sessionText}>{message}</Text>
      {onSignIn ? (
        <Button compact label="Sign in" onPress={onSignIn} variant="secondaryOutline" />
      ) : null}
    </View>
  );
}

export function PermissionRequiredCard({
  icon = 'lock',
  title,
  description,
  actionLabel = 'Check permissions',
  onAction,
}: {
  icon?: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}): React.JSX.Element {
  return (
    <Card style={styles.permissionCard}>
      <View style={styles.rowHeader}>
        <Icon color={colors.statusWarning} name={icon} size={20} />
        <Text style={styles.permissionTitle}>{title}</Text>
      </View>
      <Text style={styles.stateDescription}>{description}</Text>
      {onAction ? (
        <Button compact label={actionLabel} onPress={onAction} variant="secondaryDark" />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    gap: spacing.md,
  },
  muted: {
    ...typography.body,
    color: colors.textSecondary,
  },
  stateCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  errorCard: {
    borderColor: colors.statusError,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  errorCircle: {
    backgroundColor: colors.statusErrorTint,
  },
  stateTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  stateDescription: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  cta: {
    marginTop: spacing.xs,
    alignSelf: 'stretch',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.statusWarningTint,
    borderColor: colors.statusWarning,
    borderWidth: 1,
    borderRadius: radii.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  offlineText: {
    ...typography.label,
    color: colors.statusWarning,
    flex: 1,
  },
  sessionBanner: {
    backgroundColor: colors.statusErrorTint,
    borderColor: colors.statusError,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sessionText: {
    ...typography.body,
    color: colors.statusError,
  },
  permissionCard: {
    gap: spacing.sm,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  permissionTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
  },
});
