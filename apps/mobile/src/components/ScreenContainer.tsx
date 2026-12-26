import React from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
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
        <View style={[styles.stripe, { left: '52%', width: 42, opacity: 0.45 }]} />
        <View style={[styles.stripe, { left: '68%', width: 10, opacity: 0.35 }]} />
        <View style={[styles.stripe, { left: '78%', width: 26, opacity: 0.3 }]} />
      </View>
    );
  }

  if (motif === 'radar') {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.arc, { width: 260, height: 260, top: -90, right: -90 }]} />
        <View style={[styles.arc, { width: 380, height: 380, top: -150, right: -150 }]} />
        <View style={[styles.arc, { width: 500, height: 500, top: -210, right: -210 }]} />
      </View>
    );
  }

  // Topographic subtle contour rings (Home, Explore, Profile, Settings)
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.topoRing, { width: 280, height: 200, top: -70, right: -60 }]} />
      <View style={[styles.topoRing, { width: 360, height: 260, top: -100, right: -90 }]} />
      <View style={[styles.topoRing, { width: 460, height: 320, top: -130, right: -120 }]} />
    </View>
  );
}

export function ScreenContainer({
  children,
  scroll = false,
  motif = 'topo',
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
    borderColor: 'rgba(57, 230, 107, 0.14)',
  },
  topoRing: {
    position: 'absolute',
    borderRadius: 160,
    borderWidth: 1,
    borderColor: 'rgba(57, 230, 107, 0.12)',
    transform: [{ rotate: '-12deg' }],
  },
});
