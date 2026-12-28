import type { ExpoConfig } from 'expo/config';

/**
 * Expo Continuous Native Generation (CNG) configuration for LFT-STRAVA.
 *
 * IMPORTANT (Q-18 / ADR-010):
 * Do NOT prematurely hardcode an iOS minimum deployment target (`ios.deploymentTarget`)
 * until Live Activities (iOS 16.1+) compatibility and fallback behavior are evaluated
 * against the target launch market and Expo SDK baseline.
 *
 * Expo Go is intentionally NOT the production development strategy; use custom dev builds.
 */
const googleIosUrlScheme = String(process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME ?? '').trim();

const plugins: NonNullable<ExpoConfig['plugins']> = [
  ['expo-dev-client', { toolsButton: false }],
  'expo-sqlite',
  'expo-secure-store',
  [
    'expo-location',
    {
      locationWhenInUsePermission:
        'LFT-STRAVA uses your location to record outdoor running, walking, cycling, and hiking routes and pace.',
      locationAlwaysAndWhenInUsePermission:
        'LFT-STRAVA uses background location during active workouts so recording continues when your screen locks or you switch apps.',
      isAndroidBackgroundLocationEnabled: true,
      isAndroidForegroundServiceEnabled: true,
    },
  ],
];

// Enable react-native-nitro-google-signin without google-services.json or Firebase Gradle plugins
// when the reversed iOS OAuth client ID scheme (com.googleusercontent.apps.*) is configured.
if (googleIosUrlScheme.startsWith('com.googleusercontent.apps.')) {
  plugins.push(['react-native-nitro-google-signin', { iosUrlScheme: googleIosUrlScheme }]);
}

const config: ExpoConfig = {
  name: 'LFT-STRAVA',
  slug: 'lft-strava',
  version: '0.1.0',
  orientation: 'portrait',
  scheme: 'lft-strava',
  userInterfaceStyle: 'dark',
  backgroundColor: '#080B09',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'com.luminaryforgetech.lftstrava',
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocationWhenInUseUsageDescription:
        'LFT-STRAVA uses your location to record outdoor running, walking, cycling, and hiking routes and pace.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'LFT-STRAVA uses background location during active workouts so recording continues when your screen locks or you switch apps.',
      UIBackgroundModes: ['location'],
    },
  },
  android: {
    package: 'com.luminaryforgetech.lftstrava',
    backgroundColor: '#080B09',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#080B09',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
    },
    permissions: [
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'POST_NOTIFICATIONS',
    ],
  },
  plugins,
  extra: {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:3000/api/v1',
  },
};

export default config;
