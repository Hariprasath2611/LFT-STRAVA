import type { OutdoorGpsActivity } from '@lft-strava/shared';

/**
 * Sport-specific conservative GPS sampling and filtering thresholds.
 * Values align with planning/architecture/GPS_AND_MAPS_ARCHITECTURE.md §2–§3
 * and should be calibrated during real-device field tests.
 */
export interface SportGpsConfig {
  /** Target OS update interval (ms) while actively moving. */
  timeIntervalMs: number;
  /** Minimum OS displacement hint (meters) before dispatching an update. */
  distanceIntervalMeters: number;
  /** Reject fixes whose horizontal accuracy radius exceeds this ceiling (meters). */
  maxHorizontalAccuracyMeters: number;
  /** Reject single-point jumps whose implied speed exceeds this physical ceiling (m/s). */
  maxPlausibleSpeedMps: number;
  /** Suppress tiny stationary jitter below this distance floor when speed is near zero (meters). */
  stationaryNoiseFloorMeters: number;
  /** Minimum implied speed (m/s) considered active moving time. */
  minMovingSpeedMps: number;
  /** Minimum cumulative accepted distance (meters) before showing live pace to avoid noisy spikes. */
  minDistanceForPaceMeters: number;
  /** Seconds without an acceptable fix before flagging GPS signal loss. */
  signalLossTimeoutSeconds: number;
  /** Minimum elevation delta (meters) required to count positive climb (hysteresis filter). */
  elevationHysteresisMeters: number;
  /** Maximum accepted/rejected GPS points buffered before flushing a SQLite batch transaction. */
  batchFlushPointCount: number;
  /** Maximum buffer age (ms) before flushing pending GPS points to SQLite. */
  batchFlushIntervalMs: number;
}

export const SPORT_GPS_CONFIGS: Readonly<Record<OutdoorGpsActivity, SportGpsConfig>> = {
  running: {
    timeIntervalMs: 1000,
    distanceIntervalMeters: 2,
    maxHorizontalAccuracyMeters: 25,
    // ~12.5 m/s (~45 km/h) accommodates sprints & GPS jitter without accepting vehicle jumps.
    maxPlausibleSpeedMps: 12.5,
    stationaryNoiseFloorMeters: 3,
    minMovingSpeedMps: 0.7,
    minDistanceForPaceMeters: 25,
    signalLossTimeoutSeconds: 12,
    elevationHysteresisMeters: 4,
    batchFlushPointCount: 5,
    batchFlushIntervalMs: 5000,
  },
  walking: {
    timeIntervalMs: 2500,
    distanceIntervalMeters: 4,
    maxHorizontalAccuracyMeters: 30,
    // ~5.5 m/s (~20 km/h)
    maxPlausibleSpeedMps: 5.5,
    stationaryNoiseFloorMeters: 3.5,
    minMovingSpeedMps: 0.4,
    minDistanceForPaceMeters: 20,
    signalLossTimeoutSeconds: 15,
    elevationHysteresisMeters: 4,
    batchFlushPointCount: 5,
    batchFlushIntervalMs: 5000,
  },
  cycling: {
    timeIntervalMs: 1000,
    distanceIntervalMeters: 5,
    maxHorizontalAccuracyMeters: 30,
    // ~30 m/s (~108 km/h) allows fast road descents.
    maxPlausibleSpeedMps: 30,
    stationaryNoiseFloorMeters: 4,
    minMovingSpeedMps: 1.0,
    minDistanceForPaceMeters: 50,
    signalLossTimeoutSeconds: 12,
    elevationHysteresisMeters: 4,
    batchFlushPointCount: 5,
    batchFlushIntervalMs: 5000,
  },
  hiking: {
    timeIntervalMs: 4000,
    distanceIntervalMeters: 6,
    maxHorizontalAccuracyMeters: 35,
    // ~6 m/s (~21.6 km/h)
    maxPlausibleSpeedMps: 6.0,
    stationaryNoiseFloorMeters: 4,
    minMovingSpeedMps: 0.35,
    minDistanceForPaceMeters: 30,
    signalLossTimeoutSeconds: 20,
    elevationHysteresisMeters: 5,
    batchFlushPointCount: 5,
    batchFlushIntervalMs: 5000,
  },
};

export function getSportGpsConfig(
  sport: OutdoorGpsActivity,
  overrides?: Partial<SportGpsConfig>,
): SportGpsConfig {
  const base = SPORT_GPS_CONFIGS[sport];
  if (!overrides) {
    return base;
  }
  return { ...base, ...overrides };
}
