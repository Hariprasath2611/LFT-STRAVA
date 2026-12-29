import * as SecureStore from 'expo-secure-store';
import type { AuthUserSummary } from '@lft-strava/shared';
import { logger } from '../logger';

export type IdentityResolutionStatus =
  | 'unauthenticated'
  | 'resolving'
  | 'verified'
  | 'unavailable';

export interface VerifiedIdentityMapping {
  firebaseUid: string;
  internalUserId: string;
  verifiedAtUtc: string;
  source: 'backend_me' | 'cached';
  email: string | null;
  displayName: string | null;
  username: string | null;
  emailVerified: boolean;
}

export interface IdentityKeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export interface IdentityMappingStore {
  readForFirebaseUid(firebaseUid: string): Promise<VerifiedIdentityMapping | null>;
  saveFromBackendMe(
    firebaseUid: string,
    me: AuthUserSummary,
    nowUtc?: string,
  ): Promise<VerifiedIdentityMapping>;
  clear(): Promise<void>;
}

export const VERIFIED_IDENTITY_STORAGE_KEY = 'lft_strava.auth.verified_identity_mapping';

const INTERNAL_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidInternalUserId(value: unknown): value is string {
  return typeof value === 'string' && INTERNAL_UUID_REGEX.test(value.trim());
}

/**
 * Validates that an authenticated `/api/v1/auth/me` response carries a genuine internal
 * PostgreSQL UUID belonging to the active Firebase UID.
 * Never accepts a raw Firebase UID substituted as the internal user ID.
 */
export function validateBackendIdentityResponse(
  me: AuthUserSummary | null | undefined,
  activeFirebaseUid: string,
): { ok: true; internalUserId: string } | { ok: false; reason: string } {
  const uid = activeFirebaseUid.trim();
  if (!uid) {
    return { ok: false, reason: 'Missing active Firebase UID.' };
  }
  if (!me || typeof me !== 'object') {
    return { ok: false, reason: 'Backend identity response was empty.' };
  }
  if (!isValidInternalUserId(me.id)) {
    return { ok: false, reason: 'Backend returned an invalid internal user UUID.' };
  }
  const internalUserId = me.id.trim().toLowerCase();
  if (internalUserId === uid.toLowerCase()) {
    return { ok: false, reason: 'Internal user ID cannot equal the Firebase UID.' };
  }
  if (typeof me.firebaseUid === 'string' && me.firebaseUid.trim() !== uid) {
    return { ok: false, reason: 'Backend identity mapping does not match the active Firebase UID.' };
  }
  return { ok: true, internalUserId };
}

const defaultSecureStorage: IdentityKeyValueStorage = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItem: (key) => SecureStore.deleteItemAsync(key),
};

/**
 * Persists only the verified `{ firebaseUid, internalUserId }` identity mapping
 * (never tokens, passwords, or secrets) so offline cold launches keep writing SQLite
 * workouts and sync outbox rows under the correct PostgreSQL internal user UUID.
 */
export function createIdentityMappingStore(
  storage: IdentityKeyValueStorage = defaultSecureStorage,
): IdentityMappingStore {
  async function clearSafely(): Promise<void> {
    try {
      await storage.deleteItem(VERIFIED_IDENTITY_STORAGE_KEY);
    } catch {
      logger.warn('Failed to clear cached identity mapping');
    }
  }

  return {
    async readForFirebaseUid(firebaseUid: string): Promise<VerifiedIdentityMapping | null> {
      const uid = firebaseUid.trim();
      if (!uid) {
        return null;
      }

      let raw: string | null;
      try {
        raw = await storage.getItem(VERIFIED_IDENTITY_STORAGE_KEY);
      } catch {
        logger.warn('Failed to read cached identity mapping');
        return null;
      }
      if (!raw) {
        return null;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        logger.warn('Clearing corrupted cached identity mapping');
        await clearSafely();
        return null;
      }

      if (typeof parsed !== 'object' || parsed === null) {
        await clearSafely();
        return null;
      }

      const obj = parsed as Record<string, unknown>;
      const cachedUid = typeof obj.firebaseUid === 'string' ? obj.firebaseUid.trim() : '';
      const cachedInternalId = obj.internalUserId;
      const verifiedAtUtc = typeof obj.verifiedAtUtc === 'string' ? obj.verifiedAtUtc : '';

      if (
        !cachedUid ||
        !isValidInternalUserId(cachedInternalId) ||
        cachedInternalId.trim().toLowerCase() === cachedUid.toLowerCase() ||
        Number.isNaN(Date.parse(verifiedAtUtc))
      ) {
        logger.warn('Clearing invalid cached identity mapping');
        await clearSafely();
        return null;
      }

      // Cross-account guard: never reuse another Firebase user's cached UUID.
      if (cachedUid !== uid) {
        logger.warn('Clearing mismatched cached identity mapping for different Firebase user');
        await clearSafely();
        return null;
      }

      return {
        firebaseUid: cachedUid,
        internalUserId: cachedInternalId.trim().toLowerCase(),
        verifiedAtUtc,
        source: 'cached',
        email: typeof obj.email === 'string' ? obj.email : null,
        displayName: typeof obj.displayName === 'string' ? obj.displayName : null,
        username: typeof obj.username === 'string' ? obj.username : null,
        emailVerified: Boolean(obj.emailVerified),
      };
    },

    async saveFromBackendMe(
      firebaseUid: string,
      me: AuthUserSummary,
      nowUtc = new Date().toISOString(),
    ): Promise<VerifiedIdentityMapping> {
      const check = validateBackendIdentityResponse(me, firebaseUid);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      const mapping: VerifiedIdentityMapping = {
        firebaseUid: firebaseUid.trim(),
        internalUserId: check.internalUserId,
        verifiedAtUtc: nowUtc,
        source: 'backend_me',
        email: me.email ?? null,
        displayName: me.displayName ?? null,
        username: me.username ?? null,
        emailVerified: Boolean(me.emailVerified),
      };

      await storage.setItem(VERIFIED_IDENTITY_STORAGE_KEY, JSON.stringify(mapping));
      return mapping;
    },

    clear: clearSafely,
  };
}

export const defaultIdentityMappingStore: IdentityMappingStore = createIdentityMappingStore();
