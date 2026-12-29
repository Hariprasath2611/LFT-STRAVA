import type { SyncQueueSummary } from '@lft-strava/shared';
import type { ActivityPullSyncService, PullSyncReport } from './activityPullSyncService';
import type { ActivitySyncService, SyncJobOutcome } from './activitySyncService';
import type { SyncQueueRepository } from './syncQueueRepository';

export interface SyncRunReport {
  userId: string;
  ran: boolean;
  offlinePaused: boolean;
  authPaused: boolean;
  syncedCount: number;
  retryWaitCount: number;
  failedCount: number;
  conflictCount: number;
  outcomes: SyncJobOutcome[];
  pullReport?: PullSyncReport | null;
  summary: SyncQueueSummary;
  lastError: string | null;
}

/**
 * Single-flight coordinator guaranteeing at most one active sync pass per app instance
 * and strict ownership matching against the currently authenticated user ID.
 */
export class SyncCoordinator {
  private inflight: Promise<SyncRunReport> | null = null;

  constructor(
    private readonly queueRepo: SyncQueueRepository,
    private readonly syncService: ActivitySyncService,
    private readonly getAuthenticatedUserId: () => string | null,
    private readonly nowMs: () => number = Date.now,
    private readonly pullSyncService?: ActivityPullSyncService,
  ) {}

  isRunning(): boolean {
    return this.inflight !== null;
  }

  async recoverInterruptedUploads(): Promise<number> {
    const userId = this.getAuthenticatedUserId();
    if (!userId) return 0;
    return this.queueRepo.resetInterruptedUploads(userId, new Date(this.nowMs()).toISOString());
  }

  syncNow(): Promise<SyncRunReport> {
    if (this.inflight) {
      return this.inflight;
    }
    this.inflight = this.executePass().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  async retryJob(opUuid: string): Promise<SyncRunReport> {
    const userId = this.getAuthenticatedUserId();
    if (!userId) {
      return {
        userId: '',
        ran: false,
        offlinePaused: false,
        authPaused: true,
        syncedCount: 0,
        retryWaitCount: 0,
        failedCount: 0,
        conflictCount: 0,
        outcomes: [],
        summary: { pending: 0, uploading: 0, retryWait: 0, failed: 0, conflict: 0, totalUnsynced: 0 },
        lastError: 'Sign in required to retry synchronization.',
      };
    }
    await this.queueRepo.resetJobForManualRetry(userId, opUuid, new Date(this.nowMs()).toISOString());
    return this.syncNow();
  }

  private async executePass(): Promise<SyncRunReport> {
    const userId = this.getAuthenticatedUserId();
    if (!userId) {
      return {
        userId: '',
        ran: false,
        offlinePaused: false,
        authPaused: true,
        syncedCount: 0,
        retryWaitCount: 0,
        failedCount: 0,
        conflictCount: 0,
        outcomes: [],
        summary: { pending: 0, uploading: 0, retryWait: 0, failed: 0, conflict: 0, totalUnsynced: 0 },
        lastError: null,
      };
    }

    const nowUtc = new Date(this.nowMs()).toISOString();
    await this.queueRepo.resetInterruptedUploads(userId, nowUtc);
    const jobs = await this.queueRepo.listEligibleOrderedJobs(userId, nowUtc, 25);

    const outcomes: SyncJobOutcome[] = [];
    let offlinePaused = false;
    let authPaused = false;
    let syncedCount = 0;
    let retryWaitCount = 0;
    let failedCount = 0;
    let conflictCount = 0;
    let lastError: string | null = null;

    for (const job of jobs) {
      // Re-verify active account before each job in case user logged out or switched accounts mid-pass.
      if (this.getAuthenticatedUserId() !== userId) {
        authPaused = true;
        break;
      }

      const outcome = await this.syncService.processJob(userId, job);
      outcomes.push(outcome);
      if (outcome.errorMessage) {
        lastError = outcome.errorMessage;
      }

      if (outcome.outcome === 'synced') syncedCount += 1;
      else if (outcome.outcome === 'retry_wait') retryWaitCount += 1;
      else if (outcome.outcome === 'failed') failedCount += 1;
      else if (outcome.outcome === 'conflict') conflictCount += 1;
      else if (outcome.outcome === 'paused_offline') offlinePaused = true;
      else if (outcome.outcome === 'paused_auth') authPaused = true;

      if (outcome.pauseQueue) {
        break;
      }
    }

    let pullReport: PullSyncReport | null = null;
    if (
      this.pullSyncService &&
      !offlinePaused &&
      !authPaused &&
      this.getAuthenticatedUserId() === userId
    ) {
      try {
        pullReport = await this.pullSyncService.pullDeltas(userId, this.getAuthenticatedUserId);
        if (pullReport.authPaused) {
          authPaused = true;
        }
      } catch (err) {
        lastError =
          err instanceof Error ? err.message : 'Unable to refresh remote activity changes.';
      }
    }

    const summary = await this.queueRepo.getSummary(userId);
    return {
      userId,
      ran: true,
      offlinePaused,
      authPaused,
      syncedCount,
      retryWaitCount,
      failedCount,
      conflictCount,
      outcomes,
      pullReport,
      summary,
      lastError,
    };
  }
}
