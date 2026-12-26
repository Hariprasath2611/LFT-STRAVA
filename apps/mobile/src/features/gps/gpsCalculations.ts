import { METERS_PER_KM, METERS_PER_MILE, type DistanceUnit } from '@lft-strava/shared';
import type { SportGpsConfig } from './gpsConfig';

const EARTH_RADIUS_METERS = 6_371_008.8;

export type GpsRejectionReason =
  | 'invalid_coordinates'
  | 'invalid_timestamp'
  | 'poor_accuracy'
  | 'duplicate_timestamp'
  | 'out_of_order_timestamp'
  | 'stationary_drift'
  | 'implausible_jump';

export type GpsSignalQuality = 'searching' | 'strong' | 'moderate' | 'weak' | 'lost';

export interface RawGpsFix {
  latitude: number;
  longitude: number;
  altitudeMeters?: number | null;
  horizontalAccuracyMeters?: number | null;
  verticalAccuracyMeters?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
  timestampUtc: string;
  isMocked?: boolean;
}

export interface AcceptedGpsFix {
  latitude: number;
  longitude: number;
  altitudeMeters: number | null;
  horizontalAccuracyMeters: number | null;
  verticalAccuracyMeters: number | null;
  speedMps: number | null;
  headingDeg: number | null;
  timestampUtc: string;
  timestampMs: number;
  isMocked: boolean;
}

export type GpsEvaluationResult =
  | {
      accepted: true;
      fix: AcceptedGpsFix;
      segmentDeltaMeters: number;
      segmentDeltaSeconds: number;
      impliedSpeedMps: number;
      isMoving: boolean;
    }
  | {
      accepted: false;
      reason: GpsRejectionReason;
      fix: AcceptedGpsFix | null;
    };

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function isValidCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Computes great-circle distance in meters using the Haversine formula.
 * Uses mean WGS-84 Earth radius (6,371,008.8 m).
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (!isValidCoordinate(lat1, lng1) || !isValidCoordinate(lat2, lng2)) {
    throw new RangeError('Invalid latitude/longitude coordinates passed to Haversine calculation.');
  }
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a = sinLat * sinLat + Math.cos(phi1) * Math.cos(phi2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, a));
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(clamped));
}

function normalizeOptionalNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeFix(raw: RawGpsFix): AcceptedGpsFix | null {
  const timestampMs = Date.parse(raw.timestampUtc);
  if (!Number.isFinite(timestampMs)) {
    return null;
  }
  const rawHeading = normalizeOptionalNumber(raw.headingDeg);
  const headingDeg =
    rawHeading !== null && rawHeading >= 0 && rawHeading <= 360 ? rawHeading : null;
  const rawSpeed = normalizeOptionalNumber(raw.speedMps);
  const speedMps = rawSpeed !== null && rawSpeed >= 0 ? rawSpeed : null;
  const hAcc = normalizeOptionalNumber(raw.horizontalAccuracyMeters);
  const vAcc = normalizeOptionalNumber(raw.verticalAccuracyMeters);

  return {
    latitude: raw.latitude,
    longitude: raw.longitude,
    altitudeMeters: normalizeOptionalNumber(raw.altitudeMeters),
    horizontalAccuracyMeters: hAcc !== null && hAcc >= 0 ? hAcc : null,
    verticalAccuracyMeters: vAcc !== null && vAcc >= 0 ? vAcc : null,
    speedMps,
    headingDeg,
    timestampUtc: new Date(timestampMs).toISOString(),
    timestampMs,
    isMocked: Boolean(raw.isMocked),
  };
}

/**
 * Evaluates a single raw GNSS fix conservatively without fabricating or mutating coordinates.
 * Never relies on device-reported distance or speed to compute distance delta.
 */
export function evaluateGpsFix(
  raw: RawGpsFix,
  previousAccepted: AcceptedGpsFix | null,
  config: SportGpsConfig,
): GpsEvaluationResult {
  if (!isValidCoordinate(raw.latitude, raw.longitude)) {
    return { accepted: false, reason: 'invalid_coordinates', fix: null };
  }

  const normalized = normalizeFix(raw);
  if (!normalized) {
    return { accepted: false, reason: 'invalid_timestamp', fix: null };
  }

  if (
    normalized.horizontalAccuracyMeters !== null &&
    normalized.horizontalAccuracyMeters > config.maxHorizontalAccuracyMeters
  ) {
    return { accepted: false, reason: 'poor_accuracy', fix: normalized };
  }

  if (!previousAccepted) {
    return {
      accepted: true,
      fix: normalized,
      segmentDeltaMeters: 0,
      segmentDeltaSeconds: 0,
      impliedSpeedMps: 0,
      isMoving: false,
    };
  }

  const deltaMs = normalized.timestampMs - previousAccepted.timestampMs;
  if (deltaMs === 0) {
    return { accepted: false, reason: 'duplicate_timestamp', fix: normalized };
  }
  if (deltaMs < 0) {
    return { accepted: false, reason: 'out_of_order_timestamp', fix: normalized };
  }

  const deltaSeconds = deltaMs / 1000;
  const distanceMeters = haversineDistanceMeters(
    previousAccepted.latitude,
    previousAccepted.longitude,
    normalized.latitude,
    normalized.longitude,
  );
  const impliedSpeedMps = distanceMeters / deltaSeconds;

  if (impliedSpeedMps > config.maxPlausibleSpeedMps) {
    return { accepted: false, reason: 'implausible_jump', fix: normalized };
  }

  // Stationary drift suppression: require movement above noise floor scaled down modestly
  // only when clearly larger than horizontal GPS jitter.
  if (distanceMeters < config.stationaryNoiseFloorMeters) {
    return { accepted: false, reason: 'stationary_drift', fix: normalized };
  }

  return {
    accepted: true,
    fix: normalized,
    segmentDeltaMeters: distanceMeters,
    segmentDeltaSeconds: deltaSeconds,
    impliedSpeedMps,
    isMoving: impliedSpeedMps >= config.minMovingSpeedMps,
  };
}

/**
 * Conservative hysteresis elevation-gain filter preventing noisy GPS altitude jitter
 * from inflating total climb. Ignores missing/non-finite altitudes.
 */
export function computeElevationGainMeters(
  altitudesMeters: readonly (number | null | undefined)[],
  hysteresisMeters = 4,
): number {
  let anchor: number | null = null;
  let gain = 0;

  for (const rawAlt of altitudesMeters) {
    if (typeof rawAlt !== 'number' || !Number.isFinite(rawAlt)) {
      continue;
    }
    if (anchor === null) {
      anchor = rawAlt;
      continue;
    }
    const delta = rawAlt - anchor;
    if (delta >= hysteresisMeters) {
      gain += delta;
      anchor = rawAlt;
    } else if (delta <= -hysteresisMeters) {
      // Lower anchor on sustained descent so the next climb counts cleanly from the trough.
      anchor = rawAlt;
    }
  }

  return Math.round(gain * 10) / 10;
}

/**
 * Computes pace in seconds per kilometer (or null when distance/duration are insufficient).
 */
export function calculatePaceSecondsPerKm(
  distanceMeters: number,
  durationSeconds: number,
  minDistanceMeters = 25,
): number | null {
  if (
    !Number.isFinite(distanceMeters) ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    distanceMeters < minDistanceMeters
  ) {
    return null;
  }
  const pace = durationSeconds / (distanceMeters / METERS_PER_KM);
  return Number.isFinite(pace) && pace > 0 ? pace : null;
}

/**
 * Formats pace cleanly as `M:SS /km` or `M:SS /mi`, returning `—` when unavailable.
 */
export function formatPacePerUnit(
  paceSecondsPerKm: number | null,
  unit: DistanceUnit = 'km',
): string {
  if (paceSecondsPerKm === null || !Number.isFinite(paceSecondsPerKm) || paceSecondsPerKm <= 0) {
    return '—';
  }
  const scaled =
    unit === 'mi'
      ? paceSecondsPerKm * (METERS_PER_MILE / METERS_PER_KM)
      : paceSecondsPerKm;
  const rounded = Math.round(scaled);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')} /${unit}`;
}

export function computeGpsSignalQuality(
  lastAccuracyMeters: number | null,
  secondsSinceLastAcceptedFix: number | null,
  config: SportGpsConfig,
): GpsSignalQuality {
  if (secondsSinceLastAcceptedFix === null) {
    return 'searching';
  }
  if (secondsSinceLastAcceptedFix >= config.signalLossTimeoutSeconds) {
    return 'lost';
  }
  if (lastAccuracyMeters === null) {
    return 'moderate';
  }
  if (lastAccuracyMeters <= 10) {
    return 'strong';
  }
  if (lastAccuracyMeters <= 20) {
    return 'moderate';
  }
  return 'weak';
}

/**
 * Monotonic-safe elapsed duration accumulator immune to wall-clock jumps and pause inflation.
 * Uses performance.now() / injectable monotonic source; UTC timestamps remain strictly for storage.
 */
export class ElapsedSessionClock {
  private accumulatedActiveMs = 0;
  private accumulatedPausedMs = 0;
  private activeSegmentStartMonoMs: number | null = null;
  private pauseStartMonoMs: number | null = null;

  constructor(
    private readonly readMonotonicMs: () => number = () =>
      typeof globalThis.performance?.now === 'function'
        ? globalThis.performance.now()
        : Date.now(),
    initialActiveSeconds = 0,
    initialPausedSeconds = 0,
  ) {
    this.accumulatedActiveMs = Math.max(0, initialActiveSeconds * 1000);
    this.accumulatedPausedMs = Math.max(0, initialPausedSeconds * 1000);
  }

  start(nowMonoMs = this.readMonotonicMs()): void {
    if (this.activeSegmentStartMonoMs !== null) return;
    if (this.pauseStartMonoMs !== null) {
      this.accumulatedPausedMs += Math.max(0, nowMonoMs - this.pauseStartMonoMs);
      this.pauseStartMonoMs = null;
    }
    this.activeSegmentStartMonoMs = nowMonoMs;
  }

  pause(nowMonoMs = this.readMonotonicMs()): void {
    if (this.activeSegmentStartMonoMs !== null) {
      this.accumulatedActiveMs += Math.max(0, nowMonoMs - this.activeSegmentStartMonoMs);
      this.activeSegmentStartMonoMs = null;
    }
    if (this.pauseStartMonoMs === null) {
      this.pauseStartMonoMs = nowMonoMs;
    }
  }

  resume(nowMonoMs = this.readMonotonicMs()): void {
    this.start(nowMonoMs);
  }

  stop(nowMonoMs = this.readMonotonicMs()): { elapsedSeconds: number; pausedSeconds: number } {
    if (this.activeSegmentStartMonoMs !== null) {
      this.accumulatedActiveMs += Math.max(0, nowMonoMs - this.activeSegmentStartMonoMs);
      this.activeSegmentStartMonoMs = null;
    }
    if (this.pauseStartMonoMs !== null) {
      this.accumulatedPausedMs += Math.max(0, nowMonoMs - this.pauseStartMonoMs);
      this.pauseStartMonoMs = null;
    }
    return {
      elapsedSeconds: Math.floor(this.accumulatedActiveMs / 1000),
      pausedSeconds: Math.floor(this.accumulatedPausedMs / 1000),
    };
  }

  getSnapshot(nowMonoMs = this.readMonotonicMs()): {
    elapsedSeconds: number;
    pausedSeconds: number;
  } {
    const activeMs =
      this.accumulatedActiveMs +
      (this.activeSegmentStartMonoMs !== null
        ? Math.max(0, nowMonoMs - this.activeSegmentStartMonoMs)
        : 0);
    const pausedMs =
      this.accumulatedPausedMs +
      (this.pauseStartMonoMs !== null ? Math.max(0, nowMonoMs - this.pauseStartMonoMs) : 0);
    return {
      elapsedSeconds: Math.floor(activeMs / 1000),
      pausedSeconds: Math.floor(pausedMs / 1000),
    };
  }
}
