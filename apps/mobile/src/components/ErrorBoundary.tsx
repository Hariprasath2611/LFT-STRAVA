import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { logger } from '../services/logger';
import { colors, fontFamilies, radii, spacing, typography } from '../theme/tokens';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected application error.' };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    logger.error('Unhandled React render error', {
      error: error.message,
      componentStack: info.componentStack ?? undefined,
    });
  }

  private readonly handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.eyebrow}>LFT-STRAVA</Text>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>{this.state.message}</Text>
          <Pressable style={styles.button} onPress={this.handleReset} accessibilityRole="button">
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  eyebrow: {
    ...typography.eyebrow,
    color: colors.brandPrimary,
  },
  title: {
    ...typography.screenTitle,
    color: colors.textPrimary,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
  },
  button: {
    marginTop: spacing.md,
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.button,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: colors.textInverse,
    fontFamily: fontFamilies.bodyBold,
    fontSize: 15,
  },
});
