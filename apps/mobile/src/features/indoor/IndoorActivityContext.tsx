import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SwimPoolUnit } from '@lft-strava/shared';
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

function generateSessionUuid(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random UUID generator is unavailable.');
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface IndoorActivityContextValue {
  snapshot: LiveIndoorSnapshot | null;
  lastCompletedSummary: LiveIndoorSnapshot | null;
  isBusy: boolean;
  error: string | null;
  clearError: () => void;
  clearSummary: () => void;
  startGymWorkout: (title?: string) => Promise<LiveGymSnapshot>;
  startSwimSession: (params: {
    poolLengthValue: number;
    poolLengthUnit: SwimPoolUnit;
    title?: string;
    entryMode?: 'live_timer' | 'manual';
  }) => Promise<LiveSwimSnapshot>;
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
  const { user } = useAuth();
  const { getRepositories, refresh } = useActivityData();
  const engineRef = useRef<IndoorManualEngine | null>(null);
  const engineUserRef = useRef<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const [snapshot, setSnapshot] = useState<LiveIndoorSnapshot | null>(null);
  const [lastCompletedSummary, setLastCompletedSummary] = useState<LiveIndoorSnapshot | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ensureEngine = useCallback(async (): Promise<IndoorManualEngine> => {
    if (!user?.id) {
      throw new Error('Sign in is required before recording an indoor workout.');
    }
    if (engineRef.current && engineUserRef.current === user.id) {
      return engineRef.current;
    }

    unsubRef.current?.();
    const { activityRepo, indoorRepo } = await getRepositories();
    const engine = new IndoorManualEngine({
      userId: user.id,
      activityRepo,
      indoorRepo,
    });
    unsubRef.current = engine.subscribe((next) => setSnapshot(next));
    engineRef.current = engine;
    engineUserRef.current = user.id;
    return engine;
  }, [getRepositories, user?.id]);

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
      isBusy,
      error,
      clearError: () => setError(null),
      clearSummary: () => setLastCompletedSummary(null),
      startGymWorkout: async (title) => {
        setLastCompletedSummary(null);
        const snap = await runAction((e) => e.startGymWorkout(generateSessionUuid(), title));
        await refresh();
        return snap;
      },
      startSwimSession: async (params) => {
        setLastCompletedSummary(null);
        const snap = await runAction((e) =>
          e.startSwimSession({ ...params, sessionUuid: generateSessionUuid() }),
        );
        await refresh();
        return snap;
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
    [error, isBusy, lastCompletedSummary, refresh, runAction, snapshot],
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
