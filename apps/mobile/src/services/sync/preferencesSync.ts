import type { PreferencesResponse, UpdatePreferencesRequest } from '@lft-strava/shared';
import type {
  LocalPreferencesRecord,
  LocalPreferencesRepository,
} from '../storage/localPreferencesRepository';

export interface PreferencesSyncApiAdapter {
  getMine(): Promise<PreferencesResponse>;
  updateMine(patch: UpdatePreferencesRequest): Promise<PreferencesResponse>;
}

export type PreferencesSyncOutcome =
  | 'pulled'
  | 'in_sync'
  | 'pushed'
  | 'resolved_server_newer'
  | 'kept_midflight_edit'
  | 'offline_error';

export interface PreferencesSyncResult {
  outcome: PreferencesSyncOutcome;
  record: LocalPreferencesRecord | null;
  error?: string;
}

function hasSyncedFieldDiff(
  local: LocalPreferencesRecord,
  remote: PreferencesResponse,
): boolean {
  return (
    local.distanceUnit !== remote.distanceUnit ||
    local.elevationUnit !== remote.elevationUnit ||
    local.gymMassUnit !== remote.gymMassUnit ||
    local.reduceMotion !== remote.reduceMotion ||
    local.notificationsEnabled !== remote.notificationsEnabled ||
    local.timezone !== remote.timezone
  );
}

function toUpdatePayload(record: LocalPreferencesRecord): UpdatePreferencesRequest {
  return {
    distanceUnit: record.distanceUnit,
    elevationUnit: record.elevationUnit,
    gymMassUnit: record.gymMassUnit,
    reduceMotion: record.reduceMotion,
    notificationsEnabled: record.notificationsEnabled,
    timezone: record.timezone,
  };
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unable to synchronize preferences.';
}

/**
 * Deterministic offline-first preference sync using `(dirty, updated_at_utc)`:
 * - Clean local row or missing row: adopt server snapshot (skips write if identical).
 * - Dirty local row + strictly newer server timestamp (`remote > local`): adopt server snapshot.
 * - Dirty local row + local >= server: push local edit to server; never overwrite newer dirty
 *   local edits with an older server response.
 * - Conditional `markSyncedIfUnchanged()` guarantees mid-flight edits stay dirty.
 * - Completely independent from the activity sync queue.
 */
export async function syncUserPreferences(params: {
  userId: string;
  repo: LocalPreferencesRepository;
  api: PreferencesSyncApiAdapter;
  nowUtc?: () => string;
}): Promise<PreferencesSyncResult> {
  const { userId, repo, api } = params;
  const nowUtc = params.nowUtc ?? (() => new Date().toISOString());

  const local = await repo.get(userId);

  let remote: PreferencesResponse;
  try {
    remote = await api.getMine();
  } catch (err) {
    return {
      outcome: 'offline_error',
      record: local,
      error: toErrorMessage(err),
    };
  }

  if (!local) {
    const applied = await repo.applyRemoteSnapshot(userId, remote, nowUtc());
    return { outcome: 'pulled', record: applied };
  }

  if (!local.dirty) {
    const differs =
      hasSyncedFieldDiff(local, remote) || local.updatedAtUtc !== remote.updatedAtUtc;
    if (!differs) {
      return { outcome: 'in_sync', record: local };
    }
    const applied = await repo.applyRemoteSnapshot(userId, remote, nowUtc());
    return { outcome: 'pulled', record: applied };
  }

  const localMs = Date.parse(local.updatedAtUtc);
  const remoteMs = Date.parse(remote.updatedAtUtc);
  const serverStrictlyNewer =
    Number.isFinite(localMs) && Number.isFinite(remoteMs) && remoteMs > localMs;

  if (serverStrictlyNewer) {
    const applied = await repo.applyRemoteSnapshot(userId, remote, nowUtc());
    return { outcome: 'resolved_server_newer', record: applied };
  }

  try {
    const patched = await api.updateMine(toUpdatePayload(local));
    const cleared = await repo.markSyncedIfUnchanged(
      userId,
      local.updatedAtUtc,
      patched.updatedAtUtc,
      nowUtc(),
    );
    const refreshed = await repo.get(userId);
    if (!cleared) {
      return { outcome: 'kept_midflight_edit', record: refreshed };
    }
    return { outcome: 'pushed', record: refreshed };
  } catch (err) {
    return {
      outcome: 'offline_error',
      record: await repo.get(userId),
      error: toErrorMessage(err),
    };
  }
}
