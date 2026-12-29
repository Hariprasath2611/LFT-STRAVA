jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock('expo-sqlite', () => ({}));

import { isFirebaseConfigured } from '../src/config/firebase';
import { AuthApiClient } from '../src/services/api/authApi';
import { executeAccountDeletion } from '../src/services/auth/accountDeletion';
import {
  FirebaseAuthServiceError,
  mapFirebaseAuthError,
} from '../src/services/auth/firebaseErrors';
import {
  unconfiguredAppleFirebaseOAuthAdapter,
  unconfiguredGoogleFirebaseOAuthAdapter,
} from '../src/services/auth/firebaseOAuthAdapters';
import type { FirebaseTokenProvider } from '../src/services/auth/firebaseTokenProvider';
import { purgeUserLocalData } from '../src/services/storage/localAccountCleanup';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response;
}

describe('Mobile Firebase Auth integration, token refresh & SQLite preservation', () => {
  it('validates Firebase web configuration fields without inventing missing values', () => {
    expect(
      isFirebaseConfigured({
        apiKey: '',
        authDomain: '',
        projectId: '',
        appId: '',
      }),
    ).toBe(false);

    expect(
      isFirebaseConfigured({
        apiKey: 'demo-key',
        authDomain: 'demo.firebaseapp.com',
        projectId: 'demo-project',
        appId: '1:123:web:abc',
      }),
    ).toBe(true);
  });

  it('maps Firebase auth error codes safely for UI display', () => {
    expect(mapFirebaseAuthError({ code: 'auth/invalid-credential' }).code).toBe(
      'INVALID_CREDENTIALS',
    );
    expect(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }).code).toBe('EMAIL_IN_USE');
    expect(mapFirebaseAuthError({ code: 'auth/weak-password' }).code).toBe('WEAK_PASSWORD');
    expect(mapFirebaseAuthError({ code: 'auth/user-disabled' }).code).toBe('USER_DISABLED');
    expect(mapFirebaseAuthError({ code: 'auth/network-request-failed' }).code).toBe(
      'NETWORK_ERROR',
    );
    expect(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }).code).toBe(
      'OAUTH_CANCELLED',
    );
  });

  it('reports unconfigured status honestly for Google and Apple OAuth adapters', async () => {
    expect(unconfiguredGoogleFirebaseOAuthAdapter.isConfigured).toBe(false);
    expect(unconfiguredAppleFirebaseOAuthAdapter.isConfigured).toBe(false);

    await expect(unconfiguredGoogleFirebaseOAuthAdapter.signIn()).rejects.toThrow(
      FirebaseAuthServiceError,
    );
    await expect(unconfiguredAppleFirebaseOAuthAdapter.signIn()).rejects.toThrow(
      FirebaseAuthServiceError,
    );
  });

  it('sends Firebase ID token, forces single refresh on 401, and triggers revocation only on persistent 401', async () => {
    let tokenVersion = 1;
    const tokenProvider: FirebaseTokenProvider = {
      getIdToken: jest.fn(async (forceRefresh?: boolean) => {
        if (forceRefresh) tokenVersion += 1;
        return `firebase-id-token-v${tokenVersion}`;
      }),
    };

    const calls: string[] = [];
    const fetchImpl = jest.fn(async (_url: string, init?: RequestInit) => {
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      calls.push(authHeader ?? '');
      if (authHeader === 'Bearer firebase-id-token-v1') {
        return jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } });
      }
      return jsonResponse(200, {
        id: 'internal-1',
        firebaseUid: 'fb-1',
        email: 'a@lft.test',
        emailVerified: true,
        role: 'user',
        status: 'active',
        displayName: 'Runner',
        username: 'runner',
        experienceLevel: 'new',
      });
    }) as unknown as typeof fetch;

    const onRevoked = jest.fn();
    const client = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider,
      fetchImpl,
      onSessionRevoked: onRevoked,
    });

    const me = await client.getMe();
    expect(me.id).toBe('internal-1');
    expect(calls).toEqual(['Bearer firebase-id-token-v1', 'Bearer firebase-id-token-v2']);
    expect(onRevoked).not.toHaveBeenCalled();

    // Persistent 401 triggers onSessionRevoked
    const always401 = jest.fn(async () =>
      jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Revoked' } }),
    ) as unknown as typeof fetch;
    const revokedClient = new AuthApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider,
      fetchImpl: always401,
      onSessionRevoked: onRevoked,
    });
    await expect(revokedClient.getMe()).rejects.toThrow(/Revoked/);
    expect(onRevoked).toHaveBeenCalledTimes(1);
  });

  it('preserves offline SQLite activities across auth migration and isolates accounts', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const repo = new LocalActivityRepository(db);

    try {
      const a = await repo.createActivity({
        userId: 'internal-user-a',
        clientActivityId: 'cli-keep-1',
        sportType: 'running',
        title: 'Kept Offline Run',
        startedAtUtc: '2026-12-27T05:00:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5000,
      });
      await repo.transitionStatus('internal-user-a', a.id, 'in_progress', a.version);
      await repo.completeActivity('internal-user-a', a.id, {
        expectedVersion: a.version + 1,
        endedAtUtc: '2026-12-27T05:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5000,
      });

      // Simulated account switch: user B sees zero of user A's local activities
      expect(await repo.listActivities('internal-user-b')).toHaveLength(0);
      // User A's activity remains intact locally
      const rowsA = await repo.listActivities('internal-user-a');
      expect(rowsA).toHaveLength(1);
      expect(rowsA[0]?.title).toBe('Kept Offline Run');
    } finally {
      await db.closeAsync();
    }
  });

  it('never purges local SQLite rows if server account deletion fails, and purges strictly after success', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const repo = new LocalActivityRepository(db);

    try {
      await repo.createActivity({
        userId: 'internal-user-del',
        clientActivityId: 'cli-del-1',
        sportType: 'running',
        title: 'User Del Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });
      await repo.createActivity({
        userId: 'internal-user-keep',
        clientActivityId: 'cli-keep-2',
        sportType: 'walking',
        title: 'Other User Walk',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
      });

      const order: string[] = [];
      const purgeSpy = jest.fn(async (uid: string) => {
        order.push(`purge:${uid}`);
        await purgeUserLocalData(db, uid);
      });
      const clearSpy = jest.fn(async () => {
        order.push('clearIdentity');
      });
      const logoutSpy = jest.fn(async () => {
        order.push('logout');
      });

      // 1. Server failure -> local SQLite data and session MUST stay untouched
      await expect(
        executeAccountDeletion({
          internalUserId: 'internal-user-del',
          deleteServerAccount: async () => {
            order.push('serverDelete:fail');
            throw new Error('Server unavailable');
          },
          purgeLocalData: purgeSpy,
          clearIdentityMapping: clearSpy,
          logoutAuthSession: logoutSpy,
        }),
      ).rejects.toThrow('Server unavailable');

      expect(purgeSpy).not.toHaveBeenCalled();
      expect(clearSpy).not.toHaveBeenCalled();
      expect(logoutSpy).not.toHaveBeenCalled();
      expect(await repo.listActivities('internal-user-del')).toHaveLength(1);
      expect(await repo.listActivities('internal-user-keep')).toHaveLength(1);

      // 2. Server success -> purge strictly deleted user's SQLite rows AFTER server ack
      order.length = 0;
      const result = await executeAccountDeletion({
        internalUserId: 'internal-user-del',
        deleteServerAccount: async () => {
          order.push('serverDelete:ok');
        },
        purgeLocalData: purgeSpy,
        clearIdentityMapping: clearSpy,
        logoutAuthSession: logoutSpy,
      });

      expect(result).toEqual({ localCleanupAttempted: true, localCleanupSucceeded: true });
      expect(order).toEqual([
        'serverDelete:ok',
        'purge:internal-user-del',
        'clearIdentity',
        'logout',
      ]);
      expect(await repo.listActivities('internal-user-del')).toHaveLength(0);
      expect(await repo.listActivities('internal-user-keep')).toHaveLength(1);
    } finally {
      await db.closeAsync();
    }
  });
});
