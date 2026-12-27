import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * LFT-STRAVA Design System Tokens
 * Brand Identity: Obsidian Black (#080B09) + Athletic Green (#39E66B).
 * Derived from planning/DESIGN_SYSTEM_SPEC.md with refined contrast, hierarchy, and readability.
 */
export const colors = {
  // Core Brand & Surfaces
  bgCanvas: '#080B09',
  bgMotifStripe: '#0B1A0F',
  brandPrimary: '#39E66B',
  brandPressed: '#2BC858',
  brandTint: 'rgba(57, 230, 107, 0.12)',
  brandBorder: 'rgba(57, 230, 107, 0.35)',
  surfaceCard: '#151C17',
  surfaceElevated: '#1A231C',
  surfaceInput: '#161D18',
  surfaceButtonSecondary: '#171F19',
  surfaceOverlay: 'rgba(8, 11, 9, 0.84)',
  borderSubtle: '#28332B',
  borderStrong: '#36453A',
  trackOnPrimary: '#22813F',

  // Text
  textPrimary: '#FFFFFF',
  textSecondary: '#A0AAA3',
  textInverse: '#080B09',
  textDisabled: '#5E6A62',

  // Semantic Status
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
  card: 16,
  button: 14,
  pill: 999,
} as const;

export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  xxl: 32,
} as const;

export const componentDimensions = {
  buttonHeight: 54,
  buttonCompactHeight: 44,
  inputHeight: 52,
  headerHeight: 52,
  bottomTabBarHeight: 64,
  recordPillHeight: 40,
  minTouchTarget: 48,
  avatarSm: 36,
  avatarMd: 44,
  avatarLg: 68,
  iconBadgeSm: 36,
  iconBadgeMd: 42,
  iconBadgeLg: 48,
  progressBarHeight: 8,
  cardBorderWidth: 1,
  screenPaddingX: spacing.lg,
  cardStackGap: spacing.md,
  sectionGap: spacing.lg,
  gridGutter: spacing.sm,
} as const;

export const navigationStates = {
  activeTint: colors.brandPrimary,
  inactiveTint: colors.textSecondary,
  pillBg: colors.brandPrimary,
  pillTint: colors.textInverse,
} as const;

export const elevation: Record<'none' | 'card' | 'floating', ViewStyle> = {
  none: {},
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.22,
      shadowRadius: 6,
    },
    android: { elevation: 2 },
    default: {},
  }),
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.38,
      shadowRadius: 12,
    },
    android: { elevation: 6 },
    default: {},
  }),
};

/**
 * Typography scale using crisp platform sans-serif with athletic italic display headings
 * and tabular numerals on all live/KPI metrics. Secondary labels stay ≥ 12pt for legibility.
 */
export const typography: Record<string, TextStyle> = {
  heroMetric: {
    fontSize: 48,
    lineHeight: 52,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
  heroTagline: {
    fontSize: 30,
    lineHeight: 35,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  greeting: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  statValue: {
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  buttonLabel: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
  },
  label: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  navLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
};

export const theme = {
  colors,
  spacing,
  radii,
  iconSizes,
  componentDimensions,
  navigationStates,
  elevation,
  typography,
} as const;

export type AppTheme = typeof theme;
