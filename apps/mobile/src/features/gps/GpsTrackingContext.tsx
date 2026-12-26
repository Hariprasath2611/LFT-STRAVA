import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { LocationPermissionStatus, OutdoorGpsActivity } from '@lft-strava/shared';
import { useActivityData } from '../activity/ActivityDataContext';
import { useAuth } from '../auth/AuthContext';
import { ExpoLocationProviderAdapter } from './locationProvider';
import { OutdoorGpsEngine, type LiveGpsSnapshot } from './outdoorGpsEngine';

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

export interface GpsTrackingContextValue {
  snapshot: LiveGpsSnapshot | null;
  permissionStatus: LocationPermissionStatus;
  isBusy: boolean;
  error: string | null;
  clearError: () => void;
  startOutdoorRecording: (sportType: OutdoorGpsActivity) => Promise<LiveGpsSnapshot>;
  restoreSession: (sessionUuid: string) => Promise<LiveGpsSnapshot | null>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  finishRecording: () => Promise<void>;
  discardRecording: () => Promise<void>;
}

const GpsTrackingContext = createContext<GpsTrackingContextValue | null>(null);

export function GpsTrackingProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { user } = useAuth();
  const { getRepositories, refresh } = useActivityData();
  const providerRef = useRef<ExpoLocationProviderAdapter | null>(null);
  const engineRef = useRef<OutdoorGpsEngine | null>(null);
  const engineUserRef = useRef<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const [snapshot, setSnapshot] = useState<LiveGpsSnapshot | null>(null);
  const [permissionStatus, setPermissionStatus] =
    useState<LocationPermissionStatus>('undetermined');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ensureEngine = useCallback(async (): Promise<OutdoorGpsEngine> => {
    if (!user?.id) {
      throw new Error('Sign in is required before starting GPS recording.');
    }
    if (engineRef.current && engineUserRef.current === user.id) {
      return engineRef.current;
    }

    unsubRef.current?.();
    const { activityRepo, gpsPointRepo } = await getRepositories();
    const provider = providerRef.current ?? new ExpoLocationProviderAdapter();
    providerRef.current = provider;

    const engine = new OutdoorGpsEngine({
      userId: user.id,
      activityRepo,
      gpsPointRepo,
      locationProvider: provider,
    });
    unsubRef.current = engine.subscribe((next) => setSnapshot(next));
    engineRef.current = engine;
    engineUserRef.current = user.id;
    return engine;
  }, [getRepositories, user?.id]);

  // Lightweight UI timer tick only while actively recording (no GPS math in React).
  useEffect(() => {
    if (!snapshot || snapshot.status !== 'in_progress' || !snapshot.sessionUuid) {
      return;
    }
    const timer = setInterval(() => {
      const engine = engineRef.current;
      if (engine) {
        void engine.getSnapshot(snapshot.sessionUuid).then((next) => {
          if (next) {
            setSnapshot(next);
          }
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [snapshot?.sessionUuid, snapshot?.status]);

  useEffect(() => {
    return () => {
      unsubRef.current?.();
      void providerRef.current?.stopTracking().catch(() => undefined);
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const startOutdoorRecording = useCallback(
    async (sportType: OutdoorGpsActivity): Promise<LiveGpsSnapshot> => {
      setIsBusy(true);
      setError(null);
      try {
        const engine = await ensureEngine();
        let perm = await engine.checkLocationPermission();
        if (perm === 'undetermined' || perm === 'denied') {
          perm = await engine.requestLocationPermission(false);
        }
        setPermissionStatus(perm);
        if (perm === 'granted_foreground') {
          // Request background escalation contextually on start; foreground still works if declined.
          const upgraded = await engine.requestLocationPermission(true);
          setPermissionStatus(upgraded);
        }
        const sessionUuid = generateSessionUuid();
        const started = await engine.startSession(sportType, sessionUuid);
        await refresh();
        return started;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start outdoor recording.';
        setError(msg);
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [ensureEngine, refresh],
  );

  const restoreSession = useCallback(
    async (sessionUuid: string): Promise<LiveGpsSnapshot | null> => {
      setIsBusy(true);
      setError(null);
      try {
        const engine = await ensureEngine();
        const restored = await engine.restoreInterruptedSession(sessionUuid);
        return restored;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to restore interrupted session.';
        setError(msg);
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [ensureEngine],
  );

  const pauseRecording = useCallback(async (): Promise<void> => {
    if (!engineRef.current || !snapshot?.sessionUuid) return;
    setIsBusy(true);
    try {
      await engineRef.current.pauseSession(snapshot.sessionUuid);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to pause recording.');
    } finally {
      setIsBusy(false);
    }
  }, [refresh, snapshot?.sessionUuid]);

  const resumeRecording = useCallback(async (): Promise<void> => {
    if (!engineRef.current || !snapshot?.sessionUuid) return;
    setIsBusy(true);
    setError(null);
    try {
      await engineRef.current.resumeSession(snapshot.sessionUuid);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resume recording.');
    } finally {
      setIsBusy(false);
    }
  }, [refresh, snapshot?.sessionUuid]);

  const finishRecording = useCallback(async (): Promise<void> => {
    if (!engineRef.current || !snapshot?.sessionUuid) return;
    setIsBusy(true);
    try {
      await engineRef.current.finishSession(snapshot.sessionUuid);
      setSnapshot(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish recording.');
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [refresh, snapshot?.sessionUuid]);

  const discardRecording = useCallback(async (): Promise<void> => {
    if (!engineRef.current || !snapshot?.sessionUuid) return;
    setIsBusy(true);
    try {
      await engineRef.current.discardSession(snapshot.sessionUuid);
      setSnapshot(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to discard recording.');
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [refresh, snapshot?.sessionUuid]);

  const value = useMemo<GpsTrackingContextValue>(
    () => ({
      snapshot,
      permissionStatus,
      isBusy,
      error,
      clearError,
      startOutdoorRecording,
      restoreSession,
      pauseRecording,
      resumeRecording,
      finishRecording,
      discardRecording,
    }),
    [
      clearError,
      discardRecording,
      error,
      finishRecording,
      isBusy,
      pauseRecording,
      permissionStatus,
      restoreSession,
      resumeRecording,
      snapshot,
      startOutdoorRecording,
    ],
  );

  return <GpsTrackingContext.Provider value={value}>{children}</GpsTrackingContext.Provider>;
}

export function useGpsTracking(): GpsTrackingContextValue {
  const ctx = useContext(GpsTrackingContext);
  if (!ctx) {
    throw new Error('useGpsTracking must be used inside a GpsTrackingProvider.');
  }
  return ctx;
}
