import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  ALL_ACTIVITIES,
  type ActivitySyncStatusResponse,
  type SyncActivityAckResponse,
  type SyncActivityEnvelopeRequest,
  type SyncDetailsAckResponse,
  type SyncGpsBatchRequest,
  type SyncGpsBatchResponse,
  type SyncGymDetailsRequest,
  type SyncSwimDetailsRequest,
} from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import { ApiClientError } from '../src/services/api/authApi';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { ActivitySyncApi } from '../src/services/sync/activitySyncApi';
import { ActivitySyncService } from '../src/services/sync/activitySyncService';
import { SyncCoordinator } from '../src/services/sync/syncCoordinator';
import { classifySyncError } from '../src/services/sync/syncErrorClassifier';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { computeSyncRetryDecision } from '../src/services/sync/syncRetryPolicy';
import { resolveSyncDisplayInfo } from '../src/services/sync/syncStatusManager';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

class FakeSyncApi extends ActivitySyncApi {
  envelopeCalls: SyncActivityEnvelopeRequest[] = [];
  gpsBatchCalls: Array<{ serverId: string; payload: SyncGpsBatchRequest }> = [];
  gymCalls: Array<{ serverId: string; payload: SyncGymDetailsRequest }> = [];
  swimCalls: Array<{ serverId: string; payload: SyncSwimDetailsRequest }> = [];
  onEnvelope?: (payload: SyncActivityEnvelopeRequest) => Promise<SyncActivityAckResponse>;
  onGpsBatch?: (serverId: string, payload: SyncGpsBatchRequest) => Promise<SyncGpsBatchResponse>;
  onGym?: (serverId: string, payload: SyncGymDetailsRequest) => Promise<SyncDetailsAckResponse>;
  onSwim?: (serverId: string, payload: SyncSwimDetailsRequest) => Promise<SyncDetailsAckResponse>;
  private readonly serverIds = new Map<string, string>();
  private counter = 0;

  constructor() {
    super({ authenticatedRequest: async () => { throw new Error('unused'); } });
  }

  override async uploadEnvelope(
    payload: SyncActivityEnvelopeRequest,
  ): Promise<SyncActivityAckResponse> {
    this.envelopeCalls.push(payload);
    if (this.onEnvelope) return this.onEnvelope(payload);
    let serverId = this.serverIds.get(payload.clientActivityId);
    const deduplicated = Boolean(serverId);
    if (!serverId) {
      this.counter += 1;
      serverId = `00000000-0000-4000-8000-${String(this.counter).padStart(12, '0')}`;
      this.serverIds.set(payload.clientActivityId, serverId);
    }
    return {
      serverId,
      clientActivityId: payload.clientActivityId,
      sportType: payload.sportType,
      engineType: payload.engineType,
      serverVersion: 1,
      processingStatus: 'uploading',
      deduplicated,
      gpsSyncedPointCount: 0,
      updatedAtUtc: new Date().toISOString(),
    };
  }

  override async uploadGpsBatch(
    serverId: string,
    payload: SyncGpsBatchRequest,
  ): Promise<SyncGpsBatchResponse> {
    this.gpsBatchCalls.push({ serverId, payload });
    if (this.onGpsBatch) return this.onGpsBatch(serverId, payload);
    return {
      activityId: serverId,
      receivedCount: payload.points.length,
      insertedCount: payload.points.length,
      duplicateCount: 0,
      totalSyncedPoints: payload.points.length,
      rawLengthMeters: 1000,
      processingStatus: payload.isFinalBatch ? 'ready' : 'uploading',
    };
  }

  override async syncGymDetails(
    serverId: string,
    payload: SyncGymDetailsRequest,
  ): Promise<SyncDetailsAckResponse> {
    this.gymCalls.push({ serverId, payload });
    if (this.onGym) return this.onGym(serverId, payload);
    return {
      activityId: serverId,
      sportType: 'gym',
      processingStatus: 'ready',
      persistedCount: payload.exercises.length,
      updatedAtUtc: new Date().toISOString(),
    };
  }

  override async syncSwimDetails(
    serverId: string,
    payload: SyncSwimDetailsRequest,
  ): Promise<SyncDetailsAckResponse> {
    this.swimCalls.push({ serverId, payload });
    if (this.onSwim) return this.onSwim(serverId, payload);
    return {
      activityId: serverId,
      sportType: 'swimming',
      processingStatus: 'ready',
      persistedCount: payload.laps.length,
      updatedAtUtc: new Date().toISOString(),
    };
  }

  override async getSyncStatus(): Promise<ActivitySyncStatusResponse> {
    throw new Error('not used');
  }
}

describe('Mobile sync error classification, retry policy & display states', () => {
  it('classifies transient, auth, rate limit, conflict, and validation errors safely', () => {
    expect(classifySyncError(new ApiClientError(0, 'NETWORK_ERROR', 'offline'))).toMatchObject({
      category: 'network_unavailable',
      retryable: true,
      pauseQueue: true,
    });
    expect(classifySyncError(new ApiClientError(408, 'REQUEST_TIMEOUT', 'timeout'))).toMatchObject({
      category: 'timeout',
      retryable: true,
    });
    expect(classifySyncError(new ApiClientError(401, 'UNAUTHORIZED', 'expired'))).toMatchObject({
      category: 'auth_expired',
      pauseQueue: true,
    });
    expect(classifySyncError(new ApiClientError(403, 'FORBIDDEN', 'denied'))).toMatchObject({
      category: 'authorization_denied',
      retryable: false,
    });
    expect(
      classifySyncError(new ApiClientError(429, 'RATE_LIMITED', 'busy', undefined, 90)),
    ).toMatchObject({
      category: 'rate_limited',
      retryable: true,
      retryAfterSeconds: 90,
    });
    expect(classifySyncError(new ApiClientError(409, 'IDEMPOTENCY_CONFLICT', 'dup'))).toMatchObject({
      category: 'idempotency_conflict',
      isConflict: true,
      retryable: false,
    });
    expect(classifySyncError(new ApiClientError(400, 'BAD_REQUEST', 'bad'))).toMatchObject({
      category: 'permanent_validation',
      retryable: false,
    });
  });

  it('computes exponential backoff with jitter and honors Retry-After', () => {
    const first = computeSyncRetryDecision({
      attemptCount: 1,
      retryable: true,
      nowMs: 0,
      random: () => 0.5, // jitterFactor 1.0 -> exact base 5s
    });
    expect(first.shouldRetry).toBe(true);
    expect(first.delaySeconds).toBe(5);

    const rateLimited = computeSyncRetryDecision({
      attemptCount: 1,
      retryable: true,
      retryAfterSeconds: 60,
      nowMs: 0,
      random: () => 0.5,
    });
    expect(rateLimited.delaySeconds).toBe(60);

    const exhausted = computeSyncRetryDecision({
      attemptCount: 8,
      maxAttempts: 8,
      retryable: true,
      nowMs: 0,
    });
    expect(exhausted.shouldRetry).toBe(false);
    expect(exhausted.nextRetryAtUtc).toBeNull();
  });

  it('maps queue and activity sync states to honest UI display labels', () => {
    expect(resolveSyncDisplayInfo({ activitySyncStatus: 'pending', queueState: 'retry_wait' })).toMatchObject({
      state: 'retry_wait',
      label: 'Retry scheduled',
      canRetry: true,
    });
    expect(resolveSyncDisplayInfo({ activitySyncStatus: 'uploading', queueState: 'uploading' })).toMatchObject({
      state: 'syncing',
      label: 'Syncing',
      canRetry: false,
    });
    expect(resolveSyncDisplayInfo({ activitySyncStatus: 'synced', queueState: 'synced' })).toMatchObject({
      state: 'synced',
      label: 'Synced',
      canRetry: false,
    });
    expect(resolveSyncDisplayInfo({ activitySyncStatus: 'failed', queueState: 'failed' })).toMatchObject({
      state: 'failed',
      label: 'Sync failed',
      canRetry: true,
    });
  });
});

describe('SyncCoordinator + real Node SQLite v5 outbox', () => {
  it('syncs all 6 activity types, preserves gym lb/swim yd units, excludes rejected GPS points, and prevents duplicates', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);

    const actRepo = new LocalActivityRepository(db);
    const gpsRepo = new LocalGpsPointRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    const queueRepo = new SyncQueueRepository(db);
    const api = new FakeSyncApi();

    let activeUser: string | null = 'user-a';
    const service = new ActivitySyncService(queueRepo, actRepo, gpsRepo, indoorRepo, api, {
      gpsBatchSize: 2,
      nowMs: () => Date.parse('2026-12-27T01:00:00.000Z'),
      random: () => 0.5,
    });
    const coordinator = new SyncCoordinator(queueRepo, service, () => activeUser);

    try {
      for (const sport of ALL_ACTIVITIES) {
        const created = await actRepo.createActivity({
          userId: 'user-a',
          clientActivityId: `00000000-0000-4000-9000-${sport.padEnd(12, '0').slice(0, 12)}`,
          sportType: sport,
          title: `Offline ${sport}`,
          startedAtUtc: '2026-12-27T00:00:00.000Z',
        });
        await actRepo.transitionStatus('user-a', created.id, 'in_progress', created.version);
        await actRepo.completeActivity('user-a', created.id, {
          expectedVersion: created.version + 1,
          endedAtUtc: '2026-12-27T00:30:00.000Z',
          durationSeconds: 1800,
          distanceMeters: sport === 'gym' ? 0 : 5000,
          metadata:
            sport === 'swimming'
              ? { poolLengthValue: 25, poolLengthUnit: 'yd', lapCount: 2 }
              : undefined,
        });

        if (sport === 'running') {
          await gpsRepo.insertBatch([
            {
              pointId: 'r-1',
              sessionUuid: 's-r',
              activityId: created.id,
              segmentIndex: 0,
              sequenceNo: 1,
              latitude: 12.9716,
              longitude: 77.5946,
              altitudeMeters: 900,
              horizontalAccuracyMeters: 6,
              verticalAccuracyMeters: null,
              speedMps: 3,
              headingDeg: 0,
              recordedAtUtc: '2026-12-27T00:01:00.000Z',
              isMocked: false,
              gapAfter: false,
              accepted: true,
              rejectionReason: null,
            },
            {
              pointId: 'r-rej',
              sessionUuid: 's-r',
              activityId: created.id,
              segmentIndex: 0,
              sequenceNo: 2,
              latitude: 12.9999,
              longitude: 77.9999,
              altitudeMeters: null,
              horizontalAccuracyMeters: 120,
              verticalAccuracyMeters: null,
              speedMps: null,
              headingDeg: null,
              recordedAtUtc: '2026-12-27T00:01:05.000Z',
              isMocked: false,
              gapAfter: false,
              accepted: false,
              rejectionReason: 'poor_accuracy',
            },
            {
              pointId: 'r-2',
              sessionUuid: 's-r',
              activityId: created.id,
              segmentIndex: 0,
              sequenceNo: 3,
              latitude: 12.9736,
              longitude: 77.5946,
              altitudeMeters: 905,
              horizontalAccuracyMeters: 7,
              verticalAccuracyMeters: null,
              speedMps: 3,
              headingDeg: 0,
              recordedAtUtc: '2026-12-27T00:02:00.000Z',
              isMocked: false,
              gapAfter: false,
              accepted: true,
              rejectionReason: null,
            },
            {
              pointId: 'r-3',
              sessionUuid: 's-r',
              activityId: created.id,
              segmentIndex: 0,
              sequenceNo: 4,
              latitude: 12.9756,
              longitude: 77.5946,
              altitudeMeters: 910,
              horizontalAccuracyMeters: 8,
              verticalAccuracyMeters: null,
              speedMps: 3,
              headingDeg: 0,
              recordedAtUtc: '2026-12-27T00:03:00.000Z',
              isMocked: false,
              gapAfter: false,
              accepted: true,
              rejectionReason: null,
            },
          ]);
        } else if (sport === 'gym') {
          await indoorRepo.replaceGymWorkout('s-g', created.id, [
            {
              id: 'ex-1',
              exerciseCatalogId: 'bench-press',
              exerciseName: 'Bench Press',
              category: 'Chest',
              exerciseOrder: 1,
              restSeconds: 90,
              notes: 'Warmup',
              sets: [
                {
                  id: 'set-1',
                  setOrder: 1,
                  reps: 8,
                  weightKg: 61.235,
                  weightUnit: 'lb',
                  isBodyweight: false,
                  completed: true,
                  notes: null,
                  recordedAtUtc: '2026-12-27T00:10:00.000Z',
                },
                {
                  id: 'set-2',
                  setOrder: 2,
                  reps: 5,
                  weightKg: 61.235,
                  weightUnit: 'lb',
                  isBodyweight: false,
                  completed: false,
                  notes: null,
                  recordedAtUtc: '2026-12-27T00:12:00.000Z',
                },
              ],
            },
          ]);
        } else if (sport === 'swimming') {
          await indoorRepo.upsertSwimSession('s-s', created.id, 25, 'yd');
          await indoorRepo.appendSwimLap('s-s', created.id, {
            id: 'lap-1',
            lapNumber: 1,
            lapDurationSeconds: 28,
            recordedAtUtc: '2026-12-27T00:01:00.000Z',
          });
          await indoorRepo.appendSwimLap('s-s', created.id, {
            id: 'lap-2',
            lapNumber: 2,
            lapDurationSeconds: 30,
            recordedAtUtc: '2026-12-27T00:02:00.000Z',
          });
        }
      }

      // Single-flight concurrent trigger executes only one pass (6 envelope calls, never 12)
      const [r1, r2] = await Promise.all([coordinator.syncNow(), coordinator.syncNow()]);
      expect(r1).toBe(r2);
      expect(r1.syncedCount).toBe(6);
      expect(r1.summary.totalUnsynced).toBe(0);
      expect(api.envelopeCalls).toHaveLength(6);

      // Running uploaded 3 accepted points in 2 batches (2 + 1); rejected point excluded
      const uploadedPointIds = api.gpsBatchCalls.flatMap((c) => c.payload.points.map((p) => p.pointId));
      expect(uploadedPointIds).toEqual(['r-1', 'r-2', 'r-3']);
      expect(uploadedPointIds).not.toContain('r-rej');

      // Gym preserved lb unit & incomplete set flag
      expect(api.gymCalls[0]?.payload.exercises[0]?.sets[0]?.weightUnit).toBe('lb');
      expect(api.gymCalls[0]?.payload.exercises[0]?.sets[1]?.completed).toBe(false);

      // Swimming preserved yd unit & ordered laps
      expect(api.swimCalls[0]?.payload.poolLengthUnit).toBe('yd');
      expect(api.swimCalls[0]?.payload.laps.map((l) => l.lapNumber)).toEqual([1, 2]);

      // Account-switching guard: user-b NEVER sees or uploads user-a's data
      const bAct = await actRepo.createActivity({
        userId: 'user-a',
        clientActivityId: '00000000-0000-4000-9000-aaaaaaaaaaaa',
        sportType: 'walking',
        title: 'User A Private Walk',
        startedAtUtc: '2026-12-27T02:00:00.000Z',
      });
      await actRepo.transitionStatus('user-a', bAct.id, 'in_progress', bAct.version);
      await actRepo.completeActivity('user-a', bAct.id, {
        expectedVersion: bAct.version + 1,
        endedAtUtc: '2026-12-27T02:20:00.000Z',
        durationSeconds: 1200,
        distanceMeters: 1500,
      });

      activeUser = 'user-b';
      const bReport = await coordinator.syncNow();
      expect(bReport.syncedCount).toBe(0);
      expect(api.envelopeCalls).toHaveLength(6);
    } finally {
      await db.closeAsync();
    }
  });

  it('resumes partial GPS batch upload from cursor across DB close/reopen without re-sending acknowledged batches', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lft-strava-sync-'));
    const dbFile = path.join(dir, 'sync.db');

    const db1 = openNodeSqliteAdapter(dbFile);
    await runSqliteMigrations(db1, ACTIVITY_SQLITE_MIGRATIONS);
    const actRepo1 = new LocalActivityRepository(db1);
    const gpsRepo1 = new LocalGpsPointRepository(db1);
    const indoorRepo1 = new LocalIndoorRepository(db1);
    const queueRepo1 = new SyncQueueRepository(db1);

    const created = await actRepo1.createActivity({
      userId: 'u-resume',
      clientActivityId: '11111111-1111-4111-8111-111111111111',
      sportType: 'running',
      title: 'Long Run',
      startedAtUtc: '2026-12-27T00:00:00.000Z',
    });
    const activityId = created.id;
    await actRepo1.transitionStatus('u-resume', created.id, 'in_progress', created.version);
    await actRepo1.completeActivity('u-resume', created.id, {
      expectedVersion: created.version + 1,
      endedAtUtc: '2026-12-27T00:10:00.000Z',
      durationSeconds: 600,
      distanceMeters: 2000,
    });
    await gpsRepo1.insertBatch(
      [1, 2, 3, 4].map((seq) => ({
        pointId: `pt-${seq}`,
        sessionUuid: 's-res',
        activityId: created.id,
        segmentIndex: 0,
        sequenceNo: seq,
        latitude: 12.97 + seq * 0.001,
        longitude: 77.59,
        altitudeMeters: 900,
        horizontalAccuracyMeters: 6,
        verticalAccuracyMeters: null,
        speedMps: 3,
        headingDeg: 0,
        recordedAtUtc: `2026-12-27T00:0${seq}:00.000Z`,
        isMocked: false,
        gapAfter: false,
        accepted: true,
        rejectionReason: null,
      })),
    );

    const api = new FakeSyncApi();
    let batchAttempt = 0;
    api.onGpsBatch = async (serverId, payload) => {
      batchAttempt += 1;
      if (batchAttempt === 2) {
        // Simulate server 503 on second batch
        throw new ApiClientError(503, 'SERVICE_UNAVAILABLE', 'Server busy');
      }
      return {
        activityId: serverId,
        receivedCount: payload.points.length,
        insertedCount: payload.points.length,
        duplicateCount: 0,
        totalSyncedPoints: payload.points.length,
        rawLengthMeters: 500,
        processingStatus: payload.isFinalBatch ? 'ready' : 'uploading',
      };
    };

    const coord1 = new SyncCoordinator(
      queueRepo1,
      new ActivitySyncService(queueRepo1, actRepo1, gpsRepo1, indoorRepo1, api, {
        gpsBatchSize: 2,
        nowMs: () => Date.parse('2026-12-27T01:00:00.000Z'),
        random: () => 0.5,
      }),
      () => 'u-resume',
    );
    const failReport = await coord1.syncNow();
    expect(failReport.retryWaitCount).toBe(1);
    const midJob = await queueRepo1.getLatestJobForActivity('u-resume', activityId);
    expect(midJob?.state).toBe('retry_wait');
    expect(midJob?.syncPhase).toBe('details');
    expect(midJob?.gpsCursorSeq).toBe(2);
    await db1.closeAsync();

    // Reopen DB after restart + fast-forward past backoff
    const db2 = openNodeSqliteAdapter(dbFile);
    try {
      const actRepo2 = new LocalActivityRepository(db2);
      const gpsRepo2 = new LocalGpsPointRepository(db2);
      const indoorRepo2 = new LocalIndoorRepository(db2);
      const queueRepo2 = new SyncQueueRepository(db2);
      api.gpsBatchCalls = [];

      const coord2 = new SyncCoordinator(
        queueRepo2,
        new ActivitySyncService(queueRepo2, actRepo2, gpsRepo2, indoorRepo2, api, {
          gpsBatchSize: 2,
          nowMs: () => Date.parse('2026-12-27T01:05:00.000Z'),
          random: () => 0.5,
        }),
        () => 'u-resume',
        () => Date.parse('2026-12-27T01:05:00.000Z'),
      );
      const okReport = await coord2.syncNow();
      expect(okReport.syncedCount).toBe(1);
      // Resumed strictly from point #3 — never re-sent pt-1/pt-2!
      expect(api.gpsBatchCalls.flatMap((b) => b.payload.points.map((p) => p.pointId))).toEqual([
        'pt-3',
        'pt-4',
      ]);
      const finalAct = await actRepo2.getActivityById('u-resume', activityId);
      expect(finalAct?.syncStatus).toBe('synced');
      expect(finalAct?.serverId).not.toBeNull();
    } finally {
      await db2.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves pending activities on offline failure and auth expiration and recovers interrupted uploads', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const actRepo = new LocalActivityRepository(db);
    const gpsRepo = new LocalGpsPointRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    const queueRepo = new SyncQueueRepository(db);
    const api = new FakeSyncApi();

    try {
      const created = await actRepo.createActivity({
        userId: 'u-off',
        clientActivityId: '22222222-2222-4222-8222-222222222222',
        sportType: 'walking',
        title: 'Offline Walk',
        startedAtUtc: '2026-12-27T00:00:00.000Z',
      });
      await actRepo.transitionStatus('u-off', created.id, 'in_progress', created.version);
      await actRepo.completeActivity('u-off', created.id, {
        expectedVersion: created.version + 1,
        endedAtUtc: '2026-12-27T00:15:00.000Z',
        durationSeconds: 900,
        distanceMeters: 1200,
      });

      api.onEnvelope = async () => {
        throw new ApiClientError(0, 'NETWORK_ERROR', 'offline');
      };
      const coord = new SyncCoordinator(
        queueRepo,
        new ActivitySyncService(queueRepo, actRepo, gpsRepo, indoorRepo, api),
        () => 'u-off',
      );
      const offReport = await coord.syncNow();
      expect(offReport.offlinePaused).toBe(true);
      expect((await actRepo.getActivityById('u-off', created.id))?.syncStatus).toBe('pending');

      // Auth expiration pauses queue without deleting workout
      api.onEnvelope = async () => {
        throw new ApiClientError(401, 'SESSION_REVOKED', 'expired');
      };
      const authReport = await coord.syncNow();
      expect(authReport.authPaused).toBe(true);
      expect((await actRepo.getActivityById('u-off', created.id))?.title).toBe('Offline Walk');

      // Simulate cold-start interrupted `uploading` row recovery
      await db.runAsync(`UPDATE sync_queue SET state = 'uploading' WHERE entity_id = ?`, [created.id]);
      await db.runAsync(`UPDATE local_activities SET sync_status = 'uploading' WHERE id = ?`, [created.id]);
      const reset = await coord.recoverInterruptedUploads();
      expect(reset).toBe(1);
      expect((await queueRepo.getLatestJobForActivity('u-off', created.id))?.state).toBe('pending');
      expect((await actRepo.getActivityById('u-off', created.id))?.syncStatus).toBe('pending');
    } finally {
      await db.closeAsync();
    }
  });
});
