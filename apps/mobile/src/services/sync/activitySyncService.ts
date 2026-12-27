import { SYNC_LIMITS } from '@lft-strava/shared';
import type { LocalActivityRepository } from '../storage/localActivityRepository';
import type { LocalGpsPointRepository } from '../storage/localGpsPointRepository';
import type { LocalIndoorRepository } from '../storage/localIndoorRepository';
import type { ActivitySyncApi } from './activitySyncApi';
import { classifySyncError } from './syncErrorClassifier';
import {
  buildEnvelopePayload,
  buildGpsBatchPayloads,
  buildGymDetailsPayload,
  buildSwimDetailsPayload,
} from './syncPayloadBuilder';
import type { SyncOutboxJob, SyncQueueRepository } from './syncQueueRepository';
import { computeSyncRetryDecision } from './syncRetryPolicy';

export interface SyncJobOutcome {
  opUuid: string;
  activityId: string;
  outcome: 'synced' | 'retry_wait' | 'paused_offline' | 'paused_auth' | 'failed' | 'conflict' | 'skipped';
  pauseQueue: boolean;
  errorMessage?: string;
}

/**
 * Executes multi-phase idempotent synchronization for a single claimed outbox job:
 *   1. Upload activity envelope -> persist serverId/serverVersion immediately
 *   2. Upload ordered detail payload (GPS batches from cursor, Gym, or Swimming)
 *   3. Mark both queue job & local activity `synced` ONLY after full server confirmation
 */
export class ActivitySyncService {
  constructor(
    private readonly queueRepo: SyncQueueRepository,
    private readonly activityRepo: LocalActivityRepository,
    private readonly gpsRepo: LocalGpsPointRepository,
    private readonly indoorRepo: LocalIndoorRepository,
    private readonly api: ActivitySyncApi,
    private readonly options: {
      nowMs?: () => number;
      random?: () => number;
      gpsBatchSize?: number;
    } = {},
  ) {}

  async processJob(activeUserId: string, job: SyncOutboxJob): Promise<SyncJobOutcome> {
    // Hard cross-account guard: never upload another user's local workout.
    if (job.userId !== activeUserId) {
      return {
        opUuid: job.opUuid,
        activityId: job.entityId,
        outcome: 'skipped',
        pauseQueue: false,
      };
    }

    const nowMs = this.options.nowMs ?? Date.now;
    const nowUtc = () => new Date(nowMs()).toISOString();

    const claimed = await this.queueRepo.claimJob(activeUserId, job.opUuid, nowUtc());
    if (!claimed) {
      return {
        opUuid: job.opUuid,
        activityId: job.entityId,
        outcome: 'skipped',
        pauseQueue: false,
      };
    }

    const activity = await this.activityRepo.getActivityById(activeUserId, claimed.entityId, {
      includeDeleted: false,
    });
    if (!activity || activity.status !== 'completed') {
      await this.queueRepo.markFailure({
        userId: activeUserId,
        opUuid: claimed.opUuid,
        activityId: claimed.entityId,
        nextQueueState: 'failed',
        nextActivityStatus: 'failed',
        errorCategory: 'permanent_validation',
        errorCode: 'ACTIVITY_NOT_SYNCABLE',
        errorMessage: 'Activity is missing or not completed locally.',
        httpStatus: null,
        nextRetryAtUtc: null,
        nowUtc: nowUtc(),
      });
      return {
        opUuid: claimed.opUuid,
        activityId: claimed.entityId,
        outcome: 'failed',
        pauseQueue: false,
        errorMessage: 'Activity is missing or not completed locally.',
      };
    }

    try {
      // Phase 1: Activity Envelope (always idempotent by client_activity_id)
      let serverId = activity.serverId;
      let serverVersion = activity.serverVersion ?? 1;

      if (!serverId || claimed.syncPhase === 'envelope') {
        const envelopeAck = await this.api.uploadEnvelope(buildEnvelopePayload(activity));
        serverId = envelopeAck.serverId;
        serverVersion = envelopeAck.serverVersion;
        await this.queueRepo.saveEnvelopeAck({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: activity.id,
          serverId,
          serverVersion,
          nowUtc: nowUtc(),
        });
      }

      // Phase 2: Sport-specific detail upload
      if (activity.engineType === 'outdoor_gps') {
        const allPoints = await this.gpsRepo.listByActivity(activity.id, { acceptedOnly: true });
        const batchSize = this.options.gpsBatchSize ?? SYNC_LIMITS.MAX_GPS_BATCH_SIZE;
        const batches = buildGpsBatchPayloads(allPoints, claimed.gpsCursorSeq, batchSize);
        for (const batch of batches) {
          await this.api.uploadGpsBatch(serverId, batch.request);
          await this.queueRepo.advanceGpsCursor(
            activeUserId,
            claimed.opUuid,
            batch.endOffset,
            nowUtc(),
          );
        }
      } else if (activity.sportType === 'gym') {
        const exercises = await this.indoorRepo.loadGymWorkoutByActivity(activity.id);
        await this.api.syncGymDetails(serverId, buildGymDetailsPayload(exercises));
      } else {
        const swimSession = await this.indoorRepo.loadSwimSessionByActivity(activity.id);
        const swimPayload = buildSwimDetailsPayload(activity, swimSession);
        if (swimPayload) {
          await this.api.syncSwimDetails(serverId, swimPayload);
        }
      }

      // Phase 3: Final confirmation
      await this.queueRepo.markSynced({
        userId: activeUserId,
        opUuid: claimed.opUuid,
        activityId: activity.id,
        serverId,
        serverVersion,
        nowUtc: nowUtc(),
      });

      return {
        opUuid: claimed.opUuid,
        activityId: activity.id,
        outcome: 'synced',
        pauseQueue: false,
      };
    } catch (error) {
      const classified = classifySyncError(error);

      if (classified.isConflict) {
        await this.queueRepo.markFailure({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: activity.id,
          nextQueueState: 'conflict',
          nextActivityStatus: 'conflict',
          errorCategory: classified.category,
          errorCode: classified.code,
          errorMessage: classified.safeMessage,
          httpStatus: classified.httpStatus,
          nextRetryAtUtc: null,
          nowUtc: nowUtc(),
        });
        return {
          opUuid: claimed.opUuid,
          activityId: activity.id,
          outcome: 'conflict',
          pauseQueue: false,
          errorMessage: classified.safeMessage,
        };
      }

      if (classified.category === 'network_unavailable' || classified.category === 'auth_expired') {
        // Keep pending without consuming retries forever; pause queue until network/auth returns.
        await this.queueRepo.markFailure({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: activity.id,
          nextQueueState: 'pending',
          nextActivityStatus: 'pending',
          errorCategory: classified.category,
          errorCode: classified.code,
          errorMessage: classified.safeMessage,
          httpStatus: classified.httpStatus,
          nextRetryAtUtc: null,
          nowUtc: nowUtc(),
        });
        return {
          opUuid: claimed.opUuid,
          activityId: activity.id,
          outcome: classified.category === 'auth_expired' ? 'paused_auth' : 'paused_offline',
          pauseQueue: true,
          errorMessage: classified.safeMessage,
        };
      }

      const retryDecision = computeSyncRetryDecision({
        attemptCount: claimed.attemptCount,
        maxAttempts: claimed.maxAttempts,
        retryable: classified.retryable,
        retryAfterSeconds: classified.retryAfterSeconds,
        nowMs: nowMs(),
        random: this.options.random,
      });

      if (retryDecision.shouldRetry) {
        await this.queueRepo.markFailure({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: activity.id,
          nextQueueState: 'retry_wait',
          nextActivityStatus: 'pending',
          errorCategory: classified.category,
          errorCode: classified.code,
          errorMessage: classified.safeMessage,
          httpStatus: classified.httpStatus,
          nextRetryAtUtc: retryDecision.nextRetryAtUtc,
          nowUtc: nowUtc(),
        });
        return {
          opUuid: claimed.opUuid,
          activityId: activity.id,
          outcome: 'retry_wait',
          pauseQueue: false,
          errorMessage: classified.safeMessage,
        };
      }

      await this.queueRepo.markFailure({
        userId: activeUserId,
        opUuid: claimed.opUuid,
        activityId: activity.id,
        nextQueueState: 'failed',
        nextActivityStatus: 'failed',
        errorCategory: classified.category,
        errorCode: classified.code,
        errorMessage: classified.safeMessage,
        httpStatus: classified.httpStatus,
        nextRetryAtUtc: null,
        nowUtc: nowUtc(),
      });
      return {
        opUuid: claimed.opUuid,
        activityId: activity.id,
        outcome: 'failed',
        pauseQueue: false,
        errorMessage: classified.safeMessage,
      };
    }
  }
}
