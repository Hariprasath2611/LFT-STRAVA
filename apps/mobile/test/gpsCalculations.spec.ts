import {
  ElapsedSessionClock,
  calculatePaceSecondsPerKm,
  computeElevationGainMeters,
  computeGpsSignalQuality,
  evaluateGpsFix,
  formatPacePerUnit,
  haversineDistanceMeters,
  isValidCoordinate,
} from '../src/features/gps/gpsCalculations';
import { getSportGpsConfig } from '../src/features/gps/gpsConfig';

describe('GPS calculations, filtering, duration & pace', () => {
  it('computes accurate Haversine distances and rejects invalid coordinates', () => {
    expect(isValidCoordinate(13.0827, 80.2707)).toBe(true);
    expect(isValidCoordinate(91, 80)).toBe(false);
    expect(isValidCoordinate(13, 181)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 80)).toBe(false);

    // 1 degree of latitude is ~111.195 km.
    const oneDegLat = haversineDistanceMeters(0, 0, 1, 0);
    expect(oneDegLat).toBeGreaterThan(111_000);
    expect(oneDegLat).toBeLessThan(111_400);

    // Known identical point distance is exactly 0.
    expect(haversineDistanceMeters(13.0827, 80.2707, 13.0827, 80.2707)).toBe(0);

    expect(() => haversineDistanceMeters(95, 0, 0, 0)).toThrow(RangeError);
  });

  it('filters invalid coords, bad timestamps, poor accuracy, duplicates, out-of-order, drift, and impossible jumps', () => {
    const runCfg = getSportGpsConfig('running');

    // Invalid coordinates
    expect(
      evaluateGpsFix(
        { latitude: 100, longitude: 80, timestampUtc: '2026-12-26T06:00:00Z' },
        null,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'invalid_coordinates' });

    // Invalid timestamp
    expect(
      evaluateGpsFix(
        { latitude: 13.0827, longitude: 80.2707, timestampUtc: 'bad-time' },
        null,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'invalid_timestamp' });

    // Poor accuracy
    expect(
      evaluateGpsFix(
        {
          latitude: 13.0827,
          longitude: 80.2707,
          horizontalAccuracyMeters: 65,
          timestampUtc: '2026-12-26T06:00:00Z',
        },
        null,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'poor_accuracy' });

    // First valid point accepted (missing altitude & speed allowed!)
    const first = evaluateGpsFix(
      {
        latitude: 13.0827,
        longitude: 80.2707,
        horizontalAccuracyMeters: 5,
        altitudeMeters: null,
        speedMps: null,
        timestampUtc: '2026-12-26T06:00:00.000Z',
      },
      null,
      runCfg,
    );
    expect(first.accepted).toBe(true);
    if (!first.accepted) return;

    // Duplicate timestamp
    expect(
      evaluateGpsFix(
        {
          latitude: 13.0828,
          longitude: 80.2707,
          horizontalAccuracyMeters: 5,
          timestampUtc: '2026-12-26T06:00:00.000Z',
        },
        first.fix,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'duplicate_timestamp' });

    // Out-of-order timestamp
    expect(
      evaluateGpsFix(
        {
          latitude: 13.0828,
          longitude: 80.2707,
          horizontalAccuracyMeters: 5,
          timestampUtc: '2026-12-26T05:59:58.000Z',
        },
        first.fix,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'out_of_order_timestamp' });

    // Stationary drift (~1.1 m)
    expect(
      evaluateGpsFix(
        {
          latitude: 13.08271,
          longitude: 80.2707,
          horizontalAccuracyMeters: 4,
          timestampUtc: '2026-12-26T06:00:02.000Z',
        },
        first.fix,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'stationary_drift' });

    // Implausible teleport jump (~1.1 km in 2 seconds -> ~555 m/s)
    expect(
      evaluateGpsFix(
        {
          latitude: 13.0927,
          longitude: 80.2707,
          horizontalAccuracyMeters: 4,
          timestampUtc: '2026-12-26T06:00:02.000Z',
        },
        first.fix,
        runCfg,
      ),
    ).toMatchObject({ accepted: false, reason: 'implausible_jump' });

    // Valid realistic running move (~11.1 m in 4 s -> 2.78 m/s)
    const validMove = evaluateGpsFix(
      {
        latitude: 13.0828,
        longitude: 80.2707,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:00:04.000Z',
      },
      first.fix,
      runCfg,
    );
    expect(validMove.accepted).toBe(true);
    if (validMove.accepted) {
      expect(validMove.segmentDeltaMeters).toBeGreaterThan(10);
      expect(validMove.segmentDeltaMeters).toBeLessThan(12.5);
      expect(validMove.isMoving).toBe(true);
    }
  });

  it('applies conservative elevation hysteresis and ignores missing altitudes', () => {
    // Small ±1.5 m jitter ignored; sustained +10 m climb counted cleanly.
    const gain = computeElevationGainMeters([100, 101.5, 99.8, 101.2, null, 105, 111], 4);
    expect(gain).toBeCloseTo(11, 0);
  });

  it('handles pace calculation, insufficient distance, zero duration, and unit formatting', () => {
    expect(calculatePaceSecondsPerKm(0, 300)).toBeNull();
    expect(calculatePaceSecondsPerKm(10, 10, 25)).toBeNull();
    expect(calculatePaceSecondsPerKm(1000, 0)).toBeNull();

    const pace = calculatePaceSecondsPerKm(1000, 338); // 5:38 /km
    expect(pace).toBe(338);
    expect(formatPacePerUnit(pace, 'km')).toBe('5:38 /km');
    expect(formatPacePerUnit(null, 'km')).toBe('—');
    expect(formatPacePerUnit(pace, 'mi')).toMatch(/^9:0[345] \/mi$/);
  });

  it('excludes paused duration cleanly and classifies GPS signal quality', () => {
    let mono = 1000;
    const clock = new ElapsedSessionClock(() => mono);

    clock.start();
    mono += 60_000; // 60 s active
    clock.pause();
    mono += 120_000; // 120 s paused (must NOT increase elapsedSeconds)
    clock.resume();
    mono += 30_000; // 30 s active

    const stopped = clock.stop();
    expect(stopped.elapsedSeconds).toBe(90);
    expect(stopped.pausedSeconds).toBe(120);

    const cfg = getSportGpsConfig('running');
    expect(computeGpsSignalQuality(null, null, cfg)).toBe('searching');
    expect(computeGpsSignalQuality(4, 2, cfg)).toBe('strong');
    expect(computeGpsSignalQuality(16, 2, cfg)).toBe('moderate');
    expect(computeGpsSignalQuality(24, 2, cfg)).toBe('weak');
    expect(computeGpsSignalQuality(4, 25, cfg)).toBe('lost');
  });
});
