import * as SecureStore from 'expo-secure-store';
import { logger } from '../logger';

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  sessionId: string;
}

export interface AuthStorageAdapter {
  readSession(): Promise<StoredAuthSession | null>;
  saveSession(session: StoredAuthSession): Promise<void>;
  clearSession(): Promise<void>;
}

const KEYS = {
  accessToken: 'lft_strava.auth.access_token',
  refreshToken: 'lft_strava.auth.refresh_token',
  refreshTokenExpiresAt: 'lft_strava.auth.refresh_expires_at',
  sessionId: 'lft_strava.auth.session_id',
} as const;

export const secureAuthStorage: AuthStorageAdapter = {
  async readSession(): Promise<StoredAuthSession | null> {
    try {
      const [accessToken, refreshToken, refreshTokenExpiresAt, sessionId] = await Promise.all([
        SecureStore.getItemAsync(KEYS.accessToken),
        SecureStore.getItemAsync(KEYS.refreshToken),
        SecureStore.getItemAsync(KEYS.refreshTokenExpiresAt),
        SecureStore.getItemAsync(KEYS.sessionId),
      ]);

      if (!accessToken || !refreshToken || !refreshTokenExpiresAt || !sessionId) {
        return null;
      }

      return { accessToken, refreshToken, refreshTokenExpiresAt, sessionId };
    } catch (error) {
      logger.error('Failed to read auth session from SecureStore', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  },

  async saveSession(session: StoredAuthSession): Promise<void> {
    await Promise.all([
      SecureStore.setItemAsync(KEYS.accessToken, session.accessToken),
      SecureStore.setItemAsync(KEYS.refreshToken, session.refreshToken),
      SecureStore.setItemAsync(KEYS.refreshTokenExpiresAt, session.refreshTokenExpiresAt),
      SecureStore.setItemAsync(KEYS.sessionId, session.sessionId),
    ]);
  },

  async clearSession(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(KEYS.accessToken),
      SecureStore.deleteItemAsync(KEYS.refreshToken),
      SecureStore.deleteItemAsync(KEYS.refreshTokenExpiresAt),
      SecureStore.deleteItemAsync(KEYS.sessionId),
    ]);
  },
};
