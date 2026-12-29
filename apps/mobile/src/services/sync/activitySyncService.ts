import {
  SYNC_LIMITS,
  compareThreeWayMetadata,
  type ActivityVisibility,
  type ConflictMetadataField,
  type ConflictType,
  type UpdateActivityRequest,
} from '@lft-strava/shared';
import type { ConflictRepository } from '../storage/conflictRepository';
import type { LocalActivityRepository } from '../storage/localActivityRepository';
import type { LocalGpsPointRepository } from '../storage/localGpsPointRepository';
import type { LocalIndoorRepository } from '../storage/localIndoorRepository';
import type { ActivitySyncApi } from './activitySyncApi';
import {
  buildCanonicalConflictSnapshot,
  buildDeletedConflictSnapshot,
  buildLocalConflictSnapshot,
  doesSnapshotMatchLocalActivity,
  isCanonicalActivityResponse,
} from './conflictHelpers';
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
 * Executes ordered, idempotent synchronization for `create`, `update`, and `delete` jobs:
 *   - `create`: envelope -> GPS/Gym/Swimming details -> mark synced (advancing chained unattempted jobs)
 *   - `update`: PATCH with `Idempotency-Key` + `If-Match` preserving explicit `notes: null` & `visibility`
 *   - `delete`: DELETE with `Idempotency-Key` + `If-Match`; `410 ACTIVITY_DELETED` confirms tombstone
 * Never marks failed or ambiguous requests as synced. Never logs tokens or private workout contents.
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
      conflictRepo?: ConflictRepository;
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
      includeDeleted: claimed.opType === 'delete' || claimed.opType === 'update',
    });

    if (claimed.opType === 'create' && (!activity || activity.status !== 'completed')) {
      return this.failPermanently(
        activeUserId,
        claimed,
        'ACTIVITY_NOT_SYNCABLE',
        'Activity is missing or not completed locally.',
        nowUtc(),
      );
    }

    if ((claimed.opType === 'update' || claimed.opType === 'delete') && !activity) {
      return this.failPermanently(
        activeUserId,
        claimed,
        'ACTIVITY_NOT_FOUND',
        'Activity is missing locally.',
        nowUtc(),
      );
    }

    const targetActivity = activity!;

    try {
      if (claimed.opType === 'create') {
        await this.executeCreate(activeUserId, claimed, targetActivity, nowUtc);
      } else if (claimed.opType === 'update') {
        await this.executeUpdate(activeUserId, claimed, targetActivity, nowUtc);
      } else {
        await this.executeDelete(activeUserId, claimed, targetActivity, nowUtc);
      }

      return {
        opUuid: claimed.opUuid,
        activityId: targetActivity.id,
        outcome: 'synced',
        pauseQueue: false,
      };
    } catch (error) {
      const classified = classifySyncError(error, claimed.opType);

      // Delete hitting 410 ACTIVITY_DELETED confirms the server tombstone safely (fixes BUG-01).
      if (claimed.opType === 'delete' && classified.tombstoneConfirmed) {
        if (classified.serverSnapshot) {
          await this.queueRepo.saveServerSnapshot(
            activeUserId,
            claimed.opUuid,
            classified.serverSnapshot,
            nowUtc(),
          );
        }
        const confirmedVersion =
          classified.serverSnapshot &&
          'serverVersion' in classified.serverSnapshot &&
          typeof classified.serverSnapshot.serverVersion === 'number'
            ? classified.serverSnapshot.serverVersion
            : (targetActivity.serverVersion ?? claimed.expectedServerVersion ?? 1);
        const resolvedServerId =
          targetActivity.serverId ??
          (typeof claimed.payload.serverId === 'string' ? claimed.payload.serverId : null) ??
          (classified.serverSnapshot &&
          'serverId' in classified.serverSnapshot &&
          typeof classified.serverSnapshot.serverId === 'string'
            ? classified.serverSnapshot.serverId
            : null);

        if (resolvedServerId) {
          await this.queueRepo.markSynced({
            userId: activeUserId,
            opUuid: claimed.opUuid,
            activityId: targetActivity.id,
            serverId: resolvedServerId,
            serverVersion: confirmedVersion,
            nowUtc: nowUtc(),
          });
          if (
            classified.serverSnapshot &&
            'deletedAtUtc' in classified.serverSnapshot &&
            classified.serverSnapshot.deletedAtUtc
          ) {
            await this.activityRepo
              .markRemoteDeleted(activeUserId, targetActivity.id, {
                deletedAtUtc: classified.serverSnapshot.deletedAtUtc,
                serverVersion: confirmedVersion,
                syncedAtUtc: nowUtc(),
              })
              .catch(() => undefined);
          }
          return {
            opUuid: claimed.opUuid,
            activityId: targetActivity.id,
            outcome: 'synced',
            pauseQueue: false,
          };
        }
      }

      if (classified.isConflict) {
        if (classified.serverSnapshot) {
          await this.queueRepo.saveServerSnapshot(
            activeUserId,
            claimed.opUuid,
            classified.serverSnapshot,
            nowUtc(),
          );
        }

        const handledConflict = await this.handleDurableConflict(
          activeUserId,
          claimed,
          targetActivity,
          classified,
          nowUtc(),
        );
        if (handledConflict === 'auto_resolved') {
          return {
            opUuid: claimed.opUuid,
            activityId: targetActivity.id,
            outcome: 'synced',
            pauseQueue: false,
          };
        }

        await this.queueRepo.markFailure({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: targetActivity.id,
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
          activityId: targetActivity.id,
          outcome: 'conflict',
          pauseQueue: false,
          errorMessage: classified.safeMessage,
        };
      }

      if (classified.category === 'network_unavailable' || classified.category === 'auth_expired') {
        // Keep pending without exhausting retries; pause queue until network/auth returns.
        await this.queueRepo.markFailure({
          userId: activeUserId,
          opUuid: claimed.opUuid,
          activityId: targetActivity.id,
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
          activityId: targetActivity.id,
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
          activityId: targetActivity.id,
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
          activityId: targetActivity.id,
          outcome: 'retry_wait',
          pauseQueue: false,
          errorMessage: classified.safeMessage,
        };
      }

      await this.queueRepo.markFailure({
        userId: activeUserId,
        opUuid: claimed.opUuid,
        activityId: targetActivity.id,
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
        activityId: targetActivity.id,
        outcome: 'failed',
        pauseQueue: false,
        errorMessage: classified.safeMessage,
      };
    }
  }

  private async executeCreate(
    activeUserId: string,
    claimed: SyncOutboxJob,
    activity: NonNullable<Awaited<ReturnType<LocalActivityRepository['getActivityById']>>>,
    nowUtc: () => string,
  ): Promise<void> {
    // Phase 1: Activity Envelope (always idempotent by client_activity_id + Idempotency-Key)
    let serverId = activity.serverId;
    let serverVersion = activity.serverVersion ?? 1;
    let envelopeAckUpdatedAt: string | null = null;
    const sentEnvelope = buildEnvelopePayload(activity);

    if (!serverId || claimed.syncPhase === 'envelope') {
      const envelopeAck = await this.api.uploadEnvelope(sentEnvelope, claimed.opUuid);
      serverId = envelopeAck.serverId;
      serverVersion = envelopeAck.serverVersion;
      envelopeAckUpdatedAt = envelopeAck.updatedAtUtc;
      await this.queueRepo.saveEnvelopeAck({
        userId: activeUserId,
        opUuid: claimed.opUuid,
        activityId: activity.id,
        serverId,
        serverVersion,
        nowUtc: nowUtc(),
      });
    }

    // Phase 2: Sport-specific detail upload (parent marked synced only after all details succeed)
    if (activity.engineType === 'outdoor_gps') {
      const allPoints = await this.gpsRepo.listByActivity(activity.id, { acceptedOnly: true });
      const batchSize = this.options.gpsBatchSize ?? SYNC_LIMITS.MAX_GPS_BATCH_SIZE;
      const batches = buildGpsBatchPayloads(allPoints, claimed.gpsCursorSeq, batchSize);
      for (const batch of batches) {
        await this.api.uploadGpsBatch(serverId, batch.request, claimed.opUuid);
        await this.queueRepo.advanceGpsCursor(
          activeUserId,
          claimed.opUuid,
          batch.endOffset,
          nowUtc(),
        );
      }
    } else if (activity.sportType === 'gym') {
      const exercises = await this.indoorRepo.loadGymWorkoutByActivity(activity.id);
      await this.api.syncGymDetails(serverId, buildGymDetailsPayload(exercises), claimed.opUuid);
    } else {
      const swimSession = await this.indoorRepo.loadSwimSessionByActivity(activity.id);
      const swimPayload = buildSwimDetailsPayload(activity, swimSession);
      if (swimPayload) {
        await this.api.syncSwimDetails(serverId, swimPayload, claimed.opUuid);
      }
    }

    // Phase 3: Final confirmation (keeps activity pending if later update/delete jobs are queued)
    const syncedAtUtc = nowUtc();
    await this.queueRepo.markSynced({
      userId: activeUserId,
      opUuid: claimed.opUuid,
      activityId: activity.id,
      serverId,
      serverVersion,
      nowUtc: syncedAtUtc,
    });
    // Persist canonical base server snapshot only if `recordServerSyncAcknowledgement` exists
    // (safe compatibility with lightweight unit-test stubs).
    if (
      envelopeAckUpdatedAt &&
      typeof this.activityRepo.recordServerSyncAcknowledgement === 'function'
    ) {
      await this.activityRepo
        .recordServerSyncAcknowledgement(activeUserId, activity.id, {
          snapshot: {
            serverId,
            clientActivityId: activity.clientActivityId,
            sportType: activity.sportType,
            engineType: activity.engineType,
            title: sentEnvelope.title,
            notes: sentEnvelope.notes ?? null,
            visibility: sentEnvelope.visibility ?? activity.visibility,
            version: serverVersion,
            updatedAtUtc: envelopeAckUpdatedAt,
            deleted: false,
            deletedAtUtc: null,
          },
          syncedAtUtc,
        })
        .catch(() => undefined);
    }
  }

  private async executeUpdate(
    activeUserId: string,
    claimed: SyncOutboxJob,
    activity: NonNullable<Awaited<ReturnType<LocalActivityRepository['getActivityById']>>>,
    nowUtc: () => string,
  ): Promise<void> {
    // Fallback to claimed.payload.serverId when local row lacks serverId (fixes BUG-12).
    const serverId =
      activity.serverId ??
      (typeof claimed.payload.serverId === 'string' ? claimed.payload.serverId : null);
    if (!serverId) {
      throw new Error('Cannot sync update without a verified serverId.');
    }
    const expectedVersion = claimed.expectedServerVersion ?? activity.serverVersion;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new Error('Cannot sync update without a valid expectedServerVersion.');
    }

    const request: UpdateActivityRequest = { expectedVersion };
    if (Object.prototype.hasOwnProperty.call(claimed.payload, 'title') && typeof claimed.payload.title === 'string') {
      request.title = claimed.payload.title;
    }
    if (Object.prototype.hasOwnProperty.call(claimed.payload, 'notes')) {
      // Preserve explicit `null` so server clears notes.
      request.notes =
        claimed.payload.notes === null ? null : String(claimed.payload.notes ?? '');
    }
    if (
      Object.prototype.hasOwnProperty.call(claimed.payload, 'visibility') &&
      typeof claimed.payload.visibility === 'string'
    ) {
      request.visibility = claimed.payload.visibility as ActivityVisibility;
    }

    const ack = await this.api.updateActivity(serverId, request, claimed.opUuid);
    if (
      ack.serverId !== serverId ||
      typeof ack.serverVersion !== 'number' ||
      !Number.isInteger(ack.serverVersion) ||
      ack.serverVersion < 1
    ) {
      throw new Error('Server returned an invalid update acknowledgement.');
    }

    const syncedAtUtc = nowUtc();
    await this.queueRepo.markSynced({
      userId: activeUserId,
      opUuid: claimed.opUuid,
      activityId: activity.id,
      serverId: ack.serverId,
      serverVersion: ack.serverVersion,
      nowUtc: syncedAtUtc,
    });
    if (typeof this.activityRepo.recordServerSyncAcknowledgement === 'function') {
      await this.activityRepo
        .recordServerSyncAcknowledgement(activeUserId, activity.id, {
          snapshot: {
            serverId: ack.serverId,
            clientActivityId: ack.clientActivityId,
            sportType: activity.sportType,
            engineType: activity.engineType,
            title: ack.title,
            notes: ack.notes,
            visibility: ack.visibility,
            version: ack.serverVersion,
            updatedAtUtc: ack.updatedAtUtc,
            deleted: false,
            deletedAtUtc: null,
          },
          syncedAtUtc,
        })
        .catch(() => undefined);
    }
  }

  private async executeDelete(
    activeUserId: string,
    claimed: SyncOutboxJob,
    activity: NonNullable<Awaited<ReturnType<LocalActivityRepository['getActivityById']>>>,
    nowUtc: () => string,
  ): Promise<void> {
    const serverId =
      activity.serverId ??
      (typeof claimed.payload.serverId === 'string' ? claimed.payload.serverId : null);
    if (!serverId) {
      throw new Error('Cannot sync delete without a verified serverId.');
    }
    const expectedVersion = claimed.expectedServerVersion ?? activity.serverVersion;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new Error('Cannot sync delete without a valid expectedServerVersion.');
    }

    const ack = await this.api.deleteActivity(serverId, expectedVersion, claimed.opUuid);
    if (
      ack.serverId !== serverId ||
      typeof ack.serverVersion !== 'number' ||
      !ack.deletedAtUtc
    ) {
      throw new Error('Server returned an invalid delete acknowledgement.');
    }

    await this.queueRepo.markSynced({
      userId: activeUserId,
      opUuid: claimed.opUuid,
      activityId: activity.id,
      serverId: ack.serverId,
      serverVersion: ack.serverVersion,
      nowUtc: nowUtc(),
    });
  }

  private async handleDurableConflict(
    activeUserId: string,
    claimed: SyncOutboxJob,
    activity: NonNullable<Awaited<ReturnType<LocalActivityRepository['getActivityById']>>>,
    classified: ReturnType<typeof classifySyncError>,
    nowUtc: string,
  ): Promise<'auto_resolved' | 'conflict_opened'> {
    const conflictRepo = this.options.conflictRepo;
    if (!conflictRepo) {
      return 'conflict_opened';
    }

    const localSnapshot = buildLocalConflictSnapshot(activity);
    const payloadServerId =
      typeof claimed.payload.serverId === 'string' ? claimed.payload.serverId : null;

    let conflictType: ConflictType = 'version_conflict';
    let serverSnapshot = null;
    let conflictingFields: ConflictMetadataField[] = [];
    let proposedMerge = null;

    if (classified.category === 'idempotency_conflict') {
      conflictType = 'idempotency_conflict';
    } else if (classified.category === 'activity_deleted') {
      conflictType =
        claimed.opType === 'update' ? 'remote_deletion_with_local_changes' : 'activity_deleted';
      if (
        classified.serverSnapshot &&
        'deletedAtUtc' in classified.serverSnapshot &&
        typeof classified.serverSnapshot.deletedAtUtc === 'string'
      ) {
        serverSnapshot = buildDeletedConflictSnapshot(
          activity,
          {
            deletedAtUtc: classified.serverSnapshot.deletedAtUtc,
            serverVersion:
              'serverVersion' in classified.serverSnapshot
                ? classified.serverSnapshot.serverVersion
                : 'version' in classified.serverSnapshot
                  ? classified.serverSnapshot.version
                  : undefined,
            serverId:
              'serverId' in classified.serverSnapshot
                ? classified.serverSnapshot.serverId
                : undefined,
            clientActivityId:
              'clientActivityId' in classified.serverSnapshot
                ? classified.serverSnapshot.clientActivityId
                : undefined,
          },
          payloadServerId,
        );
      }
    } else if (isCanonicalActivityResponse(classified.serverSnapshot)) {
      const candidate = buildCanonicalConflictSnapshot(classified.serverSnapshot);
      if (!doesSnapshotMatchLocalActivity(activity, candidate)) {
        conflictType = 'idempotency_conflict';
      } else {
        serverSnapshot = candidate;
        if (claimed.opType === 'update') {
          const merge = compareThreeWayMetadata({
            base: activity.baseServerSnapshot
              ? {
                  title: activity.baseServerSnapshot.title,
                  notes: activity.baseServerSnapshot.notes,
                  visibility: activity.baseServerSnapshot.visibility,
                }
              : null,
            local: {
              title: activity.title,
              notes: activity.notes,
              visibility: activity.visibility,
            },
            server: {
              title: candidate.title,
              notes: candidate.notes,
              visibility: candidate.visibility,
            },
            localDeleted: activity.deletedAtUtc !== null,
            remoteDeleted: candidate.deleted,
          });

          if (merge.canAutoMerge && (merge.reason === 'no_changes' || merge.reason === 'converged')) {
            // Identical desired state -> auto-resolve cleanly without disturbing the user.
            await this.queueRepo.markSynced({
              userId: activeUserId,
              opUuid: claimed.opUuid,
              activityId: activity.id,
              serverId: candidate.serverId!,
              serverVersion: candidate.version!,
              nowUtc,
            });
            if (typeof this.activityRepo.recordServerSyncAcknowledgement === 'function') {
              await this.activityRepo.recordServerSyncAcknowledgement(activeUserId, activity.id, {
                snapshot: candidate,
                syncedAtUtc: nowUtc,
              });
            }
            return 'auto_resolved';
          }

          conflictingFields = merge.overlappingFields;
          proposedMerge = merge.canAutoMerge ? merge.proposedMerge : null;
        }
      }
    }

    const existing = await conflictRepo.getOpenConflictForActivity(activeUserId, activity.id);
    if (existing) {
      const sameState =
        existing.conflictType === conflictType &&
        existing.serverSnapshot?.version === serverSnapshot?.version &&
        existing.serverSnapshot?.deletedAtUtc === serverSnapshot?.deletedAtUtc &&
        existing.localSnapshot.title === localSnapshot.title &&
        existing.localSnapshot.notes === localSnapshot.notes &&
        existing.localSnapshot.visibility === localSnapshot.visibility;
      if (sameState) {
        return 'conflict_opened';
      }
      await conflictRepo.markDismissed(activeUserId, existing.id, { dismissedAtUtc: nowUtc });
    }
    await conflictRepo.createConflict({
      userId: activeUserId,
      activityId: activity.id,
      opUuid: claimed.opUuid,
      conflictType,
      baseSnapshot: activity.baseServerSnapshot ?? null,
      localSnapshot,
      serverSnapshot,
      conflictingFields,
      proposedMerge,
      nowUtc,
    });
    return 'conflict_opened';
  }

  private async failPermanently(
    activeUserId: string,
    claimed: SyncOutboxJob,
    errorCode: string,
    errorMessage: string,
    nowUtc: string,
  ): Promise<SyncJobOutcome> {
    await this.queueRepo.markFailure({
      userId: activeUserId,
      opUuid: claimed.opUuid,
      activityId: claimed.entityId,
      nextQueueState: 'failed',
      nextActivityStatus: 'failed',
      errorCategory: 'permanent_validation',
      errorCode,
      errorMessage,
      httpStatus: null,
      nextRetryAtUtc: null,
      nowUtc,
    });
    return {
      opUuid: claimed.opUuid,
      activityId: claimed.entityId,
      outcome: 'failed',
      pauseQueue: false,
      errorMessage,
    };
  }
}
