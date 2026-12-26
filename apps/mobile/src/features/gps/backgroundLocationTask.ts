import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';
import type { RawGpsFix } from './gpsCalculations';
import { logger } from '../../services/logger';

export const BACKGROUND_GPS_TASK_NAME = 'LFT_STRAVA_BACKGROUND_GPS_TASK';

type BackgroundFixListener = (fixes: readonly RawGpsFix[]) => void;

let activeListener: BackgroundFixListener | null = null;
let taskDefined = false;

function mapExpoLocationToRawFix(loc: LocationObject): RawGpsFix {
  const timestampMs =
    typeof loc.timestamp === 'number' && Number.isFinite(loc.timestamp)
      ? loc.timestamp
      : Date.now();
  return {
    latitude: loc.coords.latitude,
    longitude: loc.coords.longitude,
    altitudeMeters: loc.coords.altitude,
    horizontalAccuracyMeters: loc.coords.accuracy,
    verticalAccuracyMeters: loc.coords.altitudeAccuracy,
    speedMps: loc.coords.speed,
    headingDeg: loc.coords.heading,
    timestampUtc: new Date(timestampMs).toISOString(),
    isMocked: Boolean((loc as { mocked?: boolean }).mocked),
  };
}

export function setBackgroundFixListener(listener: BackgroundFixListener | null): void {
  activeListener = listener;
}

/**
 * Registers the single OS background location task safely at runtime.
 * Guarded so Node/Jest environments never crash when native TaskManager isn't present.
 */
export function ensureBackgroundGpsTaskDefined(): void {
  if (taskDefined) {
    return;
  }
  if (typeof TaskManager?.defineTask !== 'function') {
    return;
  }

  try {
    if (!TaskManager.isTaskDefined(BACKGROUND_GPS_TASK_NAME)) {
      TaskManager.defineTask(BACKGROUND_GPS_TASK_NAME, async ({ data, error }) => {
        if (error) {
          logger.error('Background GPS task reported error', { message: error.message });
          return;
        }
        const payload = data as { locations?: LocationObject[] } | undefined;
        if (!payload?.locations || payload.locations.length === 0) {
          return;
        }
        if (activeListener) {
          activeListener(payload.locations.map(mapExpoLocationToRawFix));
        }
      });
    }
    taskDefined = true;
  } catch (err) {
    logger.warn('Unable to register background GPS task in this runtime', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
