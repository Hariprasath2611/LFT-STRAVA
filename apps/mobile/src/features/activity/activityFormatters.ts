import {
  formatDurationSeconds,
  metersToFeet,
  metersToKilometers,
  metersToMiles,
  type ActivitySyncStatus,
  type ActivityType,
  type ActivityVisibility,
  type DistanceUnit,
  type ElevationUnit,
} from '@lft-strava/shared';
import { formatPacePerUnit } from '../gps/gpsCalculations';

const SPORT_LABELS: Readonly<Record<ActivityType, string>> = {
  running: 'Running',
  walking: 'Walking',
  cycling: 'Cycling',
  hiking: 'Hiking',
  gym: 'Gym',
  swimming: 'Swimming',
};

export function formatSportLabel(sportType: ActivityType): string {
  return SPORT_LABELS[sportType];
}

export function formatActivityDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  return formatDurationSeconds(seconds);
}

export function formatDistanceValue(
  meters: number | null | undefined,
  unit: DistanceUnit = 'km',
): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return '—';
  }
  const value = unit === 'mi' ? metersToMiles(meters) : metersToKilometers(meters);
  return `${value.toFixed(2)} ${unit}`;
}

export function formatSpeedValue(
  speedMps: number | null | undefined,
  unit: DistanceUnit = 'km',
): string {
  if (typeof speedMps !== 'number' || !Number.isFinite(speedMps) || speedMps <= 0) {
    return '—';
  }
  const kmh = speedMps * 3.6;
  const scaled = unit === 'mi' ? kmh * 0.621371 : kmh;
  return `${scaled.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}`;
}

export function formatElevationValue(
  meters: number | null | undefined,
  unit: ElevationUnit = 'm',
): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return '—';
  }
  const value = unit === 'ft' ? metersToFeet(meters) : meters;
  return `${Math.round(value)} ${unit}`;
}

export function formatOutdoorPace(
  paceSecondsPerKm: number | null | undefined,
  unit: DistanceUnit = 'km',
): string {
  if (paceSecondsPerKm === undefined) {
    return '—';
  }
  return formatPacePerUnit(paceSecondsPerKm, unit);
}

export function formatVisibilityLabel(visibility: ActivityVisibility): string {
  switch (visibility) {
    case 'only_me':
      return 'Only me';
    case 'followers_only':
      return 'Followers only';
    case 'everyone':
      return 'Everyone';
  }
}

export function formatSyncStatusLabel(status: ActivitySyncStatus): string {
  switch (status) {
    case 'local_only':
      return 'Local only';
    case 'pending':
      return 'Sync pending';
    case 'uploading':
      return 'Uploading';
    case 'synced':
      return 'Synced';
    case 'failed':
      return 'Sync failed';
    case 'conflict':
      return 'Conflict';
  }
}

export function formatActivityDateTimeRange(
  startedAtUtc: string,
  endedAtUtc: string | null,
  timeZone = 'UTC',
): { dateLabel: string; timeRangeLabel: string } {
  const start = new Date(startedAtUtc);
  if (Number.isNaN(start.getTime())) {
    return { dateLabel: '—', timeRangeLabel: '—' };
  }

  let dateLabel: string;
  let startTime: string;
  try {
    dateLabel = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(start);
    startTime = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(start);
  } catch {
    dateLabel = start.toISOString().slice(0, 10);
    startTime = start.toISOString().slice(11, 16);
  }

  if (!endedAtUtc) {
    return { dateLabel, timeRangeLabel: `${startTime} · ${timeZone}` };
  }

  const end = new Date(endedAtUtc);
  if (Number.isNaN(end.getTime())) {
    return { dateLabel, timeRangeLabel: `${startTime} · ${timeZone}` };
  }

  let endTime: string;
  try {
    endTime = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(end);
  } catch {
    endTime = end.toISOString().slice(11, 16);
  }

  return {
    dateLabel,
    timeRangeLabel: `${startTime} – ${endTime} (${timeZone})`,
  };
}
