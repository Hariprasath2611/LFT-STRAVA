jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import type { AuthUserSummary } from '@lft-strava/shared';
import {
  VERIFIED_IDENTITY_STORAGE_KEY,
  createIdentityMappingStore,
  isValidInternalUserId,
  validateBackendIdentityResponse,
  type IdentityKeyValueStorage,
} from '../src/services/auth/identityMappingStore';

function createMemoryStorage(): IdentityKeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    async getItem(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
    async deleteItem(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

function makeBackendMe(overrides: Partial<AuthUserSummary> = {}): AuthUserSummary {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    firebaseUid: 'firebase-uid-athlete-a',
    email: 'athlete-a@lft.test',
    emailVerified: true,
    role: 'user',
    status: 'active',
    displayName: 'Athlete A',
    username: 'athlete_a',
    experienceLevel: 'new',
    ...overrides,
  };
}

describe('Phase 3A verified identity mapping foundation', () => {
  it('validates genuine internal UUIDs and rejects raw Firebase UIDs or malformed values', () => {
    expect(isValidInternalUserId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isValidInternalUserId('firebase-uid-athlete-a')).toBe(false);
    expect(isValidInternalUserId('')).toBe(false);
    expect(isValidInternalUserId(null)).toBe(false);

    expect(validateBackendIdentityResponse(makeBackendMe(), 'firebase-uid-athlete-a')).toEqual({
      ok: true,
      internalUserId: '11111111-1111-4111-8111-111111111111',
    });

    // Missing backend response
    expect(validateBackendIdentityResponse(null, 'firebase-uid-athlete-a').ok).toBe(false);

    // Invalid internal UUID
    expect(
      validateBackendIdentityResponse(
        makeBackendMe({ id: 'not-a-postgres-uuid' }),
        'firebase-uid-athlete-a',
      ).ok,
    ).toBe(false);

    // Rejects substituting Firebase UID as internalUserId (even if formatted like a UUID)
    const uuidLike = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    expect(
      validateBackendIdentityResponse(
        makeBackendMe({ id: uuidLike, firebaseUid: uuidLike }),
        uuidLike,
      ).ok,
    ).toBe(false);

    // Rejects Firebase UID mismatch between active session and backend response
    expect(
      validateBackendIdentityResponse(
        makeBackendMe({ firebaseUid: 'firebase-uid-other' }),
        'firebase-uid-athlete-a',
      ).ok,
    ).toBe(false);
  });

  it('persists verified mapping without tokens and restores exact internal UUID offline', async () => {
    const storage = createMemoryStorage();
    const store = createIdentityMappingStore(storage);

    const saved = await store.saveFromBackendMe(
      'firebase-uid-athlete-a',
      makeBackendMe(),
      '2026-12-29T04:00:00.000Z',
    );
    expect(saved.source).toBe('backend_me');
    expect(saved.internalUserId).toBe('11111111-1111-4111-8111-111111111111');

    // Never stores tokens, passwords, or secrets
    const raw = storage.map.get(VERIFIED_IDENTITY_STORAGE_KEY) ?? '';
    expect(raw).not.toMatch(/idToken|accessToken|refreshToken|password|authorization/i);

    const restored = await store.readForFirebaseUid('firebase-uid-athlete-a');
    expect(restored).toEqual({
      firebaseUid: 'firebase-uid-athlete-a',
      internalUserId: '11111111-1111-4111-8111-111111111111',
      verifiedAtUtc: '2026-12-29T04:00:00.000Z',
      source: 'cached',
      email: 'athlete-a@lft.test',
      displayName: 'Athlete A',
      username: 'athlete_a',
      emailVerified: true,
    });
  });

  it('refuses mismatched cached mappings on account switch and clears stale entries', async () => {
    const storage = createMemoryStorage();
    const store = createIdentityMappingStore(storage);

    await store.saveFromBackendMe('firebase-uid-athlete-a', makeBackendMe());

    // User B logs in offline without User A's cache cleared first -> must NOT reuse User A's UUID
    const readForB = await store.readForFirebaseUid('firebase-uid-athlete-b');
    expect(readForB).toBeNull();
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);
  });

  it('clears corrupted, missing-field, or invalid-UUID cached entries safely', async () => {
    const storage = createMemoryStorage();
    const store = createIdentityMappingStore(storage);

    storage.map.set(VERIFIED_IDENTITY_STORAGE_KEY, '{corrupted-json');
    expect(await store.readForFirebaseUid('firebase-uid-athlete-a')).toBeNull();
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);

    storage.map.set(
      VERIFIED_IDENTITY_STORAGE_KEY,
      JSON.stringify({
        firebaseUid: 'firebase-uid-athlete-a',
        internalUserId: 'not-a-uuid',
        verifiedAtUtc: '2026-12-29T04:00:00.000Z',
      }),
    );
    expect(await store.readForFirebaseUid('firebase-uid-athlete-a')).toBeNull();
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);

    storage.map.set(
      VERIFIED_IDENTITY_STORAGE_KEY,
      JSON.stringify({
        firebaseUid: 'firebase-uid-athlete-a',
        internalUserId: '11111111-1111-4111-8111-111111111111',
        verifiedAtUtc: 'invalid-date',
      }),
    );
    expect(await store.readForFirebaseUid('firebase-uid-athlete-a')).toBeNull();
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);
  });

  it('clears cached mapping cleanly on logout and rejects saving unverified responses', async () => {
    const storage = createMemoryStorage();
    const store = createIdentityMappingStore(storage);

    await store.saveFromBackendMe('firebase-uid-athlete-a', makeBackendMe());
    await store.clear();
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);
    expect(await store.readForFirebaseUid('firebase-uid-athlete-a')).toBeNull();

    await expect(
      store.saveFromBackendMe(
        'firebase-uid-athlete-a',
        makeBackendMe({ id: 'firebase-uid-athlete-a' }),
      ),
    ).rejects.toThrow(/invalid internal user UUID/i);
    expect(storage.map.has(VERIFIED_IDENTITY_STORAGE_KEY)).toBe(false);
  });
});
