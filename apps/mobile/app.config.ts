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
const config: ExpoConfig = {
  name: 'LFT-STRAVA',
  slug: 'lft-strava',
  version: '0.1.0',
  orientation: 'portrait',
  scheme: 'lft-strava',
  userInterfaceStyle: 'dark',
  backgroundColor: '#080B09',
  ios: {
    bundleIdentifier: 'com.luminaryforgetech.lftstrava',
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'com.luminaryforgetech.lftstrava',
    backgroundColor: '#080B09',
  },
  plugins: ['expo-dev-client', 'expo-sqlite', 'expo-secure-store'],
  extra: {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:3000/api/v1',
  },
};

export default config;
