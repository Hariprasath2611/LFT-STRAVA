import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as firebaseAuthModule from 'firebase/auth';
import {
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  type Auth,
  type Persistence,
} from 'firebase/auth';
import Storage from 'expo-sqlite/kv-store';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  authEmulatorUrl?: string;
}

export class FirebaseNotConfiguredError extends Error {
  constructor() {
    super(
      'Firebase Authentication is not configured. Set EXPO_PUBLIC_FIREBASE_* values in apps/mobile/.env.',
    );
    this.name = 'FirebaseNotConfiguredError';
  }
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  return {
    apiKey: String(process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '').trim(),
    authDomain: String(process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '').trim(),
    projectId: String(process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '').trim(),
    storageBucket: String(process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '').trim() || undefined,
    messagingSenderId:
      String(process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '').trim() || undefined,
    appId: String(process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '').trim(),
    authEmulatorUrl:
      String(process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ?? '').trim() || undefined,
  };
}

export function isFirebaseConfigured(config: FirebaseWebConfig = getFirebaseWebConfig()): boolean {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

/**
 * Expo Go compatible async storage adapter backed by built-in `expo-sqlite/kv-store`.
 * Avoids OS Keychain/Keystore 2048-byte limits on Firebase user blobs and requires zero
 * extra native dependencies or Gradle modifications.
 */
const kvStorageAdapter = {
  getItem: (key: string): Promise<string | null> => Storage.getItem(key),
  setItem: (key: string, value: string): Promise<void> => Storage.setItem(key, value),
  removeItem: (key: string): Promise<void> => Storage.removeItem(key),
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let emulatorConnected = false;

function resolveRnPersistence(): Persistence | null {
  const mod = firebaseAuthModule as unknown as {
    getReactNativePersistence?: (storage: typeof kvStorageAdapter) => Persistence;
  };
  if (typeof mod.getReactNativePersistence === 'function') {
    return mod.getReactNativePersistence(kvStorageAdapter);
  }
  return null;
}

/**
 * Single centralized Firebase JS SDK initialization path (duplicate-init protected).
 * Returns null if EXPO_PUBLIC_FIREBASE_* env vars are not yet configured.
 */
export function getFirebaseAppAndAuth(): { app: FirebaseApp; auth: Auth } | null {
  const config = getFirebaseWebConfig();
  if (!isFirebaseConfigured(config)) {
    return null;
  }

  if (cachedApp && cachedAuth) {
    return { app: cachedApp, auth: cachedAuth };
  }

  const existingApps = getApps();
  cachedApp =
    existingApps.length > 0
      ? existingApps[0]!
      : initializeApp({
          apiKey: config.apiKey,
          authDomain: config.authDomain,
          projectId: config.projectId,
          ...(config.storageBucket ? { storageBucket: config.storageBucket } : {}),
          ...(config.messagingSenderId ? { messagingSenderId: config.messagingSenderId } : {}),
          appId: config.appId,
        });

  const persistence = resolveRnPersistence();
  try {
    cachedAuth = persistence
      ? initializeAuth(cachedApp, { persistence })
      : getAuth(cachedApp);
  } catch {
    // Handles Fast Refresh / HMR where initializeAuth was already executed on this app instance.
    cachedAuth = getAuth(cachedApp);
  }

  if (config.authEmulatorUrl && !emulatorConnected) {
    connectAuthEmulator(cachedAuth, config.authEmulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }

  return { app: cachedApp, auth: cachedAuth };
}

export function resetFirebaseInstanceForTests(): void {
  cachedApp = null;
  cachedAuth = null;
  emulatorConnected = false;
}
