import type { AuthSessionResponse } from '@lft-strava/shared';
import {
  OAuthClientError,
  unconfiguredAppleOAuthAdapter,
  unconfiguredGoogleOAuthAdapter,
} from '../src/features/auth/oauth/oauthAdapters';
import { ApiClientError, AuthApiClient } from '../src/services/api/authApi';
import type { AuthStorageAdapter, StoredAuthSession } from '../src/services/storage/authStorage';

class MemoryAuthStorage implements AuthStorageAdapter {
  session: StoredAuthSession | null = null;
  async readSession(): Promise<StoredAuthSession | null> {
    return this.session;
  }
  async saveSession(session: StoredAuthSession): Promise<void> {
    this.session = { ...session };
  }
  async clearSession(): Promise<void> {
    this.session = null;
  }
}

function makeSession(access: string, refresh: string, sessionId = 's-1'): AuthSessionResponse {
  return {
    sessionId,
    isNewUser: false,
    user: {
      id: 'u-1',
      email: 'runner@example.com',
      emailVerified: true,
      role: 'user',
      status: 'active',
      displayName: 'Runner',
      username: 'runner',
      experienceLevel: 'new',
    },
    tokens: {
      accessToken: access,
      accessTokenExpiresInSeconds: 900,
      refreshToken: refresh,
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
      tokenType: 'Bearer',
    },
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('Mobile AuthApiClient & OAuth adapter tests', () => {
  it('persists tokens on login and performs single-flight refresh for concurrent 401s', async () => {
    const storage = new MemoryAuthStorage();
    let refreshCalls = 0;

    const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        return jsonResponse(200, makeSession('expired-access', 'rt-1', 's-1'));
      }
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return jsonResponse(200, makeSession('fresh-access', 'rt-2', 's-2'));
      }
      if (url.endsWith('/auth/me')) {
        const authHeader = (init?.headers as Record<string, string>)?.Authorization;
        if (authHeader === 'Bearer fresh-access') {
          return jsonResponse(200, makeSession('fresh-access', 'rt-2').user);
        }
        return jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } });
      }
      return jsonResponse(404, {});
    }) as unknown as typeof fetch;

    const client = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      storage,
      fetchImpl: mockFetch,
    });

    await client.login({ email: 'runner@example.com', password: 'StrongPassword1' });
    expect(storage.session?.refreshToken).toBe('rt-1');

    // Three concurrent calls must share ONE refresh request.
    const results = await Promise.all([client.getMe(), client.getMe(), client.getMe()]);
    expect(results).toHaveLength(3);
    expect(refreshCalls).toBe(1);
    expect(storage.session?.accessToken).toBe('fresh-access');
    expect(storage.session?.refreshToken).toBe('rt-2');
    expect(storage.session?.sessionId).toBe('s-2');
  });

  it('clears storage and triggers callback when refresh is revoked', async () => {
    const storage = new MemoryAuthStorage();
    await storage.saveSession({
      accessToken: 'expired',
      refreshToken: 'revoked-rt',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
      sessionId: 's-1',
    });

    const onRevoked = jest.fn();
    const mockFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Revoked' } });
      }
      return jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } });
    }) as unknown as typeof fetch;

    const client = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      storage,
      onSessionRevoked: onRevoked,
      fetchImpl: mockFetch,
    });

    await expect(client.getMe()).rejects.toThrow(ApiClientError);
    expect(onRevoked).toHaveBeenCalledTimes(1);
    expect(storage.session).toBeNull();
  });

  it('preserves stored tokens during offline network failure', async () => {
    const storage = new MemoryAuthStorage();
    const initial = {
      accessToken: 'acc-1',
      refreshToken: 'rt-1',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
      sessionId: 's-1',
    };
    await storage.saveSession(initial);

    const mockFetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;

    const client = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      storage,
      fetchImpl: mockFetch,
    });

    await expect(client.getMe()).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(storage.session).toEqual(initial);
  });

  it('clears storage on logout even if server call fails', async () => {
    const storage = new MemoryAuthStorage();
    await storage.saveSession({
      accessToken: 'acc-1',
      refreshToken: 'rt-1',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
      sessionId: 's-1',
    });

    const mockFetch = jest.fn(async () =>
      jsonResponse(500, { error: { code: 'INTERNAL_SERVER_ERROR', message: 'Boom' } }),
    ) as unknown as typeof fetch;

    const client = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      storage,
      fetchImpl: mockFetch,
    });

    await expect(client.logout()).rejects.toThrow(ApiClientError);
    expect(storage.session).toBeNull();
  });

  it('fails honestly when native Google/Apple OAuth adapters are unconfigured', async () => {
    await expect(unconfiguredGoogleOAuthAdapter.signIn()).rejects.toMatchObject({
      name: OAuthClientError.name,
      code: 'OAUTH_NOT_CONFIGURED',
    });
    await expect(unconfiguredAppleOAuthAdapter.signIn()).rejects.toMatchObject({
      name: OAuthClientError.name,
      code: 'OAUTH_NOT_CONFIGURED',
    });
  });
});
