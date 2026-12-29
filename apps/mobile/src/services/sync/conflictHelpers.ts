import {
  validateConflictSnapshot,
  type ActivityDeletedErrorData,
  type ActivityDomainRecord,
  type CanonicalActivityResponse,
  type ConflictServerSnapshot,
  type SyncServerSnapshot,
} from '@lft-strava/shared';

export function buildLocalConflictSnapshot(activity: ActivityDomainRecord): ConflictServerSnapshot {
  const deleted = activity.deletedAtUtc !== null;
  return validateConflictSnapshot({
    serverId: activity.serverId,
    clientActivityId: activity.clientActivityId,
    sportType: activity.sportType,
    engineType: activity.engineType,
    title: activity.title,
    notes: activity.notes,
    visibility: activity.visibility,
    version: activity.serverVersion,
    updatedAtUtc: activity.updatedAtUtc,
    deleted,
    deletedAtUtc: deleted ? activity.deletedAtUtc : null,
  });
}

export function buildCanonicalConflictSnapshot(
  server: CanonicalActivityResponse,
): ConflictServerSnapshot {
  const deleted = server.deletedAtUtc !== null;
  return validateConflictSnapshot(
    {
      serverId: server.serverId,
      clientActivityId: server.clientActivityId,
      sportType: server.sportType,
      engineType: server.engineType,
      title: server.title,
      notes: server.notes,
      visibility: server.visibility,
      version: server.version,
      updatedAtUtc: server.updatedAtUtc,
      deleted,
      deletedAtUtc: deleted ? server.deletedAtUtc : null,
    },
    { requireServerIdentity: true },
  );
}

export function buildDeletedConflictSnapshot(
  local: ActivityDomainRecord,
  deletedData: ActivityDeletedErrorData | null | undefined,
  fallbackServerId?: string | null,
): ConflictServerSnapshot | null {
  if (!deletedData?.deletedAtUtc) {
    return null;
  }
  const serverId = deletedData.serverId ?? local.serverId ?? fallbackServerId ?? null;
  const serverVersion = deletedData.serverVersion ?? local.serverVersion ?? 1;
  if (!serverId) {
    return null;
  }
  return validateConflictSnapshot(
    {
      serverId,
      clientActivityId: deletedData.clientActivityId ?? local.clientActivityId,
      sportType: local.sportType,
      engineType: local.engineType,
      title: local.title,
      notes: local.notes,
      visibility: local.visibility,
      version: serverVersion,
      updatedAtUtc: deletedData.deletedAtUtc,
      deleted: true,
      deletedAtUtc: deletedData.deletedAtUtc,
    },
    { requireServerIdentity: true },
  );
}

export function isCanonicalActivityResponse(
  snapshot: SyncServerSnapshot | null | undefined,
): snapshot is CanonicalActivityResponse {
  return (
    Boolean(snapshot) &&
    typeof snapshot === 'object' &&
    'serverId' in snapshot! &&
    typeof snapshot.serverId === 'string' &&
    'version' in snapshot! &&
    typeof snapshot.version === 'number'
  );
}

/**
 * Verifies a server snapshot genuinely corresponds to the target local activity
 * before storing, merging, or applying any field from it.
 */
export function doesSnapshotMatchLocalActivity(
  local: ActivityDomainRecord,
  server: ConflictServerSnapshot,
): boolean {
  if (server.sportType !== local.sportType || server.engineType !== local.engineType) {
    return false;
  }
  if (local.serverId && server.serverId && local.serverId !== server.serverId) {
    return false;
  }
  if (server.clientActivityId && server.clientActivityId !== local.clientActivityId) {
    return false;
  }
  return Boolean(
    (local.serverId && server.serverId === local.serverId) ||
      server.clientActivityId === local.clientActivityId,
  );
}
