import Constants from 'expo-constants';

export type MobileAppEnv = 'development' | 'staging' | 'production';

export interface MobileEnvConfig {
  appEnv: MobileAppEnv;
  apiBaseUrl: string;
}

function normalizeEnv(value: unknown): MobileAppEnv {
  if (value === 'staging' || value === 'production') {
    return value;
  }
  return 'development';
}

export function getMobileEnv(): MobileEnvConfig {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  const appEnv = normalizeEnv(process.env.EXPO_PUBLIC_APP_ENV ?? extra?.appEnv);
  const apiBaseUrl = String(
    process.env.EXPO_PUBLIC_API_BASE_URL ??
      extra?.apiBaseUrl ??
      'http://10.0.2.2:3000/api/v1',
  );
  return { appEnv, apiBaseUrl };
}
