import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * LFT-STRAVA Design System Tokens
 * Derived from planning/DESIGN_SYSTEM_SPEC.md and verified against UI-desing/ (32 PNGs, 390x844 @1x).
 * Brand Identity: Obsidian Black (#080B09) + Athletic Green (#39E66B).
 */
export const colors = {
  // Observed Brand & Surfaces
  bgCanvas: '#080B09',
  bgMotifStripe: '#0B1A0F',
  brandPrimary: '#39E66B',
  brandPressed: '#2BC858',
  brandTint: 'rgba(57, 230, 107, 0.12)',
  surfaceCard: '#151C17',
  surfaceInput: '#161D18',
  surfaceButtonSecondary: '#171F19',
  surfaceOverlay: 'rgba(8, 11, 9, 0.82)',
  borderSubtle: '#28332B',
  trackOnPrimary: '#22813F',

  // Observed Text
  textPrimary: '#FFFFFF',
  textSecondary: '#A0AAA3',
  textInverse: '#080B09',
  textDisabled: '#5E6A62',

  // Observed + Recommended Semantic Colors
  accentExperimental: '#FFB547',
  statusSuccess: '#39E66B',
  statusWarning: '#FFB547',
  statusError: '#FF5A5F',
  statusErrorTint: 'rgba(255, 90, 95, 0.12)',
  statusWarningTint: 'rgba(255, 181, 71, 0.12)',
  statusInfo: '#5DA9FF',
  statusInfoTint: 'rgba(93, 169, 255, 0.12)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const radii = {
  sm: 8,
  input: 12,
  card: 14,
  button: 14,
  pill: 999,
} as const;

export const iconSizes = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

export const componentDimensions = {
  buttonHeight: 54,
  buttonCompactHeight: 44,
  inputHeight: 54,
  headerHeight: 56,
  bottomTabBarHeight: 68,
  recordPillHeight: 46,
  minTouchTarget: 48,
  avatarSm: 36,
  avatarMd: 44,
  avatarLg: 64,
  progressBarHeight: 8,
  cardBorderWidth: 1,
  screenPaddingX: spacing.lg,
  cardStackGap: spacing.md,
  gridGutter: spacing.sm,
} as const;

export const elevation: Record<'none' | 'card' | 'floating', ViewStyle> = {
  none: {},
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 6,
    },
    android: { elevation: 2 },
    default: {},
  }),
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 12,
    },
    android: { elevation: 6 },
    default: {},
  }),
};

/**
 * Typography scale approximated cleanly with system fonts (Barlow Condensed / Inter font
 * bundling remains open under Q-12). Tabular numerals enforced on KPI/timer metrics.
 */
export const typography: Record<string, TextStyle> = {
  heroMetric: {
    fontSize: 48,
    lineHeight: 52,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  heroTagline: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.4,
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  statValue: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '800',
    fontStyle: 'italic',
    fontVariant: ['tabular-nums'],
  },
  eyebrow: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  buttonLabel: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '700',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  caption: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
  },
  navLabel: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '600',
  },
};

export const theme = {
  colors,
  spacing,
  radii,
  iconSizes,
  componentDimensions,
  elevation,
  typography,
} as const;

export type AppTheme = typeof theme;
