import {
  UUID_V4_REGEX,
  fillSecureRandomBytes,
  generateSecureHexId,
  generateSecureUuid,
} from '../src/services/random';

describe('secure random UUID & ID helpers', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates valid lowercase RFC 4122 v4 UUIDs compatible with SQLite and PostgreSQL', () => {
    const id = generateSecureUuid();
    expect(id).toMatch(UUID_V4_REGEX);
    expect(id).toHaveLength(36);
    expect(id).toBe(id.toLowerCase());
  });

  it('produces unique UUIDs across 1,000 repeated calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const id = generateSecureUuid();
      expect(id).toMatch(UUID_V4_REGEX);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
    expect(seen.size).toBe(1000);
  });

  it('prefers expo-crypto randomUUID and normalizes uppercase UUIDs', () => {
    const expoUuid = '550E8400-E29B-41D4-A716-446655440000';
    const expoRandomUUID = jest.fn(() => expoUuid);
    const globalRandomUUID = jest.fn(() => '11111111-1111-4111-8111-111111111111');

    const result = generateSecureUuid({
      expoCrypto: { randomUUID: expoRandomUUID },
      globalCrypto: { randomUUID: globalRandomUUID },
    });

    expect(result).toBe(expoUuid.toLowerCase());
    expect(expoRandomUUID).toHaveBeenCalledTimes(1);
    expect(globalRandomUUID).not.toHaveBeenCalled();
  });

  it('sets RFC 4122 v4 version and variant bits when using expo-crypto getRandomValues', () => {
    const getRandomValues = jest.fn(<T extends Uint8Array>(buf: T): T => {
      buf.fill(0xff);
      return buf;
    });

    const result = generateSecureUuid({
      expoCrypto: { getRandomValues },
      globalCrypto: null,
    });

    expect(getRandomValues).toHaveBeenCalledTimes(1);
    expect(result).toMatch(UUID_V4_REGEX);
    expect(result).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('falls back to Web Crypto when expo-crypto is unavailable or throws', () => {
    const throwingExpo = {
      randomUUID: () => {
        throw new Error('Native module unavailable');
      },
    };
    const globalUuid = '123e4567-e89b-42d3-a456-426614174000';
    const globalRandomUUID = jest.fn(() => globalUuid);

    expect(
      generateSecureUuid({
        expoCrypto: null,
        globalCrypto: { randomUUID: globalRandomUUID },
      }),
    ).toBe(globalUuid);

    expect(
      generateSecureUuid({
        expoCrypto: throwingExpo,
        globalCrypto: { randomUUID: globalRandomUUID },
      }),
    ).toBe(globalUuid);
    expect(globalRandomUUID).toHaveBeenCalledTimes(2);
  });

  it('throws and never calls Math.random when no secure CSPRNG is available', () => {
    const mathRandomSpy = jest.spyOn(Math, 'random');
    mathRandomSpy.mockClear();

    let err1: unknown;
    try {
      generateSecureUuid({ expoCrypto: null, globalCrypto: null });
    } catch (err) {
      err1 = err;
    }
    expect(mathRandomSpy).not.toHaveBeenCalled();
    expect((err1 as Error)?.message).toBe('Secure random UUID generator is unavailable.');

    mathRandomSpy.mockClear();
    let err2: unknown;
    try {
      generateSecureUuid({
        expoCrypto: {
          randomUUID: () => {
            throw new Error('Unavailable');
          },
        },
        globalCrypto: null,
      });
    } catch (err) {
      err2 = err;
    }
    expect(mathRandomSpy).not.toHaveBeenCalled();
    expect((err2 as Error)?.message).toBe('Secure random UUID generator is unavailable.');

    mathRandomSpy.mockClear();
    let err3: unknown;
    try {
      fillSecureRandomBytes(new Uint8Array(16), { expoCrypto: null, globalCrypto: null });
    } catch (err) {
      err3 = err;
    }
    expect(mathRandomSpy).not.toHaveBeenCalled();
    expect((err3 as Error)?.message).toBe('Secure random generator is unavailable.');
  });

  it('throws when a crypto provider returns a malformed UUID', () => {
    expect(() =>
      generateSecureUuid({
        expoCrypto: { randomUUID: () => 'not-a-valid-uuid' },
        globalCrypto: null,
      }),
    ).toThrow('Secure random UUID generator returned an invalid UUID.');

    expect(() =>
      generateSecureUuid({
        expoCrypto: { randomUUID: () => '550e8400-e29b-11d4-a716-446655440000' },
        globalCrypto: null,
      }),
    ).toThrow('Secure random UUID generator returned an invalid UUID.');
  });

  it('generates unique prefixed hex IDs and validates byteLength', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 250; i += 1) {
      const id = generateSecureHexId('gex', 8);
      expect(id).toMatch(/^gex-[0-9a-f]{16}$/);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }

    const mathRandomSpy = jest.spyOn(Math, 'random');
    mathRandomSpy.mockClear();
    let hexErr: unknown;
    try {
      generateSecureHexId('gset', 8, { expoCrypto: null, globalCrypto: null });
    } catch (err) {
      hexErr = err;
    }
    expect(mathRandomSpy).not.toHaveBeenCalled();
    expect((hexErr as Error)?.message).toBe('Secure random generator is unavailable.');

    expect(() => generateSecureHexId('slap', 0)).toThrow(RangeError);
    expect(() => generateSecureHexId('slap', 65)).toThrow(RangeError);
  });

  it('simulates Android Hermes runtime (no globalThis.crypto) using expo-crypto', () => {
    const mockExpoUuid = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
    const result = generateSecureUuid({
      expoCrypto: {
        randomUUID: () => mockExpoUuid,
        getRandomValues: <T extends Uint8Array>(arr: T): T => {
          arr.fill(0xab);
          return arr;
        },
      },
      globalCrypto: null,
    });
    expect(result).toBe(mockExpoUuid);

    const hexId = generateSecureHexId('slap', 8, {
      expoCrypto: {
        getRandomValues: <T extends Uint8Array>(arr: T): T => {
          arr.fill(0xab);
          return arr;
        },
      },
      globalCrypto: null,
    });
    expect(hexId).toBe('slap-abababababababab');
  });
});
