export type FirebaseAuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_IN_USE'
  | 'WEAK_PASSWORD'
  | 'INVALID_EMAIL'
  | 'USER_DISABLED'
  | 'NETWORK_ERROR'
  | 'TOO_MANY_REQUESTS'
  | 'REQUIRES_RECENT_LOGIN'
  | 'PASSWORD_PROVIDER_UNAVAILABLE'
  | 'OAUTH_CANCELLED'
  | 'MISSING_ID_TOKEN'
  | 'PLAY_SERVICES_UNAVAILABLE'
  | 'DEVELOPER_ERROR'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN';

export class FirebaseAuthServiceError extends Error {
  constructor(
    public readonly code: FirebaseAuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FirebaseAuthServiceError';
  }
}

export function mapFirebaseAuthError(error: unknown): FirebaseAuthServiceError {
  if (error instanceof FirebaseAuthServiceError) {
    return error;
  }

  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (rawCode) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new FirebaseAuthServiceError('INVALID_CREDENTIALS', 'Invalid email or password.');
    case 'auth/email-already-in-use':
      return new FirebaseAuthServiceError(
        'EMAIL_IN_USE',
        'An account already exists with this email address.',
      );
    case 'auth/weak-password':
      return new FirebaseAuthServiceError(
        'WEAK_PASSWORD',
        'Choose a stronger password (at least 6 characters).',
      );
    case 'auth/invalid-email':
      return new FirebaseAuthServiceError('INVALID_EMAIL', 'Enter a valid email address.');
    case 'auth/user-disabled':
      return new FirebaseAuthServiceError(
        'USER_DISABLED',
        'This account has been disabled. Contact support if this is unexpected.',
      );
    case 'auth/network-request-failed':
      return new FirebaseAuthServiceError(
        'NETWORK_ERROR',
        'Network error. Check your connection and try again.',
      );
    case 'auth/too-many-requests':
      return new FirebaseAuthServiceError(
        'TOO_MANY_REQUESTS',
        'Too many attempts. Please wait a moment and try again.',
      );
    case 'auth/requires-recent-login':
      return new FirebaseAuthServiceError(
        'REQUIRES_RECENT_LOGIN',
        'Please sign in again before completing this sensitive action.',
      );
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return new FirebaseAuthServiceError('OAUTH_CANCELLED', 'Sign-in was cancelled.');
    case 'auth/account-exists-with-different-credential':
      return new FirebaseAuthServiceError(
        'EMAIL_IN_USE',
        'An account already exists with this email using a different sign-in method.',
      );
    case 'auth/operation-not-allowed':
      return new FirebaseAuthServiceError(
        'PROVIDER_NOT_CONFIGURED',
        'This sign-in provider is not enabled in Firebase Console yet.',
      );
    default:
      return new FirebaseAuthServiceError(
        'UNKNOWN',
        'Authentication failed. Please try again.',
      );
  }
}
