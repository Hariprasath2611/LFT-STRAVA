/**
 * Cryptographically secure random UUID and identifier utilities for LFT-STRAVA mobile.
 *
 * Uses `expo-crypto` (`randomUUID` / `getRandomValues`) as the primary CSPRNG on React Native
 * Hermes (Android/iOS dev builds and Expo Go SDK 58), where `globalThis.crypto.getRandomValues`
 * is not provided by default.
 *
 * Note: Intentionally avoids `expo-crypto`'s `getRandomBytes()` because that helper contains a
 * `__DEV__` fallback to `Math.random()`. Falls back strictly to Web Crypto (`globalThis.crypto`)
 * when `expo-crypto` is unavailable (e.g. Node 24 unit tests or Web), and throws if no CSPRNG
 * is available. Never falls back to `Math.random()`.
 */

export const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface SecureCryptoProvider {
  randomUUID?: () => string;
  getRandomValues?: <T extends Uint8Array>(array: T) => T;
}

export interface RandomCryptoProviders {
  expoCrypto?: SecureCryptoProvider | null;
  globalCrypto?: SecureCryptoProvider | null;
}

let cachedExpoCrypto: SecureCryptoProvider | null | undefined;

function getDefaultExpoCrypto(): SecureCryptoProvider | null {
  if (cachedExpoCrypto !== undefined) {
    return cachedExpoCrypto;
  }
  try {
    // Static require so Metro bundles `expo-crypto` on Android/iOS while Node/Jest tests
    // without the native Expo runtime cleanly fall back to Node's Web Crypto CSPRNG.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-crypto') as SecureCryptoProvider | undefined;
    if (
      mod &&
      (typeof mod.randomUUID === 'function' || typeof mod.getRandomValues === 'function')
    ) {
      cachedExpoCrypto = mod;
      return cachedExpoCrypto;
    }
    cachedExpoCrypto = null;
    return null;
  } catch {
    cachedExpoCrypto = null;
    return null;
  }
}

function getDefaultGlobalCrypto(): SecureCryptoProvider | null {
  const candidate = globalThis.crypto as SecureCryptoProvider | undefined;
  if (
    candidate &&
    (typeof candidate.randomUUID === 'function' || typeof candidate.getRandomValues === 'function')
  ) {
    return candidate;
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function formatUuidV4FromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) {
    throw new Error('UUID v4 generation requires exactly 16 random bytes.');
  }
  // Set RFC 4122 version 4 and variant 10xx bits.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeAndValidateUuidV4(raw: string): string {
  if (typeof raw !== 'string') {
    throw new Error('Secure random UUID generator returned an invalid UUID.');
  }
  const normalized = raw.trim().toLowerCase();
  if (!UUID_V4_REGEX.test(normalized)) {
    throw new Error('Secure random UUID generator returned an invalid UUID.');
  }
  return normalized;
}

function tryFillWithProvider(
  provider: SecureCryptoProvider | null | undefined,
  bytes: Uint8Array,
): boolean {
  if (!provider || typeof provider.getRandomValues !== 'function') {
    return false;
  }
  try {
    provider.getRandomValues(bytes);
    return true;
  } catch {
    return false;
  }
}

function tryUuidWithProvider(
  provider: SecureCryptoProvider | null | undefined,
): string | null {
  if (!provider) {
    return null;
  }
  if (typeof provider.randomUUID === 'function') {
    let raw: string;
    try {
      raw = provider.randomUUID();
    } catch {
      raw = '';
    }
    if (raw) {
      return normalizeAndValidateUuidV4(raw);
    }
  }
  if (typeof provider.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    if (tryFillWithProvider(provider, bytes)) {
      return normalizeAndValidateUuidV4(formatUuidV4FromBytes(bytes));
    }
  }
  return null;
}

/**
 * Fills `bytes` with cryptographically secure random values.
 * Throws if neither `expo-crypto` nor Web Crypto `getRandomValues` is available.
 */
export function fillSecureRandomBytes(
  bytes: Uint8Array,
  providers?: RandomCryptoProviders,
): Uint8Array {
  const expoCrypto =
    providers && 'expoCrypto' in providers ? providers.expoCrypto : getDefaultExpoCrypto();
  if (tryFillWithProvider(expoCrypto, bytes)) {
    return bytes;
  }

  const globalCrypto =
    providers && 'globalCrypto' in providers ? providers.globalCrypto : getDefaultGlobalCrypto();
  if (tryFillWithProvider(globalCrypto, bytes)) {
    return bytes;
  }

  throw new Error('Secure random generator is unavailable.');
}

/**
 * Generates a lowercase RFC 4122 UUIDv4 string suitable for SQLite TEXT keys and PostgreSQL UUID columns.
 * Throws if neither `expo-crypto` nor Web Crypto CSPRNG is available.
 */
export function generateSecureUuid(providers?: RandomCryptoProviders): string {
  const expoCrypto =
    providers && 'expoCrypto' in providers ? providers.expoCrypto : getDefaultExpoCrypto();
  const fromExpo = tryUuidWithProvider(expoCrypto);
  if (fromExpo) {
    return fromExpo;
  }

  const globalCrypto =
    providers && 'globalCrypto' in providers ? providers.globalCrypto : getDefaultGlobalCrypto();
  const fromGlobal = tryUuidWithProvider(globalCrypto);
  if (fromGlobal) {
    return fromGlobal;
  }

  throw new Error('Secure random UUID generator is unavailable.');
}

/**
 * Generates a prefixed lowercase hex identifier (e.g. `gex-a1b2c3d4e5f60718`) using CSPRNG bytes.
 */
export function generateSecureHexId(
  prefix: string,
  byteLength = 8,
  providers?: RandomCryptoProviders,
): string {
  if (!Number.isInteger(byteLength) || byteLength < 1 || byteLength > 64) {
    throw new RangeError('byteLength must be an integer between 1 and 64.');
  }
  const bytes = new Uint8Array(byteLength);
  fillSecureRandomBytes(bytes, providers);
  return `${prefix}-${bytesToHex(bytes)}`;
}
