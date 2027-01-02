import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type {
  ActivityConflictRecord,
  ActivityDomainRecord,
  ActivityHistoryFilter,
  ActivityVisibility,
  ConflictMetadataValues,
  ConflictResolutionAction,
  LocalActiveSessionRecord,
  SyncQueueSummary,
} from '@lft-strava/shared';
import { logger } from '../../services/logger';
import { ConflictRepository } from '../../services/storage/conflictRepository';
import { LocalActivityDetailRepository } from '../../services/storage/localActivityDetailRepository';
import { LocalActivityRepository } from '../../services/storage/localActivityRepository';
import { LocalCustomExerciseRepository } from '../../services/storage/localCustomExerciseRepository';
import { LocalGpsPointRepository } from '../../services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../../services/storage/localIndoorRepository';
import { openLocalDatabase, type SqliteExecutor } from '../../services/storage/sqlite';
import { createExercisesApi } from '../../services/api/exercisesApi';
import { syncCustomExercises } from '../../services/sync/customExerciseSync';
import { ActivityDetailHydrationService } from '../../services/sync/activityDetailHydrationService';
import { ActivityPullSyncService } from '../../services/sync/activityPullSyncService';
import { ActivitySyncApi } from '../../services/sync/activitySyncApi';
import { ActivitySyncService } from '../../services/sync/activitySyncService';
import {
  ConflictResolutionService,
  type ResolveConflictResult,
} from '../../services/sync/conflictResolutionService';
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
  openConflicts: ActivityConflictRecord[];
  getOpenConflictForActivity: (activityId: string) => Promise<ActivityConflictRecord | null>;
  resolveConflict: (params: {
    conflictId: string;
    action: ConflictResolutionAction;
    mergedValues?: ConflictMetadataValues;
  }) => Promise<ResolveConflictResult | null>;
  dismissConflict: (conflictId: string) => Promise<void>;
  updateActivityMetadata: (
    activityId: string,
    patch: { title: string; notes: string | null; visibility: ActivityVisibility },
  ) => Promise<ActivityDomainRecord | null>;
  deleteActivity: (activityId: string) => Promise<ActivityDomainRecord | null>;
  listFiltered: (filter: ActivityHistoryFilter) => Promise<ActivityDomainRecord[]>;
  loadActivityDetail: (activityId: string) => Promise<ActivityDetailViewModel | null>;
  loadPersonalRecordCandidates: () => Promise<PersonalRecordCandidate[]>;
  getRepositories: () => Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
    syncQueueRepo: SyncQueueRepository;
    customExerciseRepo: LocalCustomExerciseRepository;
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
  const conflictRepoRef = useRef<ConflictRepository | null>(null);
  const customExerciseRepoRef = useRef<LocalCustomExerciseRepository | null>(null);
  const coordinatorRef = useRef<SyncCoordinator | null>(null);
  const openPromiseRef = useRef<Promise<{
    activityRepo: LocalActivityRepository;
    gpsPointRepo: LocalGpsPointRepository;
    indoorRepo: LocalIndoorRepository;
    syncQueueRepo: SyncQueueRepository;
    conflictRepo: ConflictRepository;
    customExerciseRepo: LocalCustomExerciseRepository;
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
  const [openConflicts, setOpenConflicts] = useState<ActivityConflictRecord[]>([]);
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
    conflictRepo: ConflictRepository;
    customExerciseRepo: LocalCustomExerciseRepository;
  }> => {
    if (
      repoRef.current &&
      gpsRepoRef.current &&
      indoorRepoRef.current &&
      syncQueueRepoRef.current &&
      conflictRepoRef.current &&
      customExerciseRepoRef.current
    ) {
      return {
        activityRepo: repoRef.current,
        gpsPointRepo: gpsRepoRef.current,
        indoorRepo: indoorRepoRef.current,
        syncQueueRepo: syncQueueRepoRef.current,
        conflictRepo: conflictRepoRef.current,
        customExerciseRepo: customExerciseRepoRef.current,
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
          const conflictRepo = new ConflictRepository(db);
          const customExerciseRepo = new LocalCustomExerciseRepository(db);
          repoRef.current = activityRepo;
          gpsRepoRef.current = gpsPointRepo;
          indoorRepoRef.current = indoorRepo;
          syncQueueRepoRef.current = syncQueueRepo;
          conflictRepoRef.current = conflictRepo;
          customExerciseRepoRef.current = customExerciseRepo;
          return {
            activityRepo,
            gpsPointRepo,
            indoorRepo,
            syncQueueRepo,
            conflictRepo,
            customExerciseRepo,
          };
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
        .then(({ activityRepo, gpsPointRepo, indoorRepo, syncQueueRepo, conflictRepo }) => {
          const api = new ActivitySyncApi(getApiClient());
          const service = new ActivitySyncService(
            syncQueueRepo,
            activityRepo,
            gpsPointRepo,
            indoorRepo,
            api,
            { conflictRepo },
          );
          const pullSyncService = dbRef.current
            ? new ActivityPullSyncService(dbRef.current, api)
            : undefined;
          const coordinator = new SyncCoordinator(
            syncQueueRepo,
            service,
            () => activeUserIdRef.current,
            Date.now,
            pullSyncService,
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
      conflictRepoRef.current = null;
      customExerciseRepoRef.current = null;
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
        setOpenConflicts([]);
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
        const { activityRepo: repo, syncQueueRepo, conflictRepo } = await ensureRepositories();
        const recovery = await repo.recoverInterruptedState(verifiedUserId);
        const [rows, summary, conflicts] = await Promise.all([
          repo.listActivities(verifiedUserId, filter),
          syncQueueRepo.getSummary(verifiedUserId),
          conflictRepo.listConflicts(verifiedUserId, { status: ['open', 'resolving'] }),
        ]);
        setInterruptedSession(recovery.interruptedSession);
        setActivities(rows);
        setSyncSummary(summary);
        setOpenConflicts(conflicts);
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
        const { activityRepo, conflictRepo, customExerciseRepo } = await ensureRepositories();
        // Best-effort custom exercise catalog sync isolated from activity sync outcome.
        if (!report.offlinePaused) {
          try {
            await syncCustomExercises({
              userId,
              repo: customExerciseRepo,
              api: createExercisesApi(getApiClient()),
            });
          } catch (exErr) {
            logger.warn('Custom exercise sync skipped', {
              error: exErr instanceof Error ? exErr.message : String(exErr),
            });
          }
        }
        const [rows, conflicts] = await Promise.all([
          activityRepo.listActivities(userId),
          conflictRepo.listConflicts(userId, { status: ['open', 'resolving'] }),
        ]);
        setActivities(rows);
        setOpenConflicts(conflicts);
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
  }, [ensureCoordinator, ensureRepositories, getApiClient, verifiedUserId]);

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

  const getOpenConflictForActivity = useCallback(
    async (activityId: string): Promise<ActivityConflictRecord | null> => {
      if (!verifiedUserId) {
        return null;
      }
      const { conflictRepo } = await ensureRepositories();
      return conflictRepo.getOpenConflictForActivity(verifiedUserId, activityId);
    },
    [ensureRepositories, verifiedUserId],
  );

  const resolveConflict = useCallback(
    async (params: {
      conflictId: string;
      action: ConflictResolutionAction;
      mergedValues?: ConflictMetadataValues;
    }): Promise<ResolveConflictResult | null> => {
      if (!verifiedUserId) {
        return null;
      }
      await ensureRepositories();
      if (!dbRef.current) {
        return null;
      }
      const resolver = new ConflictResolutionService(dbRef.current);
      const result = await resolver.resolveConflict({
        activeUserId: verifiedUserId,
        conflictId: params.conflictId,
        action: params.action,
        mergedValues: params.mergedValues,
      });
      await refresh();
      if (result.queuedOpUuid) {
        void syncNow();
      }
      return result;
    },
    [ensureRepositories, refresh, syncNow, verifiedUserId],
  );

  const dismissConflict = useCallback(
    async (conflictId: string): Promise<void> => {
      if (!verifiedUserId) {
        return;
      }
      await ensureRepositories();
      if (!dbRef.current) {
        return;
      }
      const resolver = new ConflictResolutionService(dbRef.current);
      await resolver.dismissConflict(verifiedUserId, conflictId);
      await refresh();
    },
    [ensureRepositories, refresh, verifiedUserId],
  );

  const updateActivityMetadata = useCallback(
    async (
      activityId: string,
      patch: { title: string; notes: string | null; visibility: ActivityVisibility },
    ): Promise<ActivityDomainRecord | null> => {
      if (!verifiedUserId) {
        return null;
      }
      const { activityRepo, conflictRepo } = await ensureRepositories();
      const openConflict = await conflictRepo.getOpenConflictForActivity(verifiedUserId, activityId);
      if (openConflict) {
        throw new Error('Resolve the sync conflict before editing this workout.');
      }
      const current = await activityRepo.getActivityById(verifiedUserId, activityId);
      if (!current) {
        throw new Error('Workout not found.');
      }
      const updated = await activityRepo.updateActivity(verifiedUserId, activityId, {
        expectedVersion: current.version,
        title: patch.title,
        notes: patch.notes,
        visibility: patch.visibility,
      });
      await refresh();
      void syncNow();
      return updated;
    },
    [ensureRepositories, refresh, syncNow, verifiedUserId],
  );

  const deleteActivity = useCallback(
    async (activityId: string): Promise<ActivityDomainRecord | null> => {
      if (!verifiedUserId) {
        return null;
      }
      const { activityRepo } = await ensureRepositories();
      const current = await activityRepo.getActivityById(verifiedUserId, activityId);
      if (!current) {
        throw new Error('Workout not found.');
      }
      const deleted = await activityRepo.softDeleteActivity(
        verifiedUserId,
        activityId,
        current.version,
      );
      await refresh();
      void syncNow();
      return deleted;
    },
    [ensureRepositories, refresh, syncNow, verifiedUserId],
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
      if (dbRef.current) {
        try {
          const hydrationService = new ActivityDetailHydrationService(
            dbRef.current,
            new ActivitySyncApi(getApiClient()),
          );
          await hydrationService.hydrateIfMissing(verifiedUserId, activityId);
        } catch {
          // Offline or transient detail fetch error: safely render locally persisted data.
        }
      }
      const loader = new LocalActivityDetailRepository(activityRepo, gpsPointRepo, indoorRepo);
      return loader.loadActivityDetail(verifiedUserId, activityId);
    },
    [ensureRepositories, getApiClient, verifiedUserId],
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
      openConflicts,
      getOpenConflictForActivity,
      resolveConflict,
      dismissConflict,
      updateActivityMetadata,
      deleteActivity,
      listFiltered,
      loadActivityDetail,
      loadPersonalRecordCandidates,
      getRepositories: ensureRepositories,
    }),
    [
      activities,
      deleteActivity,
      dismissConflict,
      ensureRepositories,
      getLatestSyncJob,
      getOpenConflictForActivity,
      interruptedSession,
      isLoading,
      isOffline,
      isSyncing,
      lastSyncError,
      listFiltered,
      loadActivityDetail,
      loadError,
      loadPersonalRecordCandidates,
      openConflicts,
      refresh,
      resolveConflict,
      retrySyncForActivity,
      syncNow,
      syncSummary,
      updateActivityMetadata,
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
