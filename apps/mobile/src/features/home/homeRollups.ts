import {
  metersToKilometers,
  metersToMiles,
  type ActivityDomainRecord,
  type DistanceUnit,
  type LatestWorkoutSummary,
} from '@lft-strava/shared';

export interface LocalWeekBounds {
  weekStart: Date;
  weekEnd: Date;
  weekStartUtc: string;
  weekEndUtc: string;
  weekStartLocalDate: string;
  weekEndLocalDate: string;
}

export interface HomeDashboardRollups {
  weekStartUtc: string;
  weekEndUtc: string;
  weeklyDistanceMeters: number;
  weeklyActiveSeconds: number;
  weeklyWorkoutCount: number;
  latestWorkout: LatestWorkoutSummary | null;
}

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the Monday-start local calendar week `[Monday 00:00, next Monday 00:00)`
 * matching LFT-STRAVA's approved weekly rollup convention.
 */
export function getLocalWeekBounds(now: Date = new Date()): LocalWeekBounds {
  const day = now.getDay(); // 0=Sun .. 6=Sat
  const daysSinceMonday = (day + 6) % 7;
  const weekStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceMonday,
    0,
    0,
    0,
    0,
  );
  const weekEnd = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 7,
    0,
    0,
    0,
    0,
  );
  return {
    weekStart,
    weekEnd,
    weekStartUtc: weekStart.toISOString(),
    weekEndUtc: weekEnd.toISOString(),
    weekStartLocalDate: toLocalIsoDate(weekStart),
    weekEndLocalDate: toLocalIsoDate(weekEnd),
  };
}

function toLatestWorkoutSummary(activity: ActivityDomainRecord): LatestWorkoutSummary {
  return {
    id: activity.id,
    clientActivityId: activity.clientActivityId,
    sportType: activity.sportType,
    engineType: activity.engineType,
    title: activity.title,
    startedAtUtc: activity.startedAtUtc,
    endedAtUtc: activity.endedAtUtc ?? activity.startedAtUtc,
    activeSeconds: Math.max(0, Math.round(activity.durationSeconds || 0)),
    elapsedSeconds: Math.max(0, Math.round(activity.durationSeconds || 0)),
    distanceMeters: activity.sportType === 'gym' ? 0 : Math.max(0, activity.distanceMeters || 0),
    elevationGainMeters:
      typeof activity.metadata?.elevationGainMeters === 'number'
        ? activity.metadata.elevationGainMeters
        : null,
    visibility: activity.visibility,
    version: activity.version,
  };
}

/**
 * Computes weekly Home Dashboard KPIs directly from local SQLite activities:
 * - Only `status === 'completed'` and `deletedAtUtc === null`.
 * - Deduplicates by `clientActivityId` to prevent double counting synced records.
 * - `gym` contributes to workout count and active time, never distance (`0 m`).
 */
export function computeHomeDashboardRollups(
  activities: readonly ActivityDomainRecord[],
  now: Date = new Date(),
): HomeDashboardRollups {
  const bounds = getLocalWeekBounds(now);
  const startMs = bounds.weekStart.getTime();
  const endMs = bounds.weekEnd.getTime();

  const seenClientIds = new Set<string>();
  let weeklyDistanceMeters = 0;
  let weeklyActiveSeconds = 0;
  let weeklyWorkoutCount = 0;
  let latest: ActivityDomainRecord | null = null;
  let latestMs = -Infinity;

  for (const act of activities) {
    if (act.deletedAtUtc !== null || act.status !== 'completed') {
      continue;
    }
    const dedupeKey = act.clientActivityId || act.id;
    if (seenClientIds.has(dedupeKey)) {
      continue;
    }
    seenClientIds.add(dedupeKey);

    const startedMs = Date.parse(act.startedAtUtc);
    if (Number.isFinite(startedMs) && startedMs >= latestMs) {
      if (startedMs > latestMs || !latest || act.id > latest.id) {
        latest = act;
        latestMs = startedMs;
      }
    }

    if (Number.isFinite(startedMs) && startedMs >= startMs && startedMs < endMs) {
      weeklyWorkoutCount += 1;
      weeklyActiveSeconds += Math.max(0, Math.round(act.durationSeconds || 0));
      if (act.sportType !== 'gym') {
        weeklyDistanceMeters += Math.max(0, Number(act.distanceMeters) || 0);
      }
    }
  }

  return {
    weekStartUtc: bounds.weekStartUtc,
    weekEndUtc: bounds.weekEndUtc,
    weeklyDistanceMeters: Math.round(weeklyDistanceMeters * 100) / 100,
    weeklyActiveSeconds,
    weeklyWorkoutCount,
    latestWorkout: latest ? toLatestWorkoutSummary(latest) : null,
  };
}

export function formatWeeklyDistanceValue(
  distanceMeters: number,
  unit: DistanceUnit,
): string {
  const safeMeters = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : 0);
  const converted = unit === 'mi' ? metersToMiles(safeMeters) : metersToKilometers(safeMeters);
  return converted.toFixed(1);
}

export function formatActiveTimeCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe === 0) {
    return '—';
  }
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${safe}s`;
}

export function formatLatestWorkoutTimestamp(isoUtc: string): string {
  const ms = Date.parse(isoUtc);
  if (Number.isNaN(ms)) {
    return '';
  }
  const date = new Date(ms);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Computes actionable badge count matching NotificationsScreen cards:
 * one per unresolved conflict + one summary item when ordinary uploads are pending.
 */
export function getNotificationBadgeCount(params: {
  unresolvedConflictCount: number;
  ordinaryPendingCount: number;
}): number {
  const conflicts = Math.max(0, Math.floor(params.unresolvedConflictCount));
  const pendingItem = params.ordinaryPendingCount > 0 ? 1 : 0;
  return conflicts + pendingItem;
}

export function buildDateRangeFilterBounds(
  range: 'all' | 'week' | '30d',
  now: Date = new Date(),
): { dateFrom?: string; dateTo?: string } {
  if (range === 'all') {
    return {};
  }
  if (range === 'week') {
    const bounds = getLocalWeekBounds(now);
    return {
      dateFrom: bounds.weekStartLocalDate,
      dateTo: toLocalIsoDate(now),
    };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
  return {
    dateFrom: toLocalIsoDate(start),
    dateTo: toLocalIsoDate(now),
  };
}
