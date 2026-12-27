import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * LFT-STRAVA Design System Tokens
 * Brand Identity: Obsidian Black (#080B09) + Athletic Green (#39E66B).
 * Typography: Roboto Condensed (Editorial Sport display) + IBM Plex Sans (Technical Athletic body/KPIs).
 * Note: Do NOT mix fontWeight/fontStyle with custom Android fontFamily names to prevent faux-bolding.
 */
export const colors = {
  // Core Brand & Surfaces
  bgCanvas: '#080B09',
  bgMotifStripe: '#0B1A0F',
  brandPrimary: '#39E66B',
  brandPressed: '#2BC858',
  brandDeep: '#1AC64F',
  brandTint: 'rgba(57, 230, 107, 0.12)',
  brandBorder: 'rgba(57, 230, 107, 0.35)',
  surfaceCard: '#151C17',
  surfaceElevated: '#1A231C',
  surfaceInput: '#151C17',
  surfaceButtonSecondary: '#171F19',
  surfaceOverlay: 'rgba(8, 11, 9, 0.84)',
  borderSubtle: '#28332B',
  borderStrong: '#344238',
  trackOnPrimary: '#22813F',

  // Text
  textPrimary: '#FFFFFF',
  textSecondary: '#9BA69E',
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

export const fontFamilies = {
  displayRegularItalic: 'RobotoCondensed_400Regular_Italic',
  displayBold: 'RobotoCondensed_700Bold',
  displayBoldItalic: 'RobotoCondensed_700Bold_Italic',
  displayBlackItalic: 'RobotoCondensed_800ExtraBold_Italic',
  bodyRegular: 'IBMPlexSans_400Regular',
  bodyMedium: 'IBMPlexSans_500Medium',
  bodySemiBold: 'IBMPlexSans_600SemiBold',
  bodyBold: 'IBMPlexSans_700Bold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 30,
  xxxl: 38,
} as const;

export const radii = {
  sm: 8,
  input: 12,
  card: 16,
  heroCard: 20,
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
  buttonHeight: 50,
  buttonCompactHeight: 42,
  inputHeight: 48,
  headerHeight: 48,
  bottomTabBarHeight: 62,
  recordPillHeight: 38,
  minTouchTarget: 44,
  avatarSm: 36,
  avatarMd: 42,
  avatarLg: 64,
  iconBadgeSm: 34,
  iconBadgeMd: 40,
  iconBadgeLg: 44,
  progressBarHeight: 6,
  cardBorderWidth: 1,
  screenPaddingX: spacing.lg,
  cardStackGap: spacing.md,
  sectionGap: spacing.lg,
  gridGutter: 10,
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
      shadowOpacity: 0.2,
      shadowRadius: 5,
    },
    android: { elevation: 1 },
    default: {},
  }),
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.34,
      shadowRadius: 10,
    },
    android: { elevation: 4 },
    default: {},
  }),
};

/**
 * Typography scale:
 * - Editorial Sport (Roboto Condensed) for brand wordmark, greeting, screen/section titles, hero KPI.
 * - Technical Athletic (IBM Plex Sans) for body copy, labels, buttons, nav, and tabular metrics.
 */
export const typography: Record<string, TextStyle> = {
  wordmark: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: 0.4,
  },
  heroMetric: {
    fontFamily: fontFamilies.displayBlackItalic,
    fontSize: 52,
    lineHeight: 54,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroUnit: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: 0.2,
  },
  heroTagline: {
    fontFamily: fontFamilies.displayBlackItalic,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  greetingLead: {
    fontFamily: fontFamilies.displayRegularItalic,
    fontSize: 29,
    lineHeight: 33,
    letterSpacing: -0.2,
  },
  greetingName: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 31,
    lineHeight: 35,
    letterSpacing: -0.2,
  },
  screenTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.2,
  },
  greeting: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.2,
  },
  sectionTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: 0,
  },
  statValue: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  eyebrow: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  buttonLabel: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 15,
    lineHeight: 19,
    letterSpacing: 0.1,
  },
  body: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  label: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  navLabel: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 11,
    lineHeight: 14,
  },
};

export const theme = {
  colors,
  fontFamilies,
  spacing,
  radii,
  iconSizes,
  componentDimensions,
  navigationStates,
  elevation,
  typography,
} as const;

export type AppTheme = typeof theme;
