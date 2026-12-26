import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, iconSizes } from '../theme/tokens';

export type IconName =
  | 'home'
  | 'activity'
  | 'explore'
  | 'challenges'
  | 'profile'
  | 'bell'
  | 'settings'
  | 'chevronLeft'
  | 'chevronRight'
  | 'plus'
  | 'target'
  | 'lock'
  | 'wifiOff'
  | 'alert'
  | 'check'
  | 'search'
  | 'running'
  | 'walking'
  | 'cycling'
  | 'swimming'
  | 'gym'
  | 'hiking';

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

/**
 * Lightweight zero-dependency geometric icon primitive for the Milestone 04 shell.
 * Ensures uniform 24x24 grid styling across Android, iOS, and unit tests without extra font packages.
 */
export function Icon({
  name,
  size = iconSizes.md,
  color = colors.textPrimary,
}: IconProps): React.JSX.Element {
  const s = size;
  const stroke = Math.max(1.75, s * 0.09);

  switch (name) {
    case 'home':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.56,
              borderTopWidth: stroke,
              borderLeftWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateY: s * 0.08 }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              bottom: s * 0.14,
              width: s * 0.56,
              height: s * 0.42,
              borderLeftWidth: stroke,
              borderRightWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
        </View>
      );
    case 'activity':
      return (
        <View style={[styles.box, styles.row, { width: s, height: s, gap: s * 0.12 }]}>
          <View style={{ width: stroke, height: s * 0.36, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ width: stroke, height: s * 0.72, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ width: stroke, height: s * 0.48, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ width: stroke, height: s * 0.28, backgroundColor: color, borderRadius: stroke }} />
        </View>
      );
    case 'explore':
      return (
        <View
          style={[
            styles.box,
            {
              width: s * 0.84,
              height: s * 0.84,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
            },
          ]}
        >
          <View
            style={{
              width: s * 0.28,
              height: s * 0.28,
              borderRadius: s,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    case 'challenges':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.52,
              height: s * 0.42,
              borderWidth: stroke,
              borderColor: color,
              borderBottomLeftRadius: s * 0.26,
              borderBottomRightRadius: s * 0.26,
            }}
          />
          <View style={{ width: stroke, height: s * 0.18, backgroundColor: color }} />
          <View style={{ width: s * 0.42, height: stroke, backgroundColor: color, borderRadius: stroke }} />
        </View>
      );
    case 'profile':
      return (
        <View style={[styles.box, { width: s, height: s, gap: s * 0.08 }]}>
          <View
            style={{
              width: s * 0.34,
              height: s * 0.34,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: s * 0.64,
              height: s * 0.28,
              borderTopWidth: stroke,
              borderLeftWidth: stroke,
              borderRightWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: s * 0.32,
              borderTopRightRadius: s * 0.32,
            }}
          />
        </View>
      );
    case 'bell':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.52,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: s * 0.3,
              borderTopRightRadius: s * 0.3,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
          <View style={{ width: s * 0.72, height: stroke, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ width: s * 0.18, height: s * 0.12, backgroundColor: color, borderBottomLeftRadius: s, borderBottomRightRadius: s }} />
        </View>
      );
    case 'settings':
      return (
        <View
          style={[
            styles.box,
            {
              width: s * 0.78,
              height: s * 0.78,
              borderRadius: s,
              borderWidth: stroke * 1.4,
              borderColor: color,
              borderStyle: 'dashed',
            },
          ]}
        >
          <View
            style={{
              width: s * 0.28,
              height: s * 0.28,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
        </View>
      );
    case 'chevronLeft':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.42,
              height: s * 0.42,
              borderLeftWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: s * 0.08 }],
            }}
          />
        </View>
      );
    case 'chevronRight':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.42,
              height: s * 0.42,
              borderRightWidth: stroke,
              borderTopWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: -s * 0.08 }],
            }}
          />
        </View>
      );
    case 'plus':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View style={{ position: 'absolute', width: s * 0.64, height: stroke, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ position: 'absolute', width: stroke, height: s * 0.64, backgroundColor: color, borderRadius: stroke }} />
        </View>
      );
    case 'search':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.56,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
              transform: [{ translateX: -s * 0.08 }, { translateY: -s * 0.08 }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              bottom: s * 0.14,
              right: s * 0.14,
              width: s * 0.28,
              height: stroke,
              backgroundColor: color,
              borderRadius: stroke,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    case 'target':
      return (
        <View
          style={[
            styles.box,
            {
              width: s * 0.82,
              height: s * 0.82,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
            },
          ]}
        >
          <View
            style={{
              width: s * 0.46,
              height: s * 0.46,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: s * 0.16, height: s * 0.16, borderRadius: s, backgroundColor: color }} />
          </View>
        </View>
      );
    case 'lock':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.36,
              height: s * 0.26,
              borderTopWidth: stroke,
              borderLeftWidth: stroke,
              borderRightWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: s * 0.2,
              borderTopRightRadius: s * 0.2,
              marginBottom: -1,
            }}
          />
          <View
            style={{
              width: s * 0.58,
              height: s * 0.42,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 3,
            }}
          />
        </View>
      );
    case 'wifiOff':
    case 'alert':
      return (
        <View
          style={[
            styles.box,
            {
              width: s * 0.82,
              height: s * 0.82,
              borderRadius: s,
              borderWidth: stroke,
              borderColor: color,
              gap: s * 0.08,
            },
          ]}
        >
          <View style={{ width: stroke, height: s * 0.28, backgroundColor: color, borderRadius: stroke }} />
          <View style={{ width: stroke, height: stroke, backgroundColor: color, borderRadius: stroke }} />
        </View>
      );
    case 'check':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.54,
              height: s * 0.3,
              borderLeftWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '-45deg' }, { translateY: -s * 0.06 }],
            }}
          />
        </View>
      );
    default: {
      // Sport-specific subtle geometric emblem
      const isIndoor = name === 'gym' || name === 'swimming';
      return (
        <View
          style={[
            styles.box,
            {
              width: s * 0.82,
              height: s * 0.82,
              borderRadius: isIndoor ? s * 0.2 : s,
              borderWidth: stroke,
              borderColor: color,
            },
          ]}
        >
          <View
            style={{
              width: s * 0.28,
              height: s * 0.28,
              borderRadius: isIndoor ? 2 : s,
              backgroundColor: color,
            }}
          />
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
});
