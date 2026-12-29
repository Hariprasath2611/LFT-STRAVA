const mockCredential = jest.fn((email: string, password: string) => ({ email, password }));
const mockReauthenticate = jest.fn();
const mockUpdatePassword = jest.fn();
const mockGetFirebaseAppAndAuth = jest.fn();

jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(),
  deleteUser: jest.fn(),
  EmailAuthProvider: { credential: (email: string, password: string) => mockCredential(email, password) },
  GoogleAuthProvider: { credential: jest.fn() },
  linkWithCredential: jest.fn(),
  OAuthProvider: jest.fn(),
  onAuthStateChanged: jest.fn(),
  reauthenticateWithCredential: (...args: unknown[]) => mockReauthenticate(...args),
  reload: jest.fn(),
  sendEmailVerification: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  signInWithCredential: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  updatePassword: (...args: unknown[]) => mockUpdatePassword(...args),
  updateProfile: jest.fn(),
}));

jest.mock('../src/config/firebase', () => ({
  getFirebaseAppAndAuth: () => mockGetFirebaseAppAndAuth(),
}));

import { executeAccountDeletion } from '../src/services/auth/accountDeletion';
import {
  buildLogoutWarningMessage,
  executeLogoutSequence,
  validatePasswordChangeInput,
} from '../src/services/auth/accountSafety';
import { createFirebaseAuthService } from '../src/services/auth/firebaseAuthService';
import { FirebaseAuthServiceError } from '../src/services/auth/firebaseErrors';

describe('Phase 11.1 — Account Safety & Authentication Management', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Change Password (Firebase reauthentication + update)', () => {
    it('validates empty, weak, unchanged, and mismatched password inputs', () => {
      expect(validatePasswordChangeInput('', '', '')).toEqual({
        valid: false,
        fieldErrors: {
          currentPassword: 'Enter your current password.',
          newPassword: 'Enter a new password.',
          confirmPassword: 'Confirm your new password.',
        },
      });
      expect(validatePasswordChangeInput('oldpass', '123', '123').fieldErrors.newPassword).toMatch(
        /6 characters/i,
      );
      expect(
        validatePasswordChangeInput('samePass1', 'samePass1', 'samePass1').fieldErrors.newPassword,
      ).toMatch(/different/i);
      expect(
        validatePasswordChangeInput('oldPass1', 'newPass1', 'newPass2').fieldErrors.confirmPassword,
      ).toMatch(/do not match/i);
      expect(validatePasswordChangeInput('oldPass1', 'newPass1', 'newPass1').valid).toBe(true);
    });

    it('detects password vs Google-only accounts and reauthenticates before updating password', async () => {
      const emailUser = {
        uid: 'u1',
        email: 'runner@lft.test',
        providerData: [{ providerId: 'password' }],
      };
      mockGetFirebaseAppAndAuth.mockReturnValue({ auth: { currentUser: emailUser } });
      mockReauthenticate.mockResolvedValueOnce(undefined);
      mockUpdatePassword.mockResolvedValueOnce(undefined);

      const service = createFirebaseAuthService();
      expect(service.hasPasswordProvider()).toBe(true);

      await service.changePassword('oldSecret1', 'newSecret2');
      expect(mockCredential).toHaveBeenCalledWith('runner@lft.test', 'oldSecret1');
      expect(mockReauthenticate).toHaveBeenCalledTimes(1);
      expect(mockUpdatePassword).toHaveBeenCalledWith(emailUser, 'newSecret2');
    });

    it('blocks password change cleanly for Google-only accounts', async () => {
      mockGetFirebaseAppAndAuth.mockReturnValue({
        auth: {
          currentUser: {
            uid: 'g1',
            email: 'google@lft.test',
            providerData: [{ providerId: 'google.com' }],
          },
        },
      });

      const service = createFirebaseAuthService();
      expect(service.hasPasswordProvider()).toBe(false);

      await expect(service.changePassword('oldSecret1', 'newSecret2')).rejects.toMatchObject({
        code: 'PASSWORD_PROVIDER_UNAVAILABLE',
      });
      expect(mockReauthenticate).not.toHaveBeenCalled();
      expect(mockUpdatePassword).not.toHaveBeenCalled();
    });

    it('maps wrong current password, weak password, expired session, and network failures', async () => {
      const emailUser = {
        uid: 'u1',
        email: 'runner@lft.test',
        providerData: [{ providerId: 'password' }],
      };
      mockGetFirebaseAppAndAuth.mockReturnValue({ auth: { currentUser: emailUser } });
      const service = createFirebaseAuthService();

      mockReauthenticate.mockRejectedValueOnce({ code: 'auth/wrong-password' });
      await expect(service.changePassword('bad', 'newSecret2')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Your current password is incorrect.',
      });
      expect(mockUpdatePassword).not.toHaveBeenCalled();

      mockReauthenticate.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
      await expect(service.changePassword('old', 'newSecret2')).rejects.toMatchObject({
        code: 'NETWORK_ERROR',
      });

      mockReauthenticate.mockResolvedValueOnce(undefined);
      mockUpdatePassword.mockRejectedValueOnce({ code: 'auth/weak-password' });
      await expect(service.changePassword('old', '1234')).rejects.toMatchObject({
        code: 'WEAK_PASSWORD',
      });

      mockReauthenticate.mockResolvedValueOnce(undefined);
      mockUpdatePassword.mockRejectedValueOnce({ code: 'auth/requires-recent-login' });
      await expect(service.changePassword('old', 'newSecret2')).rejects.toMatchObject({
        code: 'REQUIRES_RECENT_LOGIN',
      });

      mockGetFirebaseAppAndAuth.mockReturnValue({ auth: { currentUser: null } });
      await expect(service.changePassword('old', 'newSecret2')).rejects.toBeInstanceOf(
        FirebaseAuthServiceError,
      );
    });
  });

  describe('Logout warning & logout/logoutAll native Google sign-out sequence', () => {
    it('builds truthful logout warnings from live unsynced and conflict counts', () => {
      expect(
        buildLogoutWarningMessage({ mode: 'logout', totalUnsynced: 0, conflictCount: 0 }),
      ).toBe('Sign out of this device?');

      const single = buildLogoutWarningMessage({
        mode: 'logout',
        totalUnsynced: 1,
        conflictCount: 0,
      });
      expect(single).toContain('1 unsynchronized activity');
      expect(single).toContain('will not be deleted');

      const both = buildLogoutWarningMessage({
        mode: 'logoutAll',
        totalUnsynced: 2,
        conflictCount: 1,
      });
      expect(both).toContain('2 unsynchronized activities');
      expect(both).toContain('1 unresolved conflict');
      expect(both).toContain('every active device');
    });

    it('runs server revocation, identity clear, Firebase sign-out, and native Google sign-out even if steps fail', async () => {
      const order: string[] = [];
      const res = await executeLogoutSequence({
        revokeServerSession: async () => {
          order.push('server');
          throw new Error('offline');
        },
        clearIdentityMapping: async () => {
          order.push('identity');
        },
        signOutFirebase: async () => {
          order.push('firebase');
          throw new Error('fb err');
        },
        signOutNativeGoogle: async () => {
          order.push('google');
        },
      });

      expect(order).toEqual(['server', 'identity', 'firebase', 'google']);
      expect(res).toEqual({
        serverRevoked: false,
        identityCleared: true,
        firebaseSignedOut: false,
        nativeGoogleSignedOut: true,
      });
    });

    it('runs native Google sign-out cleanly in success path (logoutAll regression)', async () => {
      const googleSignOut = jest.fn(async () => undefined);
      const res = await executeLogoutSequence({
        revokeServerSession: jest.fn(async () => undefined),
        clearIdentityMapping: jest.fn(async () => undefined),
        signOutFirebase: jest.fn(async () => undefined),
        signOutNativeGoogle: googleSignOut,
      });

      expect(googleSignOut).toHaveBeenCalledTimes(1);
      expect(res.nativeGoogleSignedOut).toBe(true);
      expect(res.serverRevoked).toBe(true);
    });
  });

  describe('Delete Account safety ordering', () => {
    it('preserves local SQLite data and session if backend deletion fails', async () => {
      const purgeLocalData = jest.fn(async () => undefined);
      const clearIdentityMapping = jest.fn(async () => undefined);
      const logoutAuthSession = jest.fn(async () => undefined);

      await expect(
        executeAccountDeletion({
          internalUserId: 'internal-1',
          deleteServerAccount: async () => {
            throw new Error('server down');
          },
          purgeLocalData,
          clearIdentityMapping,
          logoutAuthSession,
        }),
      ).rejects.toThrow('server down');

      expect(purgeLocalData).not.toHaveBeenCalled();
      expect(clearIdentityMapping).not.toHaveBeenCalled();
      expect(logoutAuthSession).not.toHaveBeenCalled();
    });

    it('purges local data strictly after server deletion succeeds and signs out', async () => {
      const order: string[] = [];
      const result = await executeAccountDeletion({
        internalUserId: 'internal-1',
        deleteServerAccount: async () => {
          order.push('delete-server');
        },
        purgeLocalData: async (id) => {
          order.push(`purge-${id}`);
        },
        clearIdentityMapping: async () => {
          order.push('clear-mapping');
        },
        logoutAuthSession: async () => {
          order.push('logout');
        },
      });

      expect(order).toEqual(['delete-server', 'purge-internal-1', 'clear-mapping', 'logout']);
      expect(result).toEqual({ localCleanupAttempted: true, localCleanupSucceeded: true });
    });
  });
});
