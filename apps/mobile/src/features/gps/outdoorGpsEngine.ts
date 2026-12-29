import type {
  ActivityLifecycleStatus,
  ActivityMetadata,
  LocationPermissionStatus,
  OutdoorGpsActivity,
  OutdoorGpsActivityEngine,
  OutdoorGpsPoint,
  OutdoorGpsSessionSnapshot,
} from '@lft-strava/shared';
import { UUID_V4_REGEX, generateSecureUuid } from '../../services/random';
import type { LocalActivityRepository } from '../../services/storage/localActivityRepository';
import type {
  LocalGpsPointRepository,
  StoredGpsPoint,
} from '../../services/storage/localGpsPointRepository';
import {
  ElapsedSessionClock,
  calculatePaceSecondsPerKm,
  computeElevationGainMeters,
  computeGpsSignalQuality,
  evaluateGpsFix,
  type AcceptedGpsFix,
  type GpsSignalQuality,
  type RawGpsFix,
} from './gpsCalculations';
import { getSportGpsConfig, type SportGpsConfig } from './gpsConfig';
import type { LocationProviderAdapter } from './locationProvider';

export class ActiveSessionExistsError extends Error {
  constructor(existingSessionUuid: string) {
    super(`Another active session ("${existingSessionUuid}") is already in progress.`);
    this.name = 'ActiveSessionExistsError';
  }
}

export class LocationUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocationUnavailableError';
  }
}

export interface LiveGpsSnapshot extends OutdoorGpsSessionSnapshot {
  activityId: string;
  movingSeconds: number;
  currentPaceSecPerKm: number | null;
  averagePaceSecPerKm: number | null;
  lastAccuracyMeters: number | null;
  signalQuality: GpsSignalQuality;
  backgroundActive: boolean;
  rejectedPointCount: number;
  lastError: string | null;
}

export interface OutdoorGpsEngineOptions {
  userId: string;
  activityRepo: LocalActivityRepository;
  gpsPointRepo: LocalGpsPointRepository;
  locationProvider: LocationProviderAdapter;
  nowUtc?: () => Date;
  nowMonotonicMs?: () => number;
  configOverrides?: Partial<SportGpsConfig>;
}

const SPORT_TITLES: Record<OutdoorGpsActivity, string> = {
  running: 'Outdoor run',
  walking: 'Outdoor walk',
  cycling: 'Outdoor ride',
  hiking: 'Outdoor hike',
};

function makePointId(sessionUuid: string, segmentIndex: number, sequenceNo: number): string {
  return `${sessionUuid}:${segmentIndex}:${sequenceNo}`;
}

/**
 * Reusable Outdoor GPS Activity Engine implementing OutdoorGpsActivityEngine.
 * Shared identically by running, walking, cycling, and hiking with sport-tuned thresholds.
 * 100% offline-capable: persists to local SQLite (WAL) and enqueues sync_queue on completion.
 */
export class OutdoorGpsEngine implements OutdoorGpsActivityEngine {
  readonly engineType = 'outdoor_gps' as const;

  private readonly userId: string;
  private readonly activityRepo: LocalActivityRepository;
  private readonly gpsPointRepo: LocalGpsPointRepository;
  private readonly locationProvider: LocationProviderAdapter;
  private readonly nowUtc: () => Date;
  private readonly nowMonotonicMs: () => number;
  private readonly configOverrides?: Partial<SportGpsConfig>;

  private sessionUuid: string | null = null;
  private activityId: string | null = null;
  private clientActivityId: string | null = null;
  private startedAtUtc: string | null = null;
  private activityVersion = 1;
  private sportType: OutdoorGpsActivity = 'running';
  private status: ActivityLifecycleStatus = 'created';
  private config: SportGpsConfig = getSportGpsConfig('running');
  private clock: ElapsedSessionClock;
  private segmentIndex = 0;
  private nextSequenceNo = 0;
  private distanceMeters = 0;
  private movingSeconds = 0;
  private rejectedPointCount = 0;
  private acceptedAltitudes: (number | null)[] = [];
  private lastAcceptedFix: AcceptedGpsFix | null = null;
  private lastAcceptedMonoMs: number | null = null;
  private lastValidSpeedMps: number | null = null;
  private acceptedPointCount = 0;
  private backgroundActive = false;
  private lastError: string | null = null;
  private lastFlushMonoMs = 0;
  private pointBuffer: StoredGpsPoint[] = [];
  private listeners = new Set<(snapshot: LiveGpsSnapshot) => void>();

  constructor(options: OutdoorGpsEngineOptions) {
    this.userId = options.userId;
    this.activityRepo = options.activityRepo;
    this.gpsPointRepo = options.gpsPointRepo;
    this.locationProvider = options.locationProvider;
    this.nowUtc = options.nowUtc ?? (() => new Date());
    this.nowMonotonicMs =
      options.nowMonotonicMs ??
      (() =>
        typeof globalThis.performance?.now === 'function'
          ? globalThis.performance.now()
          : Date.now());
    this.configOverrides = options.configOverrides;
    this.clock = new ElapsedSessionClock(this.nowMonotonicMs);
  }

  subscribe(listener: (snapshot: LiveGpsSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  checkLocationPermission(): Promise<LocationPermissionStatus> {
    return this.locationProvider.checkPermission();
  }

  requestLocationPermission(background: boolean): Promise<LocationPermissionStatus> {
    return this.locationProvider.requestPermission(background);
  }

  async startSession(
    sportType: OutdoorGpsActivity,
    sessionUuid: string,
  ): Promise<LiveGpsSnapshot> {
    const existingActive = await this.activityRepo.getActiveSession(this.userId);
    if (existingActive && existingActive.sessionUuid !== sessionUuid) {
      throw new ActiveSessionExistsError(existingActive.sessionUuid);
    }
    if (this.sessionUuid && this.sessionUuid !== sessionUuid && (this.status === 'in_progress' || this.status === 'paused')) {
      throw new ActiveSessionExistsError(this.sessionUuid);
    }

    const permission = await this.locationProvider.checkPermission();
    if (
      permission === 'denied' ||
      permission === 'permanently_denied' ||
      permission === 'undetermined'
    ) {
      throw new LocationUnavailableError(
        'Location permission is required before starting an outdoor GPS activity.',
      );
    }

    const servicesEnabled = await this.locationProvider.isLocationServicesEnabled();
    if (!servicesEnabled) {
      throw new LocationUnavailableError(
        'Device location services are turned off. Enable GPS to start recording.',
      );
    }

    this.config = getSportGpsConfig(sportType, this.configOverrides);
    const now = this.nowUtc();
    const nowIso = now.toISOString();
    const normalizedSessionId = sessionUuid.trim().toLowerCase();
    const clientActivityId = UUID_V4_REGEX.test(normalizedSessionId)
      ? normalizedSessionId
      : generateSecureUuid();

    const created = await this.activityRepo.createActivity({
      userId: this.userId,
      clientActivityId,
      sportType,
      engineType: 'outdoor_gps',
      title: SPORT_TITLES[sportType],
      startedAtUtc: nowIso,
      localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      status: 'created',
    });

    const inProgress = await this.activityRepo.transitionStatus(
      this.userId,
      created.id,
      'in_progress',
      created.version,
    );

    this.resetInMemoryState(sportType, sessionUuid, inProgress.id, clientActivityId, inProgress.version, nowIso);
    this.status = 'in_progress';
    this.clock = new ElapsedSessionClock(this.nowMonotonicMs);
    this.clock.start(this.nowMonotonicMs());
    this.lastFlushMonoMs = this.nowMonotonicMs();

    await this.activityRepo.saveActiveSession({
      sessionUuid,
      userId: this.userId,
      clientActivityId,
      activityId: inProgress.id,
      sportType,
      engineType: 'outdoor_gps',
      status: 'in_progress',
      startedAtUtc: nowIso,
      localTimezone: inProgress.localTimezone,
      elapsedSeconds: 0,
      pausedSeconds: 0,
      lastHeartbeatUtc: nowIso,
      draft: {},
    });

    try {
      const tracking = await this.locationProvider.startTracking(
        this.config,
        {
          title: `LFT-STRAVA · ${SPORT_TITLES[sportType]}`,
          body: 'Recording outdoor GPS activity in progress',
        },
        (fix) => {
          void this.ingestRawSample(fix);
        },
        (message) => {
          this.lastError = message;
          this.emitSnapshot();
        },
      );
      this.backgroundActive = tracking.backgroundActive;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'Unable to start GPS updates.';
      this.emitSnapshot();
      throw error;
    }

    const snap = this.buildLiveSnapshot();
    this.emitSnapshot(snap);
    return snap;
  }

  /**
   * Restores an interrupted outdoor session from SQLite after app kill/restart.
   * Always leaves the session in `paused` state until the user explicitly chooses Resume or Finish.
   */
  async restoreInterruptedSession(sessionUuid: string): Promise<LiveGpsSnapshot | null> {
    const active = await this.activityRepo.getActiveSession(this.userId);
    if (!active || active.sessionUuid !== sessionUuid || active.engineType !== 'outdoor_gps') {
      return null;
    }
    const activity = active.activityId
      ? await this.activityRepo.getActivityById(this.userId, active.activityId)
      : await this.activityRepo.getActivityByClientId(this.userId, active.clientActivityId);
    if (!activity) {
      return null;
    }

    const sport = active.sportType as OutdoorGpsActivity;
    this.config = getSportGpsConfig(sport, this.configOverrides);
    const stats = await this.gpsPointRepo.recomputeSessionStats(sessionUuid, sport);

    this.resetInMemoryState(
      sport,
      sessionUuid,
      activity.id,
      activity.clientActivityId,
      activity.version,
      active.startedAtUtc,
    );
    this.distanceMeters = stats.distanceMeters;
    this.acceptedPointCount = stats.acceptedCount;
    this.rejectedPointCount = stats.rejectedCount;
    this.segmentIndex = stats.lastSegmentIndex + (stats.totalStoredCount > 0 ? 1 : 0);
    this.nextSequenceNo = stats.nextSequenceNo;
    this.lastAcceptedFix = stats.lastAcceptedFix;
    this.lastAcceptedMonoMs = null;

    const allAccepted = await this.gpsPointRepo.listBySession(sessionUuid, { acceptedOnly: true });
    this.acceptedAltitudes = allAccepted.map((p) => p.altitudeMeters);

    this.clock = new ElapsedSessionClock(
      this.nowMonotonicMs,
      active.elapsedSeconds,
      active.pausedSeconds,
    );
    this.clock.pause(this.nowMonotonicMs());
    this.status = 'paused';

    if (activity.status === 'in_progress') {
      const pausedAct = await this.activityRepo.transitionStatus(
        this.userId,
        activity.id,
        'paused',
        activity.version,
      );
      this.activityVersion = pausedAct.version;
    }

    await this.persistHeartbeat();
    const snap = this.buildLiveSnapshot();
    this.emitSnapshot(snap);
    return snap;
  }

  async pauseSession(sessionUuid: string): Promise<LiveGpsSnapshot> {
    this.assertActiveSession(sessionUuid);
    if (this.status === 'paused') {
      return this.buildLiveSnapshot();
    }

    await this.flushBuffer();
    this.clock.pause(this.nowMonotonicMs());
    await this.locationProvider.stopTracking();
    this.backgroundActive = false;

    const updated = await this.activityRepo.transitionStatus(
      this.userId,
      this.activityId!,
      'paused',
      this.activityVersion,
    );
    this.activityVersion = updated.version;
    this.status = 'paused';
    await this.persistHeartbeat();

    const snap = this.buildLiveSnapshot();
    this.emitSnapshot(snap);
    return snap;
  }

  async resumeSession(sessionUuid: string): Promise<LiveGpsSnapshot> {
    this.assertActiveSession(sessionUuid);
    if (this.status === 'in_progress') {
      return this.buildLiveSnapshot();
    }

    const updated = await this.activityRepo.transitionStatus(
      this.userId,
      this.activityId!,
      'in_progress',
      this.activityVersion,
    );
    this.activityVersion = updated.version;
    this.status = 'in_progress';

    // Start a fresh segment so distance walked while paused is never bridged by a straight line.
    this.segmentIndex += 1;
    this.lastAcceptedFix = null;
    this.lastAcceptedMonoMs = null;
    this.lastError = null;
    this.clock.resume(this.nowMonotonicMs());
    await this.persistHeartbeat();

    const tracking = await this.locationProvider.startTracking(
      this.config,
      {
        title: `LFT-STRAVA · ${SPORT_TITLES[this.sportType]}`,
        body: 'Recording outdoor GPS activity in progress',
      },
      (fix) => {
        void this.ingestRawSample(fix);
      },
      (message) => {
        this.lastError = message;
        this.emitSnapshot();
      },
    );
    this.backgroundActive = tracking.backgroundActive;

    const snap = this.buildLiveSnapshot();
    this.emitSnapshot(snap);
    return snap;
  }

  async ingestRawSample(raw: RawGpsFix): Promise<void> {
    if (!this.sessionUuid || this.status !== 'in_progress') {
      return;
    }

    const evaluation = evaluateGpsFix(raw, this.lastAcceptedFix, this.config);
    const seq = this.nextSequenceNo++;
    const nowMono = this.nowMonotonicMs();

    if (evaluation.accepted) {
      this.distanceMeters += evaluation.segmentDeltaMeters;
      if (evaluation.isMoving) {
        this.movingSeconds += evaluation.segmentDeltaSeconds;
      }
      this.lastValidSpeedMps =
        evaluation.impliedSpeedMps > 0 ? evaluation.impliedSpeedMps : evaluation.fix.speedMps;
      this.lastAcceptedFix = evaluation.fix;
      this.lastAcceptedMonoMs = nowMono;
      this.acceptedAltitudes.push(evaluation.fix.altitudeMeters);
      this.acceptedPointCount += 1;
      this.lastError = null;

      this.pointBuffer.push({
        pointId: makePointId(this.sessionUuid, this.segmentIndex, seq),
        sessionUuid: this.sessionUuid,
        activityId: this.activityId,
        segmentIndex: this.segmentIndex,
        sequenceNo: seq,
        latitude: evaluation.fix.latitude,
        longitude: evaluation.fix.longitude,
        altitudeMeters: evaluation.fix.altitudeMeters,
        horizontalAccuracyMeters: evaluation.fix.horizontalAccuracyMeters,
        verticalAccuracyMeters: evaluation.fix.verticalAccuracyMeters,
        speedMps: evaluation.fix.speedMps,
        headingDeg: evaluation.fix.headingDeg,
        recordedAtUtc: evaluation.fix.timestampUtc,
        isMocked: evaluation.fix.isMocked,
        gapAfter: false,
        accepted: true,
        rejectionReason: null,
      });
    } else {
      this.rejectedPointCount += 1;
      // Preserve diagnostic record for non-corrupt coordinates without adding rejected distance.
      if (evaluation.fix) {
        this.pointBuffer.push({
          pointId: makePointId(this.sessionUuid, this.segmentIndex, seq),
          sessionUuid: this.sessionUuid,
          activityId: this.activityId,
          segmentIndex: this.segmentIndex,
          sequenceNo: seq,
          latitude: evaluation.fix.latitude,
          longitude: evaluation.fix.longitude,
          altitudeMeters: evaluation.fix.altitudeMeters,
          horizontalAccuracyMeters: evaluation.fix.horizontalAccuracyMeters,
          verticalAccuracyMeters: evaluation.fix.verticalAccuracyMeters,
          speedMps: evaluation.fix.speedMps,
          headingDeg: evaluation.fix.headingDeg,
          recordedAtUtc: evaluation.fix.timestampUtc,
          isMocked: evaluation.fix.isMocked,
          gapAfter: false,
          accepted: false,
          rejectionReason: evaluation.reason,
        });
      }
    }

    const shouldFlush =
      this.pointBuffer.length >= this.config.batchFlushPointCount ||
      nowMono - this.lastFlushMonoMs >= this.config.batchFlushIntervalMs;
    if (shouldFlush) {
      await this.flushBuffer();
      await this.persistHeartbeat();
    }

    this.emitSnapshot();
  }

  async flushBuffer(): Promise<number> {
    if (this.pointBuffer.length === 0) {
      return 0;
    }
    const batch = this.pointBuffer.splice(0, this.pointBuffer.length);
    try {
      const result = await this.gpsPointRepo.insertBatch(batch);
      this.lastFlushMonoMs = this.nowMonotonicMs();
      return result.inserted;
    } catch (error) {
      // Restore uncommitted batch at the front so a transient failure never drops recorded fixes.
      this.pointBuffer.unshift(...batch);
      throw error;
    }
  }

  async finishSession(sessionUuid: string): Promise<{
    snapshot: LiveGpsSnapshot;
    metadata: ActivityMetadata;
    points: readonly OutdoorGpsPoint[];
  }> {
    this.assertActiveSession(sessionUuid);
    await this.locationProvider.stopTracking();
    this.backgroundActive = false;
    await this.flushBuffer();

    const times = this.clock.stop(this.nowMonotonicMs());
    const elevationGainMeters = computeElevationGainMeters(
      this.acceptedAltitudes,
      this.config.elevationHysteresisMeters,
    );
    const avgPaceSecPerKm = calculatePaceSecondsPerKm(
      this.distanceMeters,
      times.elapsedSeconds,
      this.config.minDistanceForPaceMeters,
    );
    const avgSpeedMps =
      times.elapsedSeconds > 0 ? this.distanceMeters / times.elapsedSeconds : null;

    const metadata: ActivityMetadata = {
      elevationGainMeters,
      avgPaceSecPerKm,
      avgSpeedMps,
    };

    // Link all committed GPS points permanently to the activity before active_session clears.
    await this.gpsPointRepo.associateSessionWithActivity(sessionUuid, this.activityId!);

    await this.activityRepo.completeActivity(this.userId, this.activityId!, {
      expectedVersion: this.activityVersion,
      endedAtUtc: this.nowUtc().toISOString(),
      durationSeconds: times.elapsedSeconds,
      distanceMeters: Math.round(this.distanceMeters * 100) / 100,
      metadata,
    });

    this.status = 'completed';
    const storedPoints = await this.gpsPointRepo.listByActivity(this.activityId!, {
      acceptedOnly: true,
    });
    const points: OutdoorGpsPoint[] = storedPoints.map((p) => ({
      segmentIndex: p.segmentIndex,
      sequenceNo: p.sequenceNo,
      latitude: p.latitude,
      longitude: p.longitude,
      altitudeMeters: p.altitudeMeters,
      horizontalAccuracyMeters: p.horizontalAccuracyMeters,
      verticalAccuracyMeters: p.verticalAccuracyMeters,
      speedMps: p.speedMps,
      recordedAtUtc: p.recordedAtUtc,
      isMocked: p.isMocked,
      gapAfter: p.gapAfter,
    }));

    const finalSnapshot = this.buildLiveSnapshot(times.elapsedSeconds, times.pausedSeconds);
    this.emitSnapshot(finalSnapshot);
    return { snapshot: finalSnapshot, metadata, points };
  }

  async discardSession(sessionUuid: string): Promise<void> {
    this.assertActiveSession(sessionUuid);
    await this.locationProvider.stopTracking();
    this.backgroundActive = false;
    this.pointBuffer = [];
    this.clock.stop(this.nowMonotonicMs());

    await this.activityRepo.discardActivity(this.userId, this.activityId!, this.activityVersion);
    await this.gpsPointRepo.deleteBySession(sessionUuid);

    this.status = 'discarded';
    this.sessionUuid = null;
    this.activityId = null;
    this.clientActivityId = null;
  }

  async getSnapshot(sessionUuid: string): Promise<LiveGpsSnapshot | null> {
    if (this.sessionUuid !== sessionUuid) {
      return null;
    }
    return this.buildLiveSnapshot();
  }

  private buildLiveSnapshot(overrideElapsed?: number, overridePaused?: number): LiveGpsSnapshot {
    const times = this.clock.getSnapshot(this.nowMonotonicMs());
    const elapsedSeconds = overrideElapsed ?? times.elapsedSeconds;
    const pausedSeconds = overridePaused ?? times.pausedSeconds;
    const ageSeconds =
      this.lastAcceptedMonoMs !== null
        ? Math.max(0, (this.nowMonotonicMs() - this.lastAcceptedMonoMs) / 1000)
        : null;

    const signalQuality = computeGpsSignalQuality(
      this.lastAcceptedFix?.horizontalAccuracyMeters ?? null,
      ageSeconds,
      this.config,
    );

    const currentPaceSecPerKm =
      this.lastValidSpeedMps &&
      this.lastValidSpeedMps >= this.config.minMovingSpeedMps &&
      this.distanceMeters >= this.config.minDistanceForPaceMeters
        ? 1000 / this.lastValidSpeedMps
        : null;

    const averagePaceSecPerKm = calculatePaceSecondsPerKm(
      this.distanceMeters,
      elapsedSeconds,
      this.config.minDistanceForPaceMeters,
    );

    return {
      sessionUuid: this.sessionUuid ?? '',
      activityId: this.activityId ?? '',
      sportType: this.sportType,
      status: this.status,
      elapsedSeconds,
      pausedSeconds,
      movingSeconds: Math.floor(this.movingSeconds),
      distanceMeters: this.distanceMeters,
      elevationGainMeters: computeElevationGainMeters(
        this.acceptedAltitudes,
        this.config.elevationHysteresisMeters,
      ),
      pointCount: this.acceptedPointCount,
      gpsSignalLost: signalQuality === 'lost',
      currentPaceSecPerKm,
      averagePaceSecPerKm,
      lastAccuracyMeters: this.lastAcceptedFix?.horizontalAccuracyMeters ?? null,
      signalQuality,
      backgroundActive: this.backgroundActive,
      rejectedPointCount: this.rejectedPointCount,
      lastError: this.lastError,
    };
  }

  private emitSnapshot(snapshot?: LiveGpsSnapshot): void {
    const next = snapshot ?? this.buildLiveSnapshot();
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  private async persistHeartbeat(): Promise<void> {
    if (!this.sessionUuid || !this.clientActivityId || (this.status !== 'in_progress' && this.status !== 'paused')) {
      return;
    }
    const times = this.clock.getSnapshot(this.nowMonotonicMs());
    await this.activityRepo.saveActiveSession({
      sessionUuid: this.sessionUuid,
      userId: this.userId,
      clientActivityId: this.clientActivityId,
      activityId: this.activityId,
      sportType: this.sportType,
      engineType: 'outdoor_gps',
      status: this.status,
      startedAtUtc: this.startedAtUtc ?? this.nowUtc().toISOString(),
      localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      elapsedSeconds: times.elapsedSeconds,
      pausedSeconds: times.pausedSeconds,
      lastHeartbeatUtc: this.nowUtc().toISOString(),
      draft: {},
    });
  }

  private assertActiveSession(sessionUuid: string): void {
    if (this.sessionUuid !== sessionUuid || !this.activityId) {
      throw new Error(`No active GPS recording matches session "${sessionUuid}".`);
    }
  }

  private resetInMemoryState(
    sportType: OutdoorGpsActivity,
    sessionUuid: string,
    activityId: string,
    clientActivityId: string,
    version: number,
    startedAtUtc: string,
  ): void {
    this.sportType = sportType;
    this.sessionUuid = sessionUuid;
    this.activityId = activityId;
    this.clientActivityId = clientActivityId;
    this.startedAtUtc = startedAtUtc;
    this.activityVersion = version;
    this.segmentIndex = 0;
    this.nextSequenceNo = 0;
    this.distanceMeters = 0;
    this.movingSeconds = 0;
    this.rejectedPointCount = 0;
    this.acceptedAltitudes = [];
    this.lastAcceptedFix = null;
    this.lastAcceptedMonoMs = null;
    this.lastValidSpeedMps = null;
    this.acceptedPointCount = 0;
    this.backgroundActive = false;
    this.lastError = null;
    this.pointBuffer = [];
  }
}
