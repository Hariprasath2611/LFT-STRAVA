import type {
  ActivityLifecycleStatus,
  ActivityMetadata,
  GymExerciseDraft,
  GymWorkoutDraft,
  IndoorManualActivity,
  IndoorManualActivityEngine,
  IndoorWorkoutDraft,
  SwimPoolUnit,
  SwimSessionDraft,
} from '@lft-strava/shared';
import {
  UUID_V4_REGEX,
  generateSecureHexId,
  generateSecureUuid,
} from '../../services/random';
import type { LocalActivityRepository } from '../../services/storage/localActivityRepository';
import type { LocalIndoorRepository } from '../../services/storage/localIndoorRepository';
import { ElapsedSessionClock } from '../gps/gpsCalculations';
import type { StarterExercise } from './exerciseCatalog';
import {
  DEFAULT_REST_TIMER_SECONDS,
  addExerciseToList,
  addSetToExerciseList,
  computeGymWorkoutSummary,
  createRestTimer,
  deleteSetFromExerciseList,
  moveExerciseInList,
  pauseRestTimer,
  removeExerciseFromList,
  resetRestTimer,
  resumeRestTimer,
  startRestTimer,
  syncRestTimerState,
  updateSetInExerciseList,
  type GymExerciseEntry,
  type GymSetInput,
  type GymWorkoutSummary,
  type RestTimerState,
} from './gymDomain';
import {
  computeSwimDistanceMeters,
  computeSwimSummary,
  validateLapDurationSeconds,
  validateManualSwimInput,
  validatePoolLength,
  type ManualSwimInput,
  type SwimLapEntry,
  type SwimSessionSummary,
} from './swimmingDomain';

export class ActiveIndoorSessionExistsError extends Error {
  constructor(existingSessionUuid: string) {
    super(`Another active session ("${existingSessionUuid}") is already in progress.`);
    this.name = 'ActiveIndoorSessionExistsError';
  }
}

export interface LiveGymSnapshot {
  kind: 'gym';
  sessionUuid: string;
  activityId: string;
  title: string;
  status: ActivityLifecycleStatus;
  elapsedSeconds: number;
  pausedSeconds: number;
  exercises: GymExerciseEntry[];
  restTimer: RestTimerState;
  summary: GymWorkoutSummary;
}

export interface LiveSwimSnapshot {
  kind: 'swimming';
  sessionUuid: string;
  activityId: string;
  title: string;
  status: ActivityLifecycleStatus;
  elapsedSeconds: number;
  pausedSeconds: number;
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  poolLengthMeters: number;
  entryMode: 'live_timer' | 'manual';
  laps: SwimLapEntry[];
  summary: SwimSessionSummary;
}

export type LiveIndoorSnapshot = LiveGymSnapshot | LiveSwimSnapshot;

export interface IndoorManualEngineOptions {
  userId: string;
  activityRepo: LocalActivityRepository;
  indoorRepo: LocalIndoorRepository;
  nowUtc?: () => Date;
  nowMonotonicMs?: () => number;
}

function generateLocalId(prefix: string): string {
  return generateSecureHexId(prefix, 8);
}

/**
 * Complete indoor manual recording engine for Gym and Swimming.
 * Zero GPS, location-permission, or network dependencies.
 * Reuses LocalActivityRepository, LocalIndoorRepository, and sync_queue.
 */
export class IndoorManualEngine implements IndoorManualActivityEngine {
  readonly engineType = 'indoor_manual' as const;

  private readonly userId: string;
  private readonly activityRepo: LocalActivityRepository;
  private readonly indoorRepo: LocalIndoorRepository;
  private readonly nowUtc: () => Date;
  private readonly nowMonotonicMs: () => number;

  private sessionUuid: string | null = null;
  private activityId: string | null = null;
  private clientActivityId: string | null = null;
  private startedAtUtc: string | null = null;
  private activityVersion = 1;
  private sportType: IndoorManualActivity = 'gym';
  private title = 'Gym workout';
  private status: ActivityLifecycleStatus = 'created';
  private clock: ElapsedSessionClock;

  // Gym state
  private exercises: GymExerciseEntry[] = [];
  private restTimer: RestTimerState = createRestTimer(DEFAULT_REST_TIMER_SECONDS);

  // Swimming state
  private poolLengthValue = 25;
  private poolLengthUnit: SwimPoolUnit = 'm';
  private poolLengthMeters = 25;
  private entryMode: 'live_timer' | 'manual' = 'live_timer';
  private laps: SwimLapEntry[] = [];
  private lastLapMarkElapsedSec = 0;

  private readonly listeners = new Set<(snapshot: LiveIndoorSnapshot | null) => void>();

  constructor(options: IndoorManualEngineOptions) {
    this.userId = options.userId;
    this.activityRepo = options.activityRepo;
    this.indoorRepo = options.indoorRepo;
    this.nowUtc = options.nowUtc ?? (() => new Date());
    this.nowMonotonicMs =
      options.nowMonotonicMs ??
      (() =>
        typeof globalThis.performance?.now === 'function'
          ? globalThis.performance.now()
          : Date.now());
    this.clock = new ElapsedSessionClock(this.nowMonotonicMs);
  }

  subscribe(listener: (snapshot: LiveIndoorSnapshot | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  computeSwimDistanceMeters(
    poolLengthValue: number,
    poolLengthUnit: SwimPoolUnit,
    lapCount: number,
  ): number {
    return computeSwimDistanceMeters(poolLengthValue, poolLengthUnit, lapCount);
  }

  // --- IndoorManualActivityEngine contract methods ---

  async createDraft(
    sportType: IndoorManualActivity,
    sessionUuid: string,
  ): Promise<IndoorWorkoutDraft> {
    if (sportType === 'gym') {
      await this.startGymWorkout(sessionUuid);
      return this.toGymDraft();
    }
    throw new Error(
      'Swimming sessions require an explicit pool length and unit via startSwimSession().',
    );
  }

  async saveDraft(sessionUuid: string, draft: IndoorWorkoutDraft): Promise<void> {
    if (this.sessionUuid !== sessionUuid) {
      throw new Error(`No active indoor session matches "${sessionUuid}".`);
    }
    if (draft.kind === 'gym') {
      await this.indoorRepo.replaceGymWorkout(
        sessionUuid,
        this.activityId,
        this.exercises,
        this.restTimer,
      );
    } else {
      await this.indoorRepo.upsertSwimSession(
        sessionUuid,
        this.activityId,
        draft.poolLengthValue,
        draft.poolLengthUnit,
        draft.entryMode,
      );
    }
  }

  async getDraft(sessionUuid: string): Promise<IndoorWorkoutDraft | null> {
    if (this.sessionUuid !== sessionUuid) {
      return null;
    }
    return this.sportType === 'gym' ? this.toGymDraft() : this.toSwimDraft();
  }

  async finishDraft(sessionUuid: string): Promise<{
    draft: IndoorWorkoutDraft;
    durationSeconds: number;
    distanceMeters: number;
    metadata: ActivityMetadata;
  }> {
    const result = await this.finishSession(sessionUuid);
    return {
      draft: result.draft,
      durationSeconds: result.snapshot.elapsedSeconds,
      distanceMeters:
        result.snapshot.kind === 'swimming' ? result.snapshot.summary.totalDistanceMeters : 0,
      metadata: result.metadata,
    };
  }

  async discardDraft(sessionUuid: string): Promise<void> {
    await this.discardSession(sessionUuid);
  }

  // --- Session Creation ---

  async startGymWorkout(sessionUuid: string, title?: string): Promise<LiveGymSnapshot> {
    await this.assertNoConflictingSession(sessionUuid);
    const nowIso = this.nowUtc().toISOString();
    const normalizedSessionId = sessionUuid.trim().toLowerCase();
    const clientActivityId = UUID_V4_REGEX.test(normalizedSessionId)
      ? normalizedSessionId
      : generateSecureUuid();
    const workoutTitle = title?.trim() || 'Gym workout';

    const created = await this.activityRepo.createActivity({
      userId: this.userId,
      clientActivityId,
      sportType: 'gym',
      engineType: 'indoor_manual',
      title: workoutTitle,
      startedAtUtc: nowIso,
      localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      status: 'created',
    });
    const active = await this.activityRepo.transitionStatus(
      this.userId,
      created.id,
      'in_progress',
      created.version,
    );

    this.sessionUuid = sessionUuid;
    this.activityId = active.id;
    this.clientActivityId = clientActivityId;
    this.startedAtUtc = nowIso;
    this.activityVersion = active.version;
    this.sportType = 'gym';
    this.title = workoutTitle;
    this.status = 'in_progress';
    this.exercises = [];
    this.restTimer = createRestTimer(DEFAULT_REST_TIMER_SECONDS);
    this.clock = new ElapsedSessionClock(this.nowMonotonicMs);
    this.clock.start(this.nowMonotonicMs());

    await this.persistActiveSession();
    await this.indoorRepo.replaceGymWorkout(sessionUuid, active.id, this.exercises, this.restTimer);

    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  /**
   * Saves a quick manually entered swimming session without fabricating individual lap rows.
   * Uses a stable `sessionUuid` as `clientActivityId` so retries after failure never duplicate records.
   */
  async saveManualSwimSession(
    sessionUuid: string,
    input: ManualSwimInput,
  ): Promise<{ activityId: string; snapshot: LiveSwimSnapshot }> {
    const validated = validateManualSwimInput(input);
    const normalizedId = sessionUuid.trim().toLowerCase();
    const clientActivityId = UUID_V4_REGEX.test(normalizedId)
      ? normalizedId
      : generateSecureUuid();

    // Idempotent retry protection: if this clientActivityId was already saved, return it cleanly.
    const existing = await this.activityRepo.getActivityByClientId(this.userId, clientActivityId);
    const endedAt = this.nowUtc();
    const endedIso = endedAt.toISOString();
    const startedIso = new Date(endedAt.getTime() - validated.durationSeconds * 1000).toISOString();

    const metadata: ActivityMetadata = {
      poolLengthValue: validated.poolLengthValue,
      poolLengthUnit: validated.poolLengthUnit,
      lapCount: validated.lapCount,
      swimEntryMode: 'manual',
    };

    let activityId: string;
    if (existing) {
      activityId = existing.id;
    } else {
      const created = await this.activityRepo.createActivity({
        userId: this.userId,
        clientActivityId,
        sportType: 'swimming',
        engineType: 'indoor_manual',
        title: validated.title,
        notes: validated.notes,
        startedAtUtc: startedIso,
        localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        status: 'created',
        metadata,
      });
      const active = await this.activityRepo.transitionStatus(
        this.userId,
        created.id,
        'in_progress',
        created.version,
      );
      await this.indoorRepo.upsertSwimSession(
        sessionUuid,
        active.id,
        validated.poolLengthValue,
        validated.poolLengthUnit,
        'manual',
      );
      await this.activityRepo.completeActivity(this.userId, active.id, {
        endedAtUtc: endedIso,
        durationSeconds: validated.durationSeconds,
        distanceMeters: validated.totalDistanceMeters,
        metadata,
        expectedVersion: active.version,
      });
      activityId = active.id;
    }

    const summary: SwimSessionSummary = {
      poolLengthValue: validated.poolLengthValue,
      poolLengthUnit: validated.poolLengthUnit,
      poolLengthMeters: validated.poolLengthMeters,
      completedLaps: validated.lapCount,
      totalDistanceMeters: validated.totalDistanceMeters,
      durationSeconds: validated.durationSeconds,
      averageLapDurationSeconds:
        validated.lapCount > 0
          ? Math.round((validated.durationSeconds / validated.lapCount) * 10) / 10
          : null,
      averagePaceSecPer100m: validated.averagePaceSecPer100m,
      averagePaceSecPer100yd: validated.averagePaceSecPer100yd,
    };

    return {
      activityId,
      snapshot: {
        kind: 'swimming',
        sessionUuid,
        activityId,
        title: validated.title,
        status: 'completed',
        elapsedSeconds: validated.durationSeconds,
        pausedSeconds: 0,
        poolLengthValue: validated.poolLengthValue,
        poolLengthUnit: validated.poolLengthUnit,
        poolLengthMeters: validated.poolLengthMeters,
        entryMode: 'manual',
        laps: [],
        summary,
      },
    };
  }

  async startSwimSession(params: {
    sessionUuid: string;
    poolLengthValue: number;
    poolLengthUnit: SwimPoolUnit;
    title?: string;
    entryMode?: 'live_timer' | 'manual';
  }): Promise<LiveSwimSnapshot> {
    // Strictly validate pool length & unit before touching storage.
    const poolLengthMeters = validatePoolLength(params.poolLengthValue, params.poolLengthUnit);
    await this.assertNoConflictingSession(params.sessionUuid);

    const nowIso = this.nowUtc().toISOString();
    const normalizedSessionId = params.sessionUuid.trim().toLowerCase();
    const clientActivityId = UUID_V4_REGEX.test(normalizedSessionId)
      ? normalizedSessionId
      : generateSecureUuid();
    const workoutTitle = params.title?.trim() || 'Pool swim';

    const created = await this.activityRepo.createActivity({
      userId: this.userId,
      clientActivityId,
      sportType: 'swimming',
      engineType: 'indoor_manual',
      title: workoutTitle,
      startedAtUtc: nowIso,
      localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      status: 'created',
      metadata: {
        poolLengthValue: params.poolLengthValue,
        poolLengthUnit: params.poolLengthUnit,
        lapCount: 0,
      },
    });
    const active = await this.activityRepo.transitionStatus(
      this.userId,
      created.id,
      'in_progress',
      created.version,
    );

    this.sessionUuid = params.sessionUuid;
    this.activityId = active.id;
    this.clientActivityId = clientActivityId;
    this.startedAtUtc = nowIso;
    this.activityVersion = active.version;
    this.sportType = 'swimming';
    this.title = workoutTitle;
    this.status = 'in_progress';
    this.poolLengthValue = params.poolLengthValue;
    this.poolLengthUnit = params.poolLengthUnit;
    this.poolLengthMeters = poolLengthMeters;
    this.entryMode = params.entryMode ?? 'live_timer';
    this.laps = [];
    this.lastLapMarkElapsedSec = 0;
    this.clock = new ElapsedSessionClock(this.nowMonotonicMs);
    this.clock.start(this.nowMonotonicMs());

    await this.persistActiveSession();
    await this.indoorRepo.upsertSwimSession(
      params.sessionUuid,
      active.id,
      params.poolLengthValue,
      params.poolLengthUnit,
      this.entryMode,
    );

    const snap = this.buildSwimSnapshot();
    this.emit(snap);
    return snap;
  }

  // --- Gym Operations ---

  async addExercise(starter: StarterExercise): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    const rowId = generateLocalId('gex');
    this.exercises = addExerciseToList(this.exercises, starter, rowId);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async removeExercise(exerciseRowId: string): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.exercises = removeExerciseFromList(this.exercises, exerciseRowId);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async reorderExercise(
    exerciseRowId: string,
    direction: 'up' | 'down',
  ): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.exercises = moveExerciseInList(this.exercises, exerciseRowId, direction);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async addSet(exerciseRowId: string, input: GymSetInput): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    const setId = generateLocalId('gset');
    this.exercises = addSetToExerciseList(
      this.exercises,
      exerciseRowId,
      setId,
      input,
      this.nowUtc().toISOString(),
    );
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async updateSet(
    exerciseRowId: string,
    setId: string,
    input: GymSetInput,
  ): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.exercises = updateSetInExerciseList(
      this.exercises,
      exerciseRowId,
      setId,
      input,
      this.nowUtc().toISOString(),
    );
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async deleteSet(exerciseRowId: string, setId: string): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.exercises = deleteSetFromExerciseList(this.exercises, exerciseRowId, setId);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  // --- Timestamp-driven Rest Timer (survives suspension/restart) ---

  async setRestTimerDuration(seconds: number): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.restTimer = resetRestTimer(this.restTimer, seconds);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async startRest(): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.restTimer = startRestTimer(this.restTimer, this.nowUtc().getTime());
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async pauseRest(): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.restTimer = pauseRestTimer(this.restTimer, this.nowUtc().getTime());
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async resumeRest(): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.restTimer = resumeRestTimer(this.restTimer, this.nowUtc().getTime());
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  async resetRest(): Promise<LiveGymSnapshot> {
    this.assertGymActive();
    this.restTimer = resetRestTimer(this.restTimer);
    await this.persistGymAndHeartbeat();
    const snap = this.buildGymSnapshot();
    this.emit(snap);
    return snap;
  }

  // --- Swimming Operations ---

  async addSwimLap(explicitLapDurationSeconds?: number): Promise<LiveSwimSnapshot> {
    this.assertSwimActive();
    const currentElapsed = this.clock.getSnapshot(this.nowMonotonicMs()).elapsedSeconds;
    const rawDuration =
      explicitLapDurationSeconds !== undefined
        ? explicitLapDurationSeconds
        : Math.max(0, currentElapsed - this.lastLapMarkElapsedSec);
    const lapDurationSeconds = validateLapDurationSeconds(rawDuration);

    const lap: SwimLapEntry = {
      id: generateLocalId('slap'),
      lapNumber: this.laps.length + 1,
      lapDurationSeconds,
      recordedAtUtc: this.nowUtc().toISOString(),
    };
    await this.indoorRepo.appendSwimLap(this.sessionUuid!, this.activityId, lap);
    this.laps = [...this.laps, lap];
    this.lastLapMarkElapsedSec = currentElapsed;
    await this.persistActiveSession();

    const snap = this.buildSwimSnapshot();
    this.emit(snap);
    return snap;
  }

  async undoLastSwimLap(): Promise<LiveSwimSnapshot> {
    this.assertSwimActive();
    const removed = await this.indoorRepo.deleteLastSwimLap(this.sessionUuid!);
    if (removed) {
      this.laps = this.laps.filter((l) => l.id !== removed.id);
      this.lastLapMarkElapsedSec = Math.max(
        0,
        this.lastLapMarkElapsedSec - removed.lapDurationSeconds,
      );
      await this.persistActiveSession();
    }
    const snap = this.buildSwimSnapshot();
    this.emit(snap);
    return snap;
  }

  // --- Shared Lifecycle & Recovery ---

  async pauseSession(sessionUuid: string): Promise<LiveIndoorSnapshot> {
    this.assertSessionMatches(sessionUuid);
    if (this.status === 'paused') {
      return this.getCurrentSnapshot()!;
    }
    this.clock.pause(this.nowMonotonicMs());
    const updated = await this.activityRepo.transitionStatus(
      this.userId,
      this.activityId!,
      'paused',
      this.activityVersion,
    );
    this.activityVersion = updated.version;
    this.status = 'paused';
    await this.persistActiveSession();
    const snap = this.getCurrentSnapshot()!;
    this.emit(snap);
    return snap;
  }

  async resumeSession(sessionUuid: string): Promise<LiveIndoorSnapshot> {
    this.assertSessionMatches(sessionUuid);
    if (this.status === 'in_progress') {
      return this.getCurrentSnapshot()!;
    }
    const updated = await this.activityRepo.transitionStatus(
      this.userId,
      this.activityId!,
      'in_progress',
      this.activityVersion,
    );
    this.activityVersion = updated.version;
    this.status = 'in_progress';
    this.clock.resume(this.nowMonotonicMs());
    await this.persistActiveSession();
    const snap = this.getCurrentSnapshot()!;
    this.emit(snap);
    return snap;
  }

  async finishSession(sessionUuid: string): Promise<{
    snapshot: LiveIndoorSnapshot;
    draft: IndoorWorkoutDraft;
    metadata: ActivityMetadata;
  }> {
    this.assertSessionMatches(sessionUuid);
    const times = this.clock.stop(this.nowMonotonicMs());

    await this.indoorRepo.associateSessionWithActivity(
      this.sportType,
      sessionUuid,
      this.activityId!,
    );

    let metadata: ActivityMetadata;
    let distanceMeters = 0;
    let draft: IndoorWorkoutDraft;

    if (this.sportType === 'gym') {
      const gymSummary = computeGymWorkoutSummary(this.exercises);
      metadata = {
        exerciseCount: gymSummary.exerciseCount,
        setCount: gymSummary.completedSetCount,
      };
      draft = this.toGymDraft();
    } else {
      const swimSummary = computeSwimSummary({
        poolLengthValue: this.poolLengthValue,
        poolLengthUnit: this.poolLengthUnit,
        laps: this.laps,
        durationSeconds: times.elapsedSeconds,
      });
      distanceMeters = swimSummary.totalDistanceMeters;
      metadata = {
        poolLengthValue: swimSummary.poolLengthValue,
        poolLengthUnit: swimSummary.poolLengthUnit,
        lapCount: swimSummary.completedLaps,
        avgPaceSecPerKm: swimSummary.averagePaceSecPer100m
          ? Math.round(swimSummary.averagePaceSecPer100m * 10)
          : null,
      };
      draft = this.toSwimDraft();
    }

    await this.activityRepo.completeActivity(this.userId, this.activityId!, {
      expectedVersion: this.activityVersion,
      endedAtUtc: this.nowUtc().toISOString(),
      durationSeconds: times.elapsedSeconds,
      distanceMeters,
      metadata,
    });

    this.status = 'completed';
    const finalSnapshot =
      this.sportType === 'gym'
        ? this.buildGymSnapshot(times.elapsedSeconds, times.pausedSeconds)
        : this.buildSwimSnapshot(times.elapsedSeconds, times.pausedSeconds);

    this.clearMemoryState();
    this.emit(null);
    return { snapshot: finalSnapshot, draft, metadata };
  }

  async discardSession(sessionUuid: string): Promise<void> {
    this.assertSessionMatches(sessionUuid);
    this.clock.stop(this.nowMonotonicMs());
    await this.activityRepo.discardActivity(this.userId, this.activityId!, this.activityVersion);
    await this.indoorRepo.deleteIndoorSessionData(this.sportType, sessionUuid);
    this.clearMemoryState();
    this.emit(null);
  }

  async restoreInterruptedSession(sessionUuid: string): Promise<LiveIndoorSnapshot | null> {
    const active = await this.activityRepo.getActiveSession(this.userId);
    if (!active || active.sessionUuid !== sessionUuid || active.engineType !== 'indoor_manual') {
      return null;
    }
    const activity = active.activityId
      ? await this.activityRepo.getActivityById(this.userId, active.activityId)
      : await this.activityRepo.getActivityByClientId(this.userId, active.clientActivityId);
    if (!activity) {
      return null;
    }

    this.sessionUuid = active.sessionUuid;
    this.activityId = activity.id;
    this.clientActivityId = activity.clientActivityId;
    this.startedAtUtc = active.startedAtUtc;
    this.activityVersion = activity.version;
    this.sportType = active.sportType as IndoorManualActivity;
    this.title = activity.title;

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

    if (this.sportType === 'gym') {
      const loaded = await this.indoorRepo.loadGymWorkout(sessionUuid);
      this.exercises = loaded.exercises;
      this.restTimer = loaded.restTimer
        ? syncRestTimerState(loaded.restTimer, this.nowUtc().getTime())
        : createRestTimer(DEFAULT_REST_TIMER_SECONDS);
    } else {
      const loaded = await this.indoorRepo.loadSwimSession(sessionUuid);
      if (loaded) {
        this.poolLengthValue = loaded.poolLengthValue;
        this.poolLengthUnit = loaded.poolLengthUnit;
        this.poolLengthMeters = loaded.poolLengthMeters;
        this.entryMode = loaded.entryMode;
        this.laps = loaded.laps;
        this.lastLapMarkElapsedSec = loaded.laps.reduce(
          (sum, l) => sum + l.lapDurationSeconds,
          0,
        );
      }
    }

    await this.persistActiveSession();
    const snap = this.getCurrentSnapshot()!;
    this.emit(snap);
    return snap;
  }

  getCurrentSnapshot(): LiveIndoorSnapshot | null {
    if (!this.sessionUuid || !this.activityId) {
      return null;
    }
    return this.sportType === 'gym' ? this.buildGymSnapshot() : this.buildSwimSnapshot();
  }

  // --- Internal helpers ---

  private buildGymSnapshot(overrideElapsed?: number, overridePaused?: number): LiveGymSnapshot {
    const times = this.clock.getSnapshot(this.nowMonotonicMs());
    this.restTimer = syncRestTimerState(this.restTimer, this.nowUtc().getTime());
    return {
      kind: 'gym',
      sessionUuid: this.sessionUuid ?? '',
      activityId: this.activityId ?? '',
      title: this.title,
      status: this.status,
      elapsedSeconds: overrideElapsed ?? times.elapsedSeconds,
      pausedSeconds: overridePaused ?? times.pausedSeconds,
      exercises: this.exercises,
      restTimer: this.restTimer,
      summary: computeGymWorkoutSummary(this.exercises),
    };
  }

  private buildSwimSnapshot(overrideElapsed?: number, overridePaused?: number): LiveSwimSnapshot {
    const times = this.clock.getSnapshot(this.nowMonotonicMs());
    const elapsedSeconds = overrideElapsed ?? times.elapsedSeconds;
    return {
      kind: 'swimming',
      sessionUuid: this.sessionUuid ?? '',
      activityId: this.activityId ?? '',
      title: this.title,
      status: this.status,
      elapsedSeconds,
      pausedSeconds: overridePaused ?? times.pausedSeconds,
      poolLengthValue: this.poolLengthValue,
      poolLengthUnit: this.poolLengthUnit,
      poolLengthMeters: this.poolLengthMeters,
      entryMode: this.entryMode,
      laps: this.laps,
      summary: computeSwimSummary({
        poolLengthValue: this.poolLengthValue,
        poolLengthUnit: this.poolLengthUnit,
        laps: this.laps,
        durationSeconds: elapsedSeconds,
      }),
    };
  }

  private toGymDraft(): GymWorkoutDraft {
    const exercises: GymExerciseDraft[] = this.exercises.map((ex) => ({
      exerciseId: ex.exerciseCatalogId,
      exerciseName: ex.exerciseName,
      exerciseOrder: ex.exerciseOrder,
      restSeconds: ex.restSeconds,
      notes: ex.notes,
      sets: ex.sets.map((s) => ({
        setOrder: s.setOrder,
        reps: s.reps,
        weightKg: s.weightKg,
        isBodyweight: s.isBodyweight,
        completed: s.completed,
        displayUnitHint: s.weightUnit,
      })),
    }));
    return {
      kind: 'gym',
      durationSeconds: this.clock.getSnapshot(this.nowMonotonicMs()).elapsedSeconds,
      exercises,
    };
  }

  private toSwimDraft(): SwimSessionDraft {
    const elapsed = this.clock.getSnapshot(this.nowMonotonicMs()).elapsedSeconds;
    const summary = computeSwimSummary({
      poolLengthValue: this.poolLengthValue,
      poolLengthUnit: this.poolLengthUnit,
      laps: this.laps,
      durationSeconds: elapsed,
    });
    return {
      kind: 'swimming',
      poolLengthValue: this.poolLengthValue,
      poolLengthUnit: this.poolLengthUnit,
      poolLengthMeters: this.poolLengthMeters,
      lapCount: summary.completedLaps,
      distanceMeters: summary.totalDistanceMeters,
      durationSeconds: elapsed,
      entryMode: this.entryMode,
    };
  }

  private async assertNoConflictingSession(sessionUuid: string): Promise<void> {
    const existing = await this.activityRepo.getActiveSession(this.userId);
    if (existing && existing.sessionUuid !== sessionUuid) {
      throw new ActiveIndoorSessionExistsError(existing.sessionUuid);
    }
    if (
      this.sessionUuid &&
      this.sessionUuid !== sessionUuid &&
      (this.status === 'in_progress' || this.status === 'paused')
    ) {
      throw new ActiveIndoorSessionExistsError(this.sessionUuid);
    }
  }

  private assertSessionMatches(sessionUuid: string): void {
    if (this.sessionUuid !== sessionUuid || !this.activityId) {
      throw new Error(`No active indoor session matches "${sessionUuid}".`);
    }
  }

  private assertGymActive(): void {
    if (!this.sessionUuid || !this.activityId || this.sportType !== 'gym') {
      throw new Error('No active gym workout session.');
    }
  }

  private assertSwimActive(): void {
    if (!this.sessionUuid || !this.activityId || this.sportType !== 'swimming') {
      throw new Error('No active swimming session.');
    }
  }

  private async persistGymAndHeartbeat(): Promise<void> {
    if (!this.sessionUuid) return;
    await this.indoorRepo.replaceGymWorkout(
      this.sessionUuid,
      this.activityId,
      this.exercises,
      this.restTimer,
    );
    await this.persistActiveSession();
  }

  private async persistActiveSession(): Promise<void> {
    if (
      !this.sessionUuid ||
      !this.clientActivityId ||
      (this.status !== 'in_progress' && this.status !== 'paused')
    ) {
      return;
    }
    const times = this.clock.getSnapshot(this.nowMonotonicMs());
    await this.activityRepo.saveActiveSession({
      sessionUuid: this.sessionUuid,
      userId: this.userId,
      clientActivityId: this.clientActivityId,
      activityId: this.activityId,
      sportType: this.sportType,
      engineType: 'indoor_manual',
      status: this.status,
      startedAtUtc: this.startedAtUtc ?? this.nowUtc().toISOString(),
      localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      elapsedSeconds: times.elapsedSeconds,
      pausedSeconds: times.pausedSeconds,
      lastHeartbeatUtc: this.nowUtc().toISOString(),
      draft: {},
    });
  }

  private clearMemoryState(): void {
    this.sessionUuid = null;
    this.activityId = null;
    this.clientActivityId = null;
    this.startedAtUtc = null;
    this.activityVersion = 1;
    this.exercises = [];
    this.laps = [];
    this.lastLapMarkElapsedSec = 0;
  }

  private emit(snapshot: LiveIndoorSnapshot | null): void {
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
