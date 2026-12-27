import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, componentDimensions, fontFamilies, radii } from '../theme/tokens';

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'brand' | 'surface';
  onPress?: () => void;
  accessibilityLabel?: string;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

export function Avatar({
  name,
  size = 'md',
  tone = 'brand',
  onPress,
  accessibilityLabel,
}: AvatarProps): React.JSX.Element {
  const dim =
    size === 'sm'
      ? componentDimensions.avatarSm
      : size === 'lg'
        ? componentDimensions.avatarLg
        : componentDimensions.avatarMd;
  const fontSize = size === 'sm' ? 14 : size === 'lg' ? 24 : 16;

  const content = (
    <View
      style={[
        styles.circle,
        {
          width: dim,
          height: dim,
          backgroundColor: tone === 'brand' ? colors.brandPrimary : colors.surfaceCard,
          borderColor: tone === 'brand' ? colors.brandPrimary : colors.borderSubtle,
        },
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            fontSize,
            color: tone === 'brand' ? colors.textInverse : colors.textPrimary,
          },
        ]}
      >
        {getInitials(name)}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityLabel={accessibilityLabel ?? `Open profile for ${name}`}
        accessibilityRole="button"
        hitSlop={6}
        onPress={onPress}
      >
        {content}
      </Pressable>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontFamily: fontFamilies.displayBold,
  },
});
