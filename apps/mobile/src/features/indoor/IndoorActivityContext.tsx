import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ExerciseCategory,
  ExerciseEquipmentType,
  SwimPoolUnit,
} from '@lft-strava/shared';
import { createExercisesApi } from '../../services/api/exercisesApi';
import { logger } from '../../services/logger';
import { generateSecureUuid } from '../../services/random';
import type { LocalCustomExerciseRecord } from '../../services/storage/localCustomExerciseRepository';
import { syncCustomExercises } from '../../services/sync/customExerciseSync';
import { useActivityData } from '../activity/ActivityDataContext';
import { useAuth } from '../auth/AuthContext';
import type { StarterExercise } from './exerciseCatalog';
import type { GymSetInput } from './gymDomain';
import {
  IndoorManualEngine,
  type LiveGymSnapshot,
  type LiveIndoorSnapshot,
  type LiveSwimSnapshot,
} from './indoorManualEngine';
import type { ManualSwimInput } from './swimmingDomain';

export interface CreateCustomExerciseInput {
  name: string;
  category: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
  defaultBodyweight?: boolean;
}

export interface IndoorActivityContextValue {
  snapshot: LiveIndoorSnapshot | null;
  lastCompletedSummary: LiveIndoorSnapshot | null;
  customExercises: LocalCustomExerciseRecord[];
  isBusy: boolean;
  error: string | null;
  clearError: () => void;
  clearSummary: () => void;
  loadCustomExercises: () => Promise<LocalCustomExerciseRecord[]>;
  createCustomExercise: (input: CreateCustomExerciseInput) => Promise<LocalCustomExerciseRecord>;
  syncCustomExercisesNow: () => Promise<void>;
  startGymWorkout: (title?: string) => Promise<LiveGymSnapshot>;
  startSwimSession: (params: {
    poolLengthValue: number;
    poolLengthUnit: SwimPoolUnit;
    title?: string;
    entryMode?: 'live_timer' | 'manual';
  }) => Promise<LiveSwimSnapshot>;
  saveManualSwimSession: (
    sessionUuid: string,
    input: ManualSwimInput,
  ) => Promise<{ activityId: string; snapshot: LiveSwimSnapshot }>;
  restoreSession: (sessionUuid: string) => Promise<LiveIndoorSnapshot | null>;
  addExercise: (starter: StarterExercise) => Promise<void>;
  removeExercise: (exerciseRowId: string) => Promise<void>;
  reorderExercise: (exerciseRowId: string, direction: 'up' | 'down') => Promise<void>;
  addSet: (exerciseRowId: string, input: GymSetInput) => Promise<void>;
  updateSet: (exerciseRowId: string, setId: string, input: GymSetInput) => Promise<void>;
  deleteSet: (exerciseRowId: string, setId: string) => Promise<void>;
  setRestTimerDuration: (seconds: number) => Promise<void>;
  startRest: () => Promise<void>;
  pauseRest: () => Promise<void>;
  resumeRest: () => Promise<void>;
  resetRest: () => Promise<void>;
  addSwimLap: (explicitDurationSec?: number) => Promise<void>;
  undoLastSwimLap: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  finishRecording: () => Promise<LiveIndoorSnapshot | null>;
  discardRecording: () => Promise<void>;
}

const IndoorActivityContext = createContext<IndoorActivityContextValue | null>(null);

export function IndoorActivityProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { internalUserId, identityStatus, getApiClient } = useAuth();
  const { getRepositories, refresh } = useActivityData();
  const engineRef = useRef<IndoorManualEngine | null>(null);
  const engineUserRef = useRef<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const [snapshot, setSnapshot] = useState<LiveIndoorSnapshot | null>(null);
  const [lastCompletedSummary, setLastCompletedSummary] = useState<LiveIndoorSnapshot | null>(null);
  const [customExercises, setCustomExercises] = useState<LocalCustomExerciseRecord[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verifiedUserId =
    identityStatus === 'verified' && internalUserId ? internalUserId : null;

  const ensureEngine = useCallback(async (): Promise<IndoorManualEngine> => {
    if (!verifiedUserId) {
      throw new Error(
        'Connect to the internet once to verify your account before recording an indoor workout.',
      );
    }
    if (engineRef.current && engineUserRef.current === verifiedUserId) {
      return engineRef.current;
    }

    unsubRef.current?.();
    const { activityRepo, indoorRepo } = await getRepositories();
    const engine = new IndoorManualEngine({
      userId: verifiedUserId,
      activityRepo,
      indoorRepo,
    });
    unsubRef.current = engine.subscribe((next) => setSnapshot(next));
    engineRef.current = engine;
    engineUserRef.current = verifiedUserId;
    return engine;
  }, [getRepositories, verifiedUserId]);

  const loadCustomExercises = useCallback(async (): Promise<LocalCustomExerciseRecord[]> => {
    if (!verifiedUserId) {
      setCustomExercises([]);
      return [];
    }
    const { customExerciseRepo } = await getRepositories();
    const rows = await customExerciseRepo.listByUser(verifiedUserId);
    setCustomExercises(rows);
    return rows;
  }, [getRepositories, verifiedUserId]);

  const syncCustomExercisesNow = useCallback(async (): Promise<void> => {
    if (!verifiedUserId) {
      return;
    }
    try {
      const { customExerciseRepo } = await getRepositories();
      await syncCustomExercises({
        userId: verifiedUserId,
        repo: customExerciseRepo,
        api: createExercisesApi(getApiClient()),
      });
      const updated = await customExerciseRepo.listByUser(verifiedUserId);
      setCustomExercises(updated);
    } catch (err) {
      logger.warn('Unable to sync custom exercises right now', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [getApiClient, getRepositories, verifiedUserId]);

  const createCustomExercise = useCallback(
    async (input: CreateCustomExerciseInput): Promise<LocalCustomExerciseRecord> => {
      if (!verifiedUserId) {
        throw new Error('Sign in and verify your account before creating custom exercises.');
      }
      const { customExerciseRepo } = await getRepositories();
      const created = await customExerciseRepo.createLocal({
        id: generateSecureUuid(),
        userId: verifiedUserId,
        name: input.name,
        category: input.category,
        equipmentType: input.equipmentType,
        defaultBodyweight: input.defaultBodyweight,
      });
      const rows = await customExerciseRepo.listByUser(verifiedUserId);
      setCustomExercises(rows);
      // Best-effort non-blocking server push; failure leaves row saved locally as pending/failed.
      void syncCustomExercisesNow();
      return created;
    },
    [getRepositories, syncCustomExercisesNow, verifiedUserId],
  );

  // Load persisted local custom exercises whenever the verified user changes.
  useEffect(() => {
    if (!verifiedUserId) {
      setCustomExercises([]);
      return;
    }
    void loadCustomExercises().catch((err) => {
      logger.warn('Failed to load local custom exercises', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, [loadCustomExercises, verifiedUserId]);

  // Lightweight 1 Hz UI display tick only when workout active or rest timer running.
  const shouldTick =
    snapshot?.status === 'in_progress' ||
    (snapshot?.kind === 'gym' && snapshot.restTimer.status === 'running');

  useEffect(() => {
    if (!shouldTick) return;
    const timer = setInterval(() => {
      const next = engineRef.current?.getCurrentSnapshot() ?? null;
      if (next) {
        setSnapshot(next);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [shouldTick]);

  useEffect(() => {
    return () => {
      unsubRef.current?.();
    };
  }, []);

  const runAction = useCallback(async <T,>(fn: (engine: IndoorManualEngine) => Promise<T>): Promise<T> => {
    setIsBusy(true);
    setError(null);
    try {
      const engine = await ensureEngine();
      return await fn(engine);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Indoor workout operation failed.';
      setError(msg);
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [ensureEngine]);

  const value = useMemo<IndoorActivityContextValue>(
    () => ({
      snapshot,
      lastCompletedSummary,
      customExercises,
      isBusy,
      error,
      clearError: () => setError(null),
      clearSummary: () => setLastCompletedSummary(null),
      loadCustomExercises,
      createCustomExercise,
      syncCustomExercisesNow,
      startGymWorkout: async (title) => {
        setLastCompletedSummary(null);
        const snap = await runAction((e) => e.startGymWorkout(generateSecureUuid(), title));
        await refresh();
        return snap;
      },
      startSwimSession: async (params) => {
        setLastCompletedSummary(null);
        const snap = await runAction((e) =>
          e.startSwimSession({ ...params, sessionUuid: generateSecureUuid() }),
        );
        await refresh();
        return snap;
      },
      saveManualSwimSession: async (sessionUuid, input) => {
        const res = await runAction((e) => e.saveManualSwimSession(sessionUuid, input));
        setLastCompletedSummary(res.snapshot);
        await refresh();
        return res;
      },
      restoreSession: async (sessionUuid) => {
        setLastCompletedSummary(null);
        return runAction((e) => e.restoreInterruptedSession(sessionUuid));
      },
      addExercise: async (starter) => {
        await runAction((e) => e.addExercise(starter));
      },
      removeExercise: async (id) => {
        await runAction((e) => e.removeExercise(id));
      },
      reorderExercise: async (id, dir) => {
        await runAction((e) => e.reorderExercise(id, dir));
      },
      addSet: async (exId, input) => {
        await runAction((e) => e.addSet(exId, input));
      },
      updateSet: async (exId, setId, input) => {
        await runAction((e) => e.updateSet(exId, setId, input));
      },
      deleteSet: async (exId, setId) => {
        await runAction((e) => e.deleteSet(exId, setId));
      },
      setRestTimerDuration: async (sec) => {
        await runAction((e) => e.setRestTimerDuration(sec));
      },
      startRest: async () => {
        await runAction((e) => e.startRest());
      },
      pauseRest: async () => {
        await runAction((e) => e.pauseRest());
      },
      resumeRest: async () => {
        await runAction((e) => e.resumeRest());
      },
      resetRest: async () => {
        await runAction((e) => e.resetRest());
      },
      addSwimLap: async (sec) => {
        await runAction((e) => e.addSwimLap(sec));
      },
      undoLastSwimLap: async () => {
        await runAction((e) => e.undoLastSwimLap());
      },
      pauseRecording: async () => {
        if (!snapshot?.sessionUuid) return;
        await runAction((e) => e.pauseSession(snapshot.sessionUuid));
        await refresh();
      },
      resumeRecording: async () => {
        if (!snapshot?.sessionUuid) return;
        await runAction((e) => e.resumeSession(snapshot.sessionUuid));
        await refresh();
      },
      finishRecording: async () => {
        if (!snapshot?.sessionUuid) return null;
        const result = await runAction((e) => e.finishSession(snapshot.sessionUuid));
        setLastCompletedSummary(result.snapshot);
        await refresh();
        return result.snapshot;
      },
      discardRecording: async () => {
        if (!snapshot?.sessionUuid) return;
        await runAction((e) => e.discardSession(snapshot.sessionUuid));
        setLastCompletedSummary(null);
        await refresh();
      },
    }),
    [
      createCustomExercise,
      customExercises,
      error,
      isBusy,
      lastCompletedSummary,
      loadCustomExercises,
      refresh,
      runAction,
      snapshot,
      syncCustomExercisesNow,
    ],
  );

  return (
    <IndoorActivityContext.Provider value={value}>{children}</IndoorActivityContext.Provider>
  );
}

export function useIndoorActivity(): IndoorActivityContextValue {
  const ctx = useContext(IndoorActivityContext);
  if (!ctx) {
    throw new Error('useIndoorActivity must be used inside an IndoorActivityProvider.');
  }
  return ctx;
}
