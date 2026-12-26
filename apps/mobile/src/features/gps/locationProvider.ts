import * as Location from 'expo-location';
import { Platform } from 'react-native';
import type { LocationPermissionStatus } from '@lft-strava/shared';
import { logger } from '../../services/logger';
import {
  BACKGROUND_GPS_TASK_NAME,
  ensureBackgroundGpsTaskDefined,
  setBackgroundFixListener,
} from './backgroundLocationTask';
import type { RawGpsFix } from './gpsCalculations';
import type { SportGpsConfig } from './gpsConfig';

export interface LocationProviderAdapter {
  checkPermission(): Promise<LocationPermissionStatus>;
  requestPermission(background: boolean): Promise<LocationPermissionStatus>;
  isLocationServicesEnabled(): Promise<boolean>;
  startTracking(
    config: SportGpsConfig,
    notification: { title: string; body: string },
    onFix: (fix: RawGpsFix) => void,
    onError: (message: string) => void,
  ): Promise<{ backgroundActive: boolean }>;
  stopTracking(): Promise<void>;
}

function mapPermissionStatus(
  fg: Location.LocationPermissionResponse,
  bg: Location.LocationPermissionResponse | null,
): LocationPermissionStatus {
  if (!fg.granted) {
    return fg.canAskAgain === false ? 'permanently_denied' : 'denied';
  }

  // Android 12+ / iOS 14+: check reduced/approximate accuracy grant when exposed.
  const androidAccuracy = (fg as { android?: { accuracy?: string } }).android?.accuracy;
  if (androidAccuracy === 'coarse') {
    return 'approximate_only';
  }

  if (bg?.granted) {
    return 'granted_background';
  }

  return 'granted_foreground';
}

function mapLocationObject(loc: Location.LocationObject): RawGpsFix {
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

/**
 * Production Expo Location + TaskManager adapter (requires Expo Development Build / CNG).
 * Expo Go is NOT supported for production Android foreground services or iOS background GPS.
 */
export class ExpoLocationProviderAdapter implements LocationProviderAdapter {
  private foregroundSub: Location.LocationSubscription | null = null;
  private backgroundStarted = false;

  async checkPermission(): Promise<LocationPermissionStatus> {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted) {
      return mapPermissionStatus(fg, null);
    }
    const bg = await Location.getBackgroundPermissionsAsync().catch(() => null);
    return mapPermissionStatus(fg, bg);
  }

  async requestPermission(background: boolean): Promise<LocationPermissionStatus> {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) {
      return mapPermissionStatus(fg, null);
    }
    if (!background) {
      return mapPermissionStatus(fg, null);
    }
    const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
    return mapPermissionStatus(fg, bg);
  }

  async isLocationServicesEnabled(): Promise<boolean> {
    try {
      return await Location.hasServicesEnabledAsync();
    } catch {
      return false;
    }
  }

  async startTracking(
    config: SportGpsConfig,
    notification: { title: string; body: string },
    onFix: (fix: RawGpsFix) => void,
    onError: (message: string) => void,
  ): Promise<{ backgroundActive: boolean }> {
    await this.stopTracking();
    ensureBackgroundGpsTaskDefined();

    const permission = await this.checkPermission();
    if (permission === 'denied' || permission === 'permanently_denied' || permission === 'undetermined') {
      onError('Location permission is required to record outdoor GPS activities.');
      throw new Error('Location permission not granted.');
    }

    const servicesEnabled = await this.isLocationServicesEnabled();
    if (!servicesEnabled) {
      onError('Device location services are disabled.');
      throw new Error('Device location services are disabled.');
    }

    try {
      this.foregroundSub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: config.timeIntervalMs,
          distanceInterval: config.distanceIntervalMeters,
        },
        (loc) => onFix(mapLocationObject(loc)),
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to start GPS tracking.';
      onError(msg);
      throw error;
    }

    let backgroundActive = false;
    if (permission === 'granted_background') {
      try {
        setBackgroundFixListener((fixes) => {
          for (const fix of fixes) {
            onFix(fix);
          }
        });
        await Location.startLocationUpdatesAsync(BACKGROUND_GPS_TASK_NAME, {
          accuracy: Location.Accuracy.High,
          timeInterval: config.timeIntervalMs,
          distanceInterval: config.distanceIntervalMeters,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          activityType: Location.ActivityType.Fitness,
          ...(Platform.OS === 'android'
            ? {
                foregroundService: {
                  notificationTitle: notification.title,
                  notificationBody: notification.body,
                  notificationColor: '#39E66B',
                },
              }
            : {}),
        });
        this.backgroundStarted = true;
        backgroundActive = true;
      } catch (err) {
        // Keep foreground watch alive and report degraded background capability honestly.
        logger.warn('Background location updates unavailable; continuing foreground watch', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { backgroundActive };
  }

  async stopTracking(): Promise<void> {
    if (this.foregroundSub) {
      this.foregroundSub.remove();
      this.foregroundSub = null;
    }
    setBackgroundFixListener(null);
    if (this.backgroundStarted) {
      this.backgroundStarted = false;
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_GPS_TASK_NAME);
        if (started) {
          await Location.stopLocationUpdatesAsync(BACKGROUND_GPS_TASK_NAME);
        }
      } catch (err) {
        logger.warn('Failed stopping background GPS task cleanly', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
