import type {
  CreateCustomExerciseRequest,
  ExerciseCatalogItem,
  ExerciseListResponse,
} from '@lft-strava/shared';
import type {
  LocalCustomExerciseRecord,
  LocalCustomExerciseRepository,
} from '../storage/localCustomExerciseRepository';

export interface CustomExerciseSyncApiAdapter {
  list(params?: { scope?: 'custom' }): Promise<ExerciseListResponse>;
  create(payload: CreateCustomExerciseRequest): Promise<ExerciseCatalogItem>;
}

export interface CustomExerciseSyncResult {
  pushedCount: number;
  pulledCount: number;
  failedCount: number;
  offline: boolean;
  lastError: string | null;
}

/**
 * Deterministic offline-first custom exercise synchronization:
 * 1. Pushes every dirty local custom exercise with its stable RFC 4122 UUID v4 `id`.
 *    Retries are fully idempotent server-side (`200 OK` on existing matching `id`).
 * 2. Marks failed items `sync_status = 'failed'` with error details — NEVER deletes local data.
 * 3. Pulls server custom exercises without clobbering dirty local rows.
 */
export async function syncCustomExercises(params: {
  userId: string;
  repo: LocalCustomExerciseRepository;
  api: CustomExerciseSyncApiAdapter;
  nowUtc?: () => string;
}): Promise<CustomExerciseSyncResult> {
  const { userId, repo, api } = params;
  const nowUtc = params.nowUtc ?? (() => new Date().toISOString());

  let pushedCount = 0;
  let pulledCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;
  let offline = false;

  const dirtyRows: LocalCustomExerciseRecord[] = await repo.listDirtyByUser(userId);
  for (const row of dirtyRows) {
    try {
      await api.create({
        id: row.id,
        name: row.name,
        category: row.category,
        equipmentType: row.equipmentType,
        defaultBodyweight: row.defaultBodyweight,
      });
      await repo.markSynced(userId, row.id, nowUtc());
      pushedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync custom exercise.';
      await repo.markFailed(userId, row.id, msg);
      failedCount += 1;
      lastError = msg;
      // Treat network/transport failures as offline and stop hammering remaining rows.
      if (/network|fetch|timeout|offline|failed to connect/i.test(msg)) {
        offline = true;
        return { pushedCount, pulledCount, failedCount, offline, lastError };
      }
    }
  }

  try {
    const remoteList = await api.list({ scope: 'custom' });
    const syncedAt = nowUtc();
    for (const item of remoteList.items) {
      if (!item.isCustom) continue;
      await repo.upsertRemoteSnapshot(userId, item, syncedAt);
      pulledCount += 1;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to refresh custom exercises.';
    offline = true;
    lastError = lastError ?? msg;
  }

  return { pushedCount, pulledCount, failedCount, offline, lastError };
}
