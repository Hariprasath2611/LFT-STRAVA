import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  DEFAULT_USER_PREFERENCES,
  type DistanceUnit,
  type ElevationUnit,
  type MassUnit,
  type RouteMaskingRadiusMeters,
} from '@lft-strava/shared';
import { PreferencesApi } from '../../services/api/preferencesApi';
import { logger } from '../../services/logger';
import {
  LocalPreferencesRepository,
  type LocalPreferencesPatch,
  type LocalPreferencesRecord,
} from '../../services/storage/localPreferencesRepository';
import { openLocalDatabase } from '../../services/storage/sqlite';
import { syncUserPreferences } from '../../services/sync/preferencesSync';
import { useAuth } from '../auth/AuthContext';

export interface AppPreferencesValue {
  distanceUnit: DistanceUnit;
  elevationUnit: ElevationUnit;
  gymMassUnit: MassUnit;
  notificationsEnabled: boolean;
  reduceMotion: boolean;
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
  isLoading: boolean;
  isSyncing: boolean;
  isDirty: boolean;
  error: string | null;
  setDistanceUnit: (unit: DistanceUnit) => void;
  setElevationUnit: (unit: ElevationUnit) => void;
  setGymMassUnit: (unit: MassUnit) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setReduceMotion: (enabled: boolean) => void;
  setHideRouteStartEnd: (enabled: boolean) => void;
  setMaskRadiusM: (radius: RouteMaskingRadiusMeters) => void;
  syncNow: () => Promise<void>;
}

interface PreferencesSnapshot {
  distanceUnit: DistanceUnit;
  elevationUnit: ElevationUnit;
  gymMassUnit: MassUnit;
  notificationsEnabled: boolean;
  reduceMotion: boolean;
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
  dirty: boolean;
}

const DEFAULT_SNAPSHOT: PreferencesSnapshot = {
  distanceUnit: DEFAULT_USER_PREFERENCES.distanceUnit,
  elevationUnit: DEFAULT_USER_PREFERENCES.elevationUnit,
  gymMassUnit: DEFAULT_USER_PREFERENCES.gymMassUnit,
  notificationsEnabled: DEFAULT_USER_PREFERENCES.notificationsEnabled,
  reduceMotion: DEFAULT_USER_PREFERENCES.reduceMotion,
  hideRouteStartEnd: true,
  maskRadiusM: DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  dirty: false,
};

function toSnapshot(record: LocalPreferencesRecord): PreferencesSnapshot {
  return {
    distanceUnit: record.distanceUnit,
    elevationUnit: record.elevationUnit,
    gymMassUnit: record.gymMassUnit,
    notificationsEnabled: record.notificationsEnabled,
    reduceMotion: record.reduceMotion,
    hideRouteStartEnd: record.hideRouteStartEnd,
    maskRadiusM: record.maskRadiusM,
    dirty: record.dirty,
  };
}

const PreferencesContext = createContext<AppPreferencesValue | null>(null);

/**
 * Persistent, user-scoped preferences context backed by SQLite `local_preferences` (v8)
 * and synchronized offline-first with `/api/v1/profiles/me/preferences`.
 * Falls back cleanly to defaults while signed out without touching any user's local rows.
 */
export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { status, internalUserId, identityStatus, getApiClient } = useAuth();
  const [prefs, setPrefs] = useState<PreferencesSnapshot>(DEFAULT_SNAPSHOT);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const repoRef = useRef<LocalPreferencesRepository | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const pendingResyncRef = useRef(false);
  const prefsRef = useRef<PreferencesSnapshot>(DEFAULT_SNAPSHOT);

  prefsRef.current = prefs;

  const verifiedUserId =
    status === 'authenticated' && identityStatus === 'verified' && internalUserId
      ? internalUserId
      : null;

  const ensureRepo = useCallback(async (): Promise<LocalPreferencesRepository> => {
    if (repoRef.current) {
      return repoRef.current;
    }
    const db = await openLocalDatabase();
    const repo = new LocalPreferencesRepository(db);
    repoRef.current = repo;
    return repo;
  }, []);

  const syncNow = useCallback(async (): Promise<void> => {
    if (!verifiedUserId) {
      return;
    }
    if (syncPromiseRef.current) {
      pendingResyncRef.current = true;
      return syncPromiseRef.current;
    }

    const userId = verifiedUserId;
    const run = (async () => {
      setIsSyncing(true);
      try {
        const repo = await ensureRepo();
        const api = new PreferencesApi(getApiClient());
        do {
          pendingResyncRef.current = false;
          const result = await syncUserPreferences({ userId, repo, api });
          if (activeUserIdRef.current !== userId) {
            return;
          }
          if (result.record) {
            setPrefs(toSnapshot(result.record));
          }
          if (result.outcome === 'offline_error') {
            setError(null);
            logger.info('Preferences sync deferred (offline or API unavailable)', {
              error: result.error,
            });
            break;
          }
          setError(null);
        } while (pendingResyncRef.current && activeUserIdRef.current === userId);
      } catch (err) {
        if (activeUserIdRef.current === userId) {
          const message = err instanceof Error ? err.message : 'Unable to sync preferences.';
          setError(message);
          logger.error('Preferences sync failed unexpectedly', { error: message });
        }
      } finally {
        if (activeUserIdRef.current === userId) {
          setIsSyncing(false);
        }
        syncPromiseRef.current = null;
        pendingResyncRef.current = false;
      }
    })();

    syncPromiseRef.current = run;
    return run;
  }, [ensureRepo, getApiClient, verifiedUserId]);

  useEffect(() => {
    activeUserIdRef.current = verifiedUserId;
    syncPromiseRef.current = null;

    if (!verifiedUserId) {
      setPrefs(DEFAULT_SNAPSHOT);
      setIsLoading(false);
      setIsSyncing(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    void (async () => {
      try {
        const repo = await ensureRepo();
        const stored = await repo.get(verifiedUserId);
        if (cancelled || activeUserIdRef.current !== verifiedUserId) {
          return;
        }
        setPrefs(stored ? toSnapshot(stored) : DEFAULT_SNAPSHOT);
      } catch (err) {
        if (!cancelled && activeUserIdRef.current === verifiedUserId) {
          const message =
            err instanceof Error ? err.message : 'Unable to load saved preferences.';
          setError(message);
          logger.error('Failed to load local preferences', { error: message });
        }
      } finally {
        if (!cancelled && activeUserIdRef.current === verifiedUserId) {
          setIsLoading(false);
        }
      }

      if (!cancelled && activeUserIdRef.current === verifiedUserId) {
        await syncNow();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ensureRepo, syncNow, verifiedUserId]);

  useEffect(() => {
    if (!verifiedUserId) {
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && prefsRef.current.dirty) {
        void syncNow();
      }
    });
    return () => sub.remove();
  }, [syncNow, verifiedUserId]);

  const applyPatch = useCallback(
    (patch: LocalPreferencesPatch) => {
      setPrefs((prev) => ({
        ...prev,
        ...(patch.distanceUnit !== undefined ? { distanceUnit: patch.distanceUnit } : {}),
        ...(patch.elevationUnit !== undefined ? { elevationUnit: patch.elevationUnit } : {}),
        ...(patch.gymMassUnit !== undefined ? { gymMassUnit: patch.gymMassUnit } : {}),
        ...(patch.notificationsEnabled !== undefined
          ? { notificationsEnabled: patch.notificationsEnabled }
          : {}),
        ...(patch.reduceMotion !== undefined ? { reduceMotion: patch.reduceMotion } : {}),
        ...(patch.hideRouteStartEnd !== undefined
          ? { hideRouteStartEnd: patch.hideRouteStartEnd }
          : {}),
        ...(patch.maskRadiusM !== undefined ? { maskRadiusM: patch.maskRadiusM } : {}),
      }));

      const userId = verifiedUserId;
      if (!userId) {
        return;
      }

      void (async () => {
        try {
          const repo = await ensureRepo();
          const { record, syncedFieldChanged } = await repo.saveLocalUpdate(userId, patch);
          if (activeUserIdRef.current !== userId) {
            return;
          }
          setPrefs(toSnapshot(record));
          setError(null);
          if (syncedFieldChanged) {
            await syncNow();
          }
        } catch (err) {
          if (activeUserIdRef.current === userId) {
            const message =
              err instanceof Error ? err.message : 'Unable to save preference locally.';
            setError(message);
            logger.error('Failed to persist preference update', { error: message });
          }
        }
      })();
    },
    [ensureRepo, syncNow, verifiedUserId],
  );

  const setDistanceUnit = useCallback(
    (unit: DistanceUnit) => applyPatch({ distanceUnit: unit }),
    [applyPatch],
  );
  const setElevationUnit = useCallback(
    (unit: ElevationUnit) => applyPatch({ elevationUnit: unit }),
    [applyPatch],
  );
  const setGymMassUnit = useCallback(
    (unit: MassUnit) => applyPatch({ gymMassUnit: unit }),
    [applyPatch],
  );
  const setNotificationsEnabled = useCallback(
    (enabled: boolean) => applyPatch({ notificationsEnabled: enabled }),
    [applyPatch],
  );
  const setReduceMotion = useCallback(
    (enabled: boolean) => applyPatch({ reduceMotion: enabled }),
    [applyPatch],
  );
  const setHideRouteStartEnd = useCallback(
    (enabled: boolean) => applyPatch({ hideRouteStartEnd: enabled }),
    [applyPatch],
  );
  const setMaskRadiusM = useCallback(
    (radius: RouteMaskingRadiusMeters) => applyPatch({ maskRadiusM: radius }),
    [applyPatch],
  );

  const value = useMemo<AppPreferencesValue>(
    () => ({
      distanceUnit: prefs.distanceUnit,
      elevationUnit: prefs.elevationUnit,
      gymMassUnit: prefs.gymMassUnit,
      notificationsEnabled: prefs.notificationsEnabled,
      reduceMotion: prefs.reduceMotion,
      hideRouteStartEnd: prefs.hideRouteStartEnd,
      maskRadiusM: prefs.maskRadiusM,
      isLoading,
      isSyncing,
      isDirty: prefs.dirty,
      error,
      setDistanceUnit,
      setElevationUnit,
      setGymMassUnit,
      setNotificationsEnabled,
      setReduceMotion,
      setHideRouteStartEnd,
      setMaskRadiusM,
      syncNow,
    }),
    [
      error,
      isLoading,
      isSyncing,
      prefs,
      setDistanceUnit,
      setElevationUnit,
      setGymMassUnit,
      setHideRouteStartEnd,
      setMaskRadiusM,
      setNotificationsEnabled,
      setReduceMotion,
      syncNow,
    ],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function useAppPreferences(): AppPreferencesValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('useAppPreferences must be used inside a PreferencesProvider.');
  }
  return ctx;
}
