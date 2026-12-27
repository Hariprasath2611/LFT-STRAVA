jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

import { createNitroGoogleOAuthAdapter } from '../src/services/auth/nitroGoogleOAuthAdapter';

function makeMockNitroModule(overrides: Partial<{
  presentExplicitSignIn: () => Promise<{ type: string; data?: { idToken?: string | null } | null }>;
  checkPlayServices: () => Promise<void>;
  signOut: () => Promise<void>;
}> = {}) {
  const configure = jest.fn();
  const checkPlayServices = jest.fn(overrides.checkPlayServices ?? (async () => undefined));
  const presentExplicitSignIn = jest.fn(
    overrides.presentExplicitSignIn ??
      (async () => ({ type: 'success', data: { idToken: 'google-id-token-abc' } })),
  );
  const signOut = jest.fn(overrides.signOut ?? (async () => undefined));

  const statusCodes = {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    DEVELOPER_ERROR: 'DEVELOPER_ERROR',
    IN_PROGRESS: 'IN_PROGRESS',
  };

  return {
    configure,
    checkPlayServices,
    presentExplicitSignIn,
    signOut,
    mod: {
      GoogleOneTapSignIn: {
        configure,
        checkPlayServices,
        presentExplicitSignIn,
        signOut,
      },
      statusCodes,
      isCancelledResponse: (r: { type: string }) => r.type === 'cancelled',
      isSuccessResponse: (r: { type: string; data?: { idToken?: string | null } | null }) =>
        r.type === 'success' && r.data != null,
      isErrorWithCode: (e: unknown): e is { code: string; message: string } =>
        typeof e === 'object' && e !== null && 'code' in e && 'message' in e,
    },
  };
}

describe('Nitro Google Sign-In adapter', () => {
  it('fails clearly when EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing', async () => {
    const adapter = createNitroGoogleOAuthAdapter({ webClientId: '' });
    expect(adapter.isConfigured).toBe(false);
    await expect(adapter.signIn()).rejects.toMatchObject({
      code: 'PROVIDER_NOT_CONFIGURED',
    });
  });

  it('fails cleanly in Expo Go when the native Nitro module is unavailable', async () => {
    const adapter = createNitroGoogleOAuthAdapter({
      webClientId: '123-web.apps.googleusercontent.com',
      moduleLoader: () => null,
    });
    await expect(adapter.signIn()).rejects.toMatchObject({
      code: 'PROVIDER_NOT_CONFIGURED',
      message: expect.stringMatching(/development build/i),
    });
  });

  it('configures once, checks Play Services, and returns Google ID token without logging it', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const mock = makeMockNitroModule();
    try {
      const adapter = createNitroGoogleOAuthAdapter({
        webClientId: '123-web.apps.googleusercontent.com',
        moduleLoader: () => mock.mod,
      });
      const result = await adapter.signIn();
      expect(result).toEqual({ provider: 'google', idToken: 'google-id-token-abc' });
      expect(mock.configure).toHaveBeenCalledTimes(1);
      expect(mock.configure).toHaveBeenCalledWith({
        webClientId: '123-web.apps.googleusercontent.com',
      });
      expect(mock.checkPlayServices).toHaveBeenCalledWith(true);

      // Second sign-in reuses configuration
      await adapter.signIn();
      expect(mock.configure).toHaveBeenCalledTimes(1);

      // Native sign-out completes cleanly
      await adapter.signOutNative();
      expect(mock.signOut).toHaveBeenCalledTimes(1);

      // Never logs token
      expect(logSpy.mock.calls.flat().join(' ')).not.toContain('google-id-token-abc');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('maps cancellation, missing ID token, Play Services error, DEVELOPER_ERROR, and network failures', async () => {
    const cancelled = makeMockNitroModule({
      presentExplicitSignIn: async () => ({ type: 'cancelled' }),
    });
    await expect(
      createNitroGoogleOAuthAdapter({
        webClientId: 'web-id',
        moduleLoader: () => cancelled.mod,
      }).signIn(),
    ).rejects.toMatchObject({ code: 'OAUTH_CANCELLED' });

    const missingToken = makeMockNitroModule({
      presentExplicitSignIn: async () => ({ type: 'success', data: { idToken: null } }),
    });
    await expect(
      createNitroGoogleOAuthAdapter({
        webClientId: 'web-id',
        moduleLoader: () => missingToken.mod,
      }).signIn(),
    ).rejects.toMatchObject({ code: 'MISSING_ID_TOKEN' });

    const devError = makeMockNitroModule({
      presentExplicitSignIn: async () => {
        throw { code: 'DEVELOPER_ERROR', message: '10:' };
      },
    });
    await expect(
      createNitroGoogleOAuthAdapter({
        webClientId: 'web-id',
        moduleLoader: () => devError.mod,
      }).signIn(),
    ).rejects.toMatchObject({
      code: 'DEVELOPER_ERROR',
      message: expect.stringMatching(/SHA-1/i),
    });

    const playError = makeMockNitroModule({
      checkPlayServices: async () => {
        throw { code: 'PLAY_SERVICES_NOT_AVAILABLE', message: 'outdated' };
      },
    });
    await expect(
      createNitroGoogleOAuthAdapter({
        webClientId: 'web-id',
        moduleLoader: () => playError.mod,
      }).signIn(),
    ).rejects.toMatchObject({ code: 'PLAY_SERVICES_UNAVAILABLE' });

    const netError = makeMockNitroModule({
      presentExplicitSignIn: async () => {
        throw new Error('A network error occurred');
      },
    });
    await expect(
      createNitroGoogleOAuthAdapter({
        webClientId: 'web-id',
        moduleLoader: () => netError.mod,
      }).signIn(),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
