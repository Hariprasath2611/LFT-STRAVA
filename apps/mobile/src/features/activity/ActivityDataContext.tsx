import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivityDomainRecord,
  ActivityHistoryFilter,
  LocalActiveSessionRecord,
  SyncQueueSummary,
} from '@lft-strava/shared';
import { logger } from '../../services/logger';
import { LocalActivityRepository } from '../../services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../../services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../../services/storage/localIndoorRepository';
import { openLocalDatabase, type SqliteExecutor } from '../../services/storage/sqlite';
import { useAuth } from '../auth/AuthContext';

const EMPTY_SYNC_SUMMARY: SyncQueueSummary = {
  pending: 0,
  uploading: 0,
  failed: 0,
  conflict: 0,
  totalUnsynced: 0,
};

export interface ActivityDataContextValue {
  activities: ActivityDomainRecord[];
  syncSummary: SyncQueueSummary;
  interruptedSession: LocalActiveSessionRecord | null;
  isLoading: boolean;
  loadError: string | null;
  refresh: (filter?: ActivityHistoryFilter) => Promise<void>;
  listFiltered: (filter: ActivityHistoryFilter) => Promise<ActivityDomainRecord[]>;
  getRepositories: () => Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
  }>;
}

const ActivityDataContext = createContext<ActivityDataContextValue | null>(null);

export function ActivityDataProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { user, status } = useAuth();
  const dbRef = useRef<SqliteExecutor | null>(null);
  const repoRef = useRef<LocalActivityRepository | null>(null);
  const gpsRepoRef = useRef<LocalGpsPointRepository | null>(null);
  const indoorRepoRef = useRef<LocalIndoorRepository | null>(null);

  const [activities, setActivities] = useState<ActivityDomainRecord[]>([]);
  const [syncSummary, setSyncSummary] = useState<SyncQueueSummary>(EMPTY_SYNC_SUMMARY);
  const [interruptedSession, setInterruptedSession] = useState<LocalActiveSessionRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const ensureRepositories = useCallback(async (): Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
  }> => {
    if (repoRef.current && gpsRepoRef.current && indoorRepoRef.current) {
      return {
        activityRepo: repoRef.current,
        gpsPointRepo: gpsRepoRef.current,
        indoorRepo: indoorRepoRef.current,
      };
    }
    const db = await openLocalDatabase();
    dbRef.current = db;
    const activityRepo = new LocalActivityRepository(db);
    const gpsPointRepo = new LocalGpsPointRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    repoRef.current = activityRepo;
    gpsRepoRef.current = gpsPointRepo;
    indoorRepoRef.current = indoorRepo;
    return { activityRepo, gpsPointRepo, indoorRepo };
  }, []);

  useEffect(() => {
    return () => {
      const db = dbRef.current;
      dbRef.current = null;
      repoRef.current = null;
      gpsRepoRef.current = null;
      indoorRepoRef.current = null;
      void db?.closeAsync().catch(() => undefined);
    };
  }, []);

  const refresh = useCallback(
    async (filter?: ActivityHistoryFilter): Promise<void> => {
      if (status !== 'authenticated' || !user?.id) {
        setActivities([]);
        setSyncSummary(EMPTY_SYNC_SUMMARY);
        setInterruptedSession(null);
        setLoadError(null);
        return;
      }

      setIsLoading(true);
      setLoadError(null);
      try {
        const { activityRepo: repo } = await ensureRepositories();
        const recovery = await repo.recoverInterruptedState(user.id);
        const [rows, summary] = await Promise.all([
          repo.listActivities(user.id, filter),
          repo.getSyncQueueSummary(user.id),
        ]);
        setInterruptedSession(recovery.interruptedSession);
        setActivities(rows);
        setSyncSummary(summary);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to read local activity storage.';
        logger.error('Failed to load local activity data', { error: message });
        setLoadError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [ensureRepositories, status, user?.id],
  );

  const listFiltered = useCallback(
    async (filter: ActivityHistoryFilter): Promise<ActivityDomainRecord[]> => {
      if (status !== 'authenticated' || !user?.id) {
        return [];
      }
      const { activityRepo: repo } = await ensureRepositories();
      return repo.listActivities(user.id, filter);
    },
    [ensureRepositories, status, user?.id],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<ActivityDataContextValue>(
    () => ({
      activities,
      syncSummary,
      interruptedSession,
      isLoading,
      loadError,
      refresh,
      listFiltered,
      getRepositories: ensureRepositories,
    }),
    [activities, ensureRepositories, interruptedSession, isLoading, listFiltered, loadError, refresh, syncSummary],
  );

  return <ActivityDataContext.Provider value={value}>{children}</ActivityDataContext.Provider>;
}

export function useActivityData(): ActivityDataContextValue {
  const ctx = useContext(ActivityDataContext);
  if (!ctx) {
    throw new Error('useActivityData must be used inside an ActivityDataProvider.');
  }
  return ctx;
}
