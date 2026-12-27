import { readFileSync } from 'node:fs';
import path from 'node:path';

jest.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
    select: (map: Record<string, unknown>) => map.ios ?? map.default,
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
}));

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => 'MaterialCommunityIcons');

import { getInitials } from '../src/components/Avatar';
import { clampProgress } from '../src/components/ProgressBar';
import { DEFAULT_OFFLINE_MESSAGE } from '../src/components/StateViews';
import { colors, componentDimensions, typography } from '../src/theme/tokens';

function hexToLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map((idx) => {
    const c = parseInt(clean.slice(idx, idx + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = hexToLuminance(fgHex);
  const l2 = hexToLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Design system tokens, helpers, and shell honesty invariants', () => {
  it('matches approved LFT-STRAVA obsidian and athletic green brand tokens', () => {
    expect(colors.bgCanvas).toBe('#080B09');
    expect(colors.brandPrimary).toBe('#39E66B');
    expect(colors.surfaceCard).toBe('#151C17');
    expect(colors.borderSubtle).toBe('#28332B');
    expect(componentDimensions.minTouchTarget).toBeGreaterThanOrEqual(44);
    expect(typography.heroMetric?.fontVariant).toContain('tabular-nums');
    expect(typography.statValue?.fontVariant).toContain('tabular-nums');
  });

  it('meets WCAG 2.1 AA+ contrast for primary text/background pairings', () => {
    expect(contrastRatio(colors.textPrimary, colors.bgCanvas)).toBeGreaterThan(15);
    expect(contrastRatio(colors.textInverse, colors.brandPrimary)).toBeGreaterThan(10);
    expect(contrastRatio(colors.brandPrimary, colors.bgCanvas)).toBeGreaterThan(10);
    expect(contrastRatio(colors.textSecondary, colors.surfaceCard)).toBeGreaterThan(4.5);
  });

  it('computes avatar initials and clamps progress bar values safely', () => {
    expect(getInitials('Hariprasath')).toBe('H');
    expect(getInitials('Hari Prasath')).toBe('HP');
    expect(getInitials('  ')).toBe('A');

    expect(clampProgress(-0.5)).toBe(0);
    expect(clampProgress(0.82)).toBe(0.82);
    expect(clampProgress(1.8)).toBe(1);
    expect(clampProgress(Number.NaN)).toBe(0);
  });

  it('states honestly in offline messaging that data has not synced yet', () => {
    expect(DEFAULT_OFFLINE_MESSAGE.toLowerCase()).toContain('offline');
    expect(DEFAULT_OFFLINE_MESSAGE.toLowerCase()).toContain('not synced');
  });

  it('keeps dashboard and goals free of fabricated mockup stats and deferred daily steps', () => {
    const homeSource = readFileSync(
      path.resolve(__dirname, '../src/features/home/screens/HomeScreen.tsx'),
      'utf8',
    );
    const goalsSource = readFileSync(
      path.resolve(__dirname, '../src/features/goals/screens/GoalsScreen.tsx'),
      'utf8',
    );
    const settingsSource = readFileSync(
      path.resolve(__dirname, '../src/features/settings/screens/SettingsScreen.tsx'),
      'utf8',
    );
    const profileSource = readFileSync(
      path.resolve(__dirname, '../src/features/profile/screens/ProfileScreen.tsx'),
      'utf8',
    );

    // No hardcoded mockup numbers fabricated as live user data
    expect(homeSource).not.toContain('24.6');
    expect(homeSource).not.toContain('3h 12m');
    expect(homeSource).not.toContain('6,240');
    expect(homeSource).not.toContain('10,000 steps');
    expect(homeSource).not.toContain('5:44 /km');
    expect(homeSource).not.toContain('50 km in December');

    // No daily step tracking card on Home or Goals before v1.1 Health sync
    expect(goalsSource).not.toContain('6,240');
    expect(goalsSource).not.toContain('10,000');

    // Critical C-01 / H-09 navigation & confirmation fixes present
    expect(homeSource).toContain('onOpenNotifications');
    expect(profileSource).toContain('onOpenSettings');
    expect(settingsSource).toContain('ConfirmDialog');
    expect(settingsSource).toContain('ToggleRow');
  });
});
