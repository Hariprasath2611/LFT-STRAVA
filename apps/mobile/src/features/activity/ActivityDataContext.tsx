import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type {
  ActivityDomainRecord,
  ActivityHistoryFilter,
  LocalActiveSessionRecord,
  SyncQueueSummary,
} from '@lft-strava/shared';
import { logger } from '../../services/logger';
import { LocalActivityDetailRepository } from '../../services/storage/localActivityDetailRepository';
import { LocalActivityRepository } from '../../services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../../services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../../services/storage/localIndoorRepository';
import { openLocalDatabase, type SqliteExecutor } from '../../services/storage/sqlite';
import { ActivitySyncApi } from '../../services/sync/activitySyncApi';
import { ActivitySyncService } from '../../services/sync/activitySyncService';
import { SyncCoordinator } from '../../services/sync/syncCoordinator';
import {
  SyncQueueRepository,
  type SyncOutboxJob,
} from '../../services/sync/syncQueueRepository';
import type { ActivityDetailViewModel } from './activityDetailsDomain';
import type { PersonalRecordCandidate } from './performanceFoundation';
import { useAuth } from '../auth/AuthContext';

const EMPTY_SYNC_SUMMARY: SyncQueueSummary = {
  pending: 0,
  uploading: 0,
  retryWait: 0,
  failed: 0,
  conflict: 0,
  totalUnsynced: 0,
};

export interface ActivityDataContextValue {
  activities: ActivityDomainRecord[];
  syncSummary: SyncQueueSummary;
  interruptedSession: LocalActiveSessionRecord | null;
  isLoading: boolean;
  isSyncing: boolean;
  isOffline: boolean;
  lastSyncError: string | null;
  loadError: string | null;
  refresh: (filter?: ActivityHistoryFilter) => Promise<void>;
  syncNow: () => Promise<void>;
  retrySyncForActivity: (activityId: string) => Promise<void>;
  getLatestSyncJob: (activityId: string) => Promise<SyncOutboxJob | null>;
  listFiltered: (filter: ActivityHistoryFilter) => Promise<ActivityDomainRecord[]>;
  loadActivityDetail: (activityId: string) => Promise<ActivityDetailViewModel | null>;
  loadPersonalRecordCandidates: () => Promise<PersonalRecordCandidate[]>;
  getRepositories: () => Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
    syncQueueRepo: SyncQueueRepository;
  }>;
}

const ActivityDataContext = createContext<ActivityDataContextValue | null>(null);

export function ActivityDataProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { status, internalUserId, identityStatus, identityError, getApiClient } = useAuth();
  const dbRef = useRef<SqliteExecutor | null>(null);
  const repoRef = useRef<LocalActivityRepository | null>(null);
  const gpsRepoRef = useRef<LocalGpsPointRepository | null>(null);
  const indoorRepoRef = useRef<LocalIndoorRepository | null>(null);
  const syncQueueRepoRef = useRef<SyncQueueRepository | null>(null);
  const coordinatorRef = useRef<SyncCoordinator | null>(null);
  const openPromiseRef = useRef<Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
    syncQueueRepo: SyncQueueRepository;
  }> | null>(null);
  const coordinatorPromiseRef = useRef<Promise<SyncCoordinator> | null>(null);
  const syncNowPromiseRef = useRef<Promise<void> | null>(null);
  const activeUserIdRef = useRef<string | null>(null);

  const verifiedUserId =
    status === 'authenticated' && identityStatus === 'verified' && internalUserId
      ? internalUserId
      : null;
  activeUserIdRef.current = verifiedUserId;

  const [activities, setActivities] = useState<ActivityDomainRecord[]>([]);
  const [syncSummary, setSyncSummary] = useState<SyncQueueSummary>(EMPTY_SYNC_SUMMARY);
  const [interruptedSession, setInterruptedSession] = useState<LocalActiveSessionRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const ensureRepositories = useCallback(async (): Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
    syncQueueRepo: SyncQueueRepository;
  }> => {
    if (
      repoRef.current &&
      gpsRepoRef.current &&
      indoorRepoRef.current &&
      syncQueueRepoRef.current
    ) {
      return {
        activityRepo: repoRef.current,
        gpsPointRepo: gpsRepoRef.current,
        indoorRepo: indoorRepoRef.current,
        syncQueueRepo: syncQueueRepoRef.current,
      };
    }
    if (!openPromiseRef.current) {
      openPromiseRef.current = openLocalDatabase()
        .then((db) => {
          dbRef.current = db;
          const activityRepo = new LocalActivityRepository(db);
          const gpsPointRepo = new LocalGpsPointRepository(db);
          const indoorRepo = new LocalIndoorRepository(db);
          const syncQueueRepo = new SyncQueueRepository(db);
          repoRef.current = activityRepo;
          gpsRepoRef.current = gpsPointRepo;
          indoorRepoRef.current = indoorRepo;
          syncQueueRepoRef.current = syncQueueRepo;
          return { activityRepo, gpsPointRepo, indoorRepo, syncQueueRepo };
        })
        .catch((error) => {
          openPromiseRef.current = null;
          throw error;
        });
    }
    return openPromiseRef.current;
  }, []);

  const ensureCoordinator = useCallback(async (): Promise<SyncCoordinator> => {
    if (coordinatorRef.current) {
      return coordinatorRef.current;
    }
    if (!coordinatorPromiseRef.current) {
      coordinatorPromiseRef.current = ensureRepositories()
        .then(({ activityRepo, gpsPointRepo, indoorRepo, syncQueueRepo }) => {
          const api = new ActivitySyncApi(getApiClient());
          const service = new ActivitySyncService(
            syncQueueRepo,
            activityRepo,
            gpsPointRepo,
            indoorRepo,
            api,
          );
          const coordinator = new SyncCoordinator(
            syncQueueRepo,
            service,
            () => activeUserIdRef.current,
          );
          coordinatorRef.current = coordinator;
          return coordinator;
        })
        .catch((error) => {
          coordinatorPromiseRef.current = null;
          throw error;
        });
    }
    return coordinatorPromiseRef.current;
  }, [ensureRepositories, getApiClient]);

  useEffect(() => {
    return () => {
      const db = dbRef.current;
      dbRef.current = null;
      repoRef.current = null;
      gpsRepoRef.current = null;
      indoorRepoRef.current = null;
      syncQueueRepoRef.current = null;
      coordinatorRef.current = null;
      openPromiseRef.current = null;
      coordinatorPromiseRef.current = null;
      syncNowPromiseRef.current = null;
      void db?.closeAsync().catch(() => undefined);
    };
  }, []);

  const refresh = useCallback(
    async (filter?: ActivityHistoryFilter): Promise<void> => {
      if (!verifiedUserId) {
        setActivities([]);
        setSyncSummary(EMPTY_SYNC_SUMMARY);
        setInterruptedSession(null);
        setLastSyncError(null);
        setIsOffline(false);
        setLoadError(
          status === 'authenticated' && identityStatus === 'unavailable' ? identityError : null,
        );
        return;
      }

      setIsLoading(true);
      setLoadError(null);
      try {
        const { activityRepo: repo, syncQueueRepo } = await ensureRepositories();
        const recovery = await repo.recoverInterruptedState(verifiedUserId);
        const [rows, summary] = await Promise.all([
          repo.listActivities(verifiedUserId, filter),
          syncQueueRepo.getSummary(verifiedUserId),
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
    [ensureRepositories, identityError, identityStatus, status, verifiedUserId],
  );

  const syncNow = useCallback((): Promise<void> => {
    if (!verifiedUserId) {
      return Promise.resolve();
    }
    if (syncNowPromiseRef.current) {
      return syncNowPromiseRef.current;
    }

    const userId = verifiedUserId;
    const promise = (async () => {
      setIsSyncing(true);
      try {
        const coordinator = await ensureCoordinator();
        const report = await coordinator.syncNow();
        setSyncSummary(report.summary);
        setIsOffline(report.offlinePaused);
        setLastSyncError(report.lastError);
        const { activityRepo } = await ensureRepositories();
        const rows = await activityRepo.listActivities(userId);
        setActivities(rows);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Synchronization failed.';
        logger.error('Sync pass failed', { error: msg });
        setLastSyncError('Unable to sync right now. Saved workouts remain on this device.');
      } finally {
        setIsSyncing(false);
        syncNowPromiseRef.current = null;
      }
    })();

    syncNowPromiseRef.current = promise;
    return promise;
  }, [ensureCoordinator, ensureRepositories, verifiedUserId]);

  const retrySyncForActivity = useCallback(
    async (activityId: string): Promise<void> => {
      if (!verifiedUserId) {
        return;
      }
      if (syncNowPromiseRef.current) {
        await syncNowPromiseRef.current;
        return;
      }
      const { syncQueueRepo } = await ensureRepositories();
      const job = await syncQueueRepo.getLatestJobForActivity(verifiedUserId, activityId);
      if (!job) {
        return;
      }
      const userId = verifiedUserId;
      const promise = (async () => {
        setIsSyncing(true);
        try {
          const coordinator = await ensureCoordinator();
          const report = await coordinator.retryJob(job.opUuid);
          setSyncSummary(report.summary);
          setIsOffline(report.offlinePaused);
          setLastSyncError(report.lastError);
          const { activityRepo } = await ensureRepositories();
          const rows = await activityRepo.listActivities(userId);
          setActivities(rows);
        } finally {
          setIsSyncing(false);
          syncNowPromiseRef.current = null;
        }
      })();
      syncNowPromiseRef.current = promise;
      return promise;
    },
    [ensureCoordinator, ensureRepositories, verifiedUserId],
  );

  const getLatestSyncJob = useCallback(
    async (activityId: string): Promise<SyncOutboxJob | null> => {
      if (!verifiedUserId) {
        return null;
      }
      const { syncQueueRepo } = await ensureRepositories();
      return syncQueueRepo.getLatestJobForActivity(verifiedUserId, activityId);
    },
    [ensureRepositories, verifiedUserId],
  );

  const listFiltered = useCallback(
    async (filter: ActivityHistoryFilter): Promise<ActivityDomainRecord[]> => {
      if (!verifiedUserId) {
        return [];
      }
      const { activityRepo: repo } = await ensureRepositories();
      return repo.listActivities(verifiedUserId, filter);
    },
    [ensureRepositories, verifiedUserId],
  );

  const loadActivityDetail = useCallback(
    async (activityId: string): Promise<ActivityDetailViewModel | null> => {
      if (!verifiedUserId) {
        return null;
      }
      const { activityRepo, gpsPointRepo, indoorRepo } = await ensureRepositories();
      const loader = new LocalActivityDetailRepository(activityRepo, gpsPointRepo, indoorRepo);
      return loader.loadActivityDetail(verifiedUserId, activityId);
    },
    [ensureRepositories, verifiedUserId],
  );

  const loadPersonalRecordCandidates = useCallback(async (): Promise<PersonalRecordCandidate[]> => {
    if (!verifiedUserId) {
      return [];
    }
    const { activityRepo, gpsPointRepo, indoorRepo } = await ensureRepositories();
    const loader = new LocalActivityDetailRepository(activityRepo, gpsPointRepo, indoorRepo);
    return loader.loadPersonalRecordCandidates(verifiedUserId);
  }, [ensureRepositories, verifiedUserId]);

  useEffect(() => {
    void refresh().then(() => {
      if (verifiedUserId) {
        void syncNow();
      }
    });
  }, [refresh, syncNow, verifiedUserId]);

  // Trigger foreground sync when app returns to active state (no extra native deps).
  useEffect(() => {
    if (!verifiedUserId) {
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncNow();
      }
    });
    return () => sub.remove();
  }, [syncNow, verifiedUserId]);

  const value = useMemo<ActivityDataContextValue>(
    () => ({
      activities,
      syncSummary,
      interruptedSession,
      isLoading,
      isSyncing,
      isOffline,
      lastSyncError,
      loadError,
      refresh,
      syncNow,
      retrySyncForActivity,
      getLatestSyncJob,
      listFiltered,
      loadActivityDetail,
      loadPersonalRecordCandidates,
      getRepositories: ensureRepositories,
    }),
    [
      activities,
      ensureRepositories,
      getLatestSyncJob,
      interruptedSession,
      isLoading,
      isOffline,
      isSyncing,
      lastSyncError,
      listFiltered,
      loadActivityDetail,
      loadError,
      loadPersonalRecordCandidates,
      refresh,
      retrySyncForActivity,
      syncNow,
      syncSummary,
    ],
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
