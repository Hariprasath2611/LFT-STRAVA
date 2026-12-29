export interface ExecuteLogoutSequenceParams {
  revokeServerSession: () => Promise<unknown>;
  clearIdentityMapping: () => Promise<void>;
  signOutFirebase: () => Promise<void>;
  signOutNativeGoogle?: () => Promise<void>;
}

/**
 * Shared logout sequence for both `logout()` and `logoutAll()`.
 * Ensures server revocation, cached identity clearing, Firebase sign-out,
 * and native Google sign-out all run best-effort without letting a single
 * failure skip subsequent cleanup steps.
 *
 * NEVER deletes local SQLite activity records.
 */
export async function executeLogoutSequence(
  params: ExecuteLogoutSequenceParams,
): Promise<{
  serverRevoked: boolean;
  identityCleared: boolean;
  firebaseSignedOut: boolean;
  nativeGoogleSignedOut: boolean;
}> {
  let serverRevoked = false;
  let identityCleared = false;
  let firebaseSignedOut = false;
  let nativeGoogleSignedOut = false;

  try {
    await params.revokeServerSession();
    serverRevoked = true;
  } catch {
    // Non-fatal offline/network error; continue local sign-out cleanly.
  }

  try {
    await params.clearIdentityMapping();
    identityCleared = true;
  } catch {
    // Continue sign-out even if SecureStore clear fails.
  }

  try {
    await params.signOutFirebase();
    firebaseSignedOut = true;
  } catch {
    // Continue native Google sign-out to prevent mismatched auth state.
  }

  if (params.signOutNativeGoogle) {
    try {
      await params.signOutNativeGoogle();
      nativeGoogleSignedOut = true;
    } catch {
      // Non-fatal; Firebase & local auth state are cleared.
    }
  }

  return {
    serverRevoked,
    identityCleared,
    firebaseSignedOut,
    nativeGoogleSignedOut,
  };
}

export interface PasswordChangeValidationResult {
  valid: boolean;
  fieldErrors: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };
}

export function validatePasswordChangeInput(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): PasswordChangeValidationResult {
  const fieldErrors: PasswordChangeValidationResult['fieldErrors'] = {};

  if (!currentPassword) {
    fieldErrors.currentPassword = 'Enter your current password.';
  }
  if (!newPassword) {
    fieldErrors.newPassword = 'Enter a new password.';
  } else if (newPassword.length < 6) {
    fieldErrors.newPassword = 'Use at least 6 characters.';
  } else if (currentPassword && newPassword === currentPassword) {
    fieldErrors.newPassword = 'Choose a password different from your current password.';
  }
  if (!confirmPassword) {
    fieldErrors.confirmPassword = 'Confirm your new password.';
  } else if (newPassword && confirmPassword !== newPassword) {
    fieldErrors.confirmPassword = 'New passwords do not match.';
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

export function buildLogoutWarningMessage(params: {
  mode: 'logout' | 'logoutAll';
  totalUnsynced: number;
  conflictCount: number;
}): string {
  const base =
    params.mode === 'logoutAll'
      ? 'Sign out of every active device on your account?'
      : 'Sign out of this device?';

  if (params.totalUnsynced <= 0 && params.conflictCount <= 0) {
    return base;
  }

  const parts: string[] = [];
  if (params.totalUnsynced > 0) {
    parts.push(
      `${params.totalUnsynced} unsynchronized ${params.totalUnsynced === 1 ? 'activity' : 'activities'}`,
    );
  }
  if (params.conflictCount > 0) {
    parts.push(
      `${params.conflictCount} unresolved ${params.conflictCount === 1 ? 'conflict' : 'conflicts'}`,
    );
  }

  return `You have ${parts.join(' and ')} on this device. Your local workouts will remain saved and will not be deleted, but synchronization will pause until you sign back into this account.\n\n${base}`;
}
