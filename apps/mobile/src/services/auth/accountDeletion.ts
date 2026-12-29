import { logger } from '../logger';

export interface ExecuteAccountDeletionParams {
  internalUserId: string | null;
  deleteServerAccount: () => Promise<unknown>;
  purgeLocalData: (internalUserId: string) => Promise<void>;
  clearIdentityMapping: () => Promise<void>;
  logoutAuthSession: () => Promise<void>;
}

/**
 * Executes account deletion in strict safety order:
 * 1. Delete the account on the backend FIRST. If this fails, propagate immediately
 *    and NEVER purge local SQLite data or clear the active session.
 * 2. Only after server deletion succeeds, purge strictly that user's local SQLite rows.
 *    A local cleanup error is logged safely so the already-deleted server account
 *    does not remain authenticated on the client.
 * 3. Clear cached identity mapping and sign out of Firebase Auth.
 */
export async function executeAccountDeletion(
  params: ExecuteAccountDeletionParams,
): Promise<{ localCleanupAttempted: boolean; localCleanupSucceeded: boolean }> {
  await params.deleteServerAccount();

  let localCleanupAttempted = false;
  let localCleanupSucceeded = false;

  if (params.internalUserId) {
    localCleanupAttempted = true;
    try {
      await params.purgeLocalData(params.internalUserId);
      localCleanupSucceeded = true;
    } catch (cleanupErr) {
      logger.warn('Failed to purge local data after server account deletion', {
        error: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
      });
    }
  }

  await params.clearIdentityMapping().catch(() => undefined);
  await params.logoutAuthSession().catch(() => undefined);

  return { localCleanupAttempted, localCleanupSucceeded };
}
