import React from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} 
from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, componentDimensions, spacing } from '../theme/tokens';

export type BackgroundMotif = 'none' | 'topo' | 'stripes' | 'radar';

export interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  motif?: BackgroundMotif;
  reduceMotion?: boolean;
  edges?: readonly Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  testID?: string;
}

function AmbientMotif({ motif }: { motif: BackgroundMotif }): React.JSX.Element | null {
  if (motif === 'none') return null;

  if (motif === 'stripes') {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.stripe, { left: '56%', width: 32, opacity: 0.28 }]} />
        <View style={[styles.stripe, { left: '72%', width: 8, opacity: 0.22 }]} />
      </View>
    );
  }

  if (motif === 'radar') {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.arc, { width: 240, height: 240, top: -110, right: -110 }]} />
        <View style={[styles.arc, { width: 360, height: 360, top: -170, right: -170 }]} />
      </View>
    );
  }

  // Minimal clean dark canvas — reference avoids distracting decorative shapes.
  return null;
}

export function ScreenContainer({
  children,
  scroll = false,
  motif = 'none',
  reduceMotion = false,
  edges = ['top', 'left', 'right'],
  contentStyle,
  refreshControl,
  testID,
}: ScreenContainerProps): React.JSX.Element {
  const showMotif = !reduceMotion && motif !== 'none';

  return (
    <SafeAreaView edges={edges} style={styles.safeArea} testID={testID}>
      {showMotif ? <AmbientMotif motif={motif} /> : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.staticContent, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  staticContent: {
    flex: 1,
    paddingHorizontal: componentDimensions.screenPaddingX,
    gap: componentDimensions.cardStackGap,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: componentDimensions.screenPaddingX,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
    gap: componentDimensions.cardStackGap,
  },
  stripe: {
    position: 'absolute',
    top: -120,
    bottom: -120,
    backgroundColor: colors.bgMotifStripe,
    transform: [{ rotate: '18deg' }],
  },
  arc: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(57, 230, 107, 0.1)',
  },
});
