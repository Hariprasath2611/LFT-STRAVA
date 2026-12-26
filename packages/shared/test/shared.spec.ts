import {
  ALL_ACTIVITIES,
  DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  IAM_ROLES,
  ROUTE_MASKING_RADII_METERS,
  formatDurationSeconds,
  getTrackingEngineForActivity,
  kgToLbs,
  lbsToKg,
  metersToFeet,
  metersToKilometers,
  metersToMiles,
} from '../src';

describe('@lft-strava/shared domain contracts', () => {
  it('defines all six Hybrid MVP activities', () => {
    expect(ALL_ACTIVITIES).toEqual([
      'running',
      'walking',
      'cycling',
      'hiking',
      'gym',
      'swimming',
    ]);
  });

  it('routes outdoor GPS and indoor manual activities to separate engines', () => {
    expect(getTrackingEngineForActivity('running')).toBe('outdoor_gps');
    expect(getTrackingEngineForActivity('walking')).toBe('outdoor_gps');
    expect(getTrackingEngineForActivity('cycling')).toBe('outdoor_gps');
    expect(getTrackingEngineForActivity('hiking')).toBe('outdoor_gps');
    expect(getTrackingEngineForActivity('gym')).toBe('indoor_manual');
    expect(getTrackingEngineForActivity('swimming')).toBe('indoor_manual');
  });

  it('exposes exactly four IAM roles', () => {
    expect(IAM_ROLES).toEqual(['guest', 'user', 'moderator', 'admin']);
  });

  it('matches ratified route masking radius choices and default', () => {
    expect(ROUTE_MASKING_RADII_METERS).toEqual([200, 500, 1000]);
    expect(DEFAULT_ROUTE_MASKING_RADIUS_METERS).toBe(500);
  });
});

describe('@lft-strava/shared unit utilities', () => {
  it('converts SI distances and elevations accurately', () => {
    expect(metersToKilometers(5200)).toBeCloseTo(5.2, 5);
    expect(metersToMiles(1609.344)).toBeCloseTo(1, 5);
    expect(metersToFeet(100)).toBeCloseTo(328.084, 3);
  });

  it('round-trips mass units cleanly', () => {
    expect(lbsToKg(kgToLbs(75))).toBeCloseTo(75, 5);
  });

  it('formats durations with and without hours', () => {
    expect(formatDurationSeconds(1788)).toBe('29:48');
    expect(formatDurationSeconds(3661)).toBe('1:01:01');
    expect(formatDurationSeconds(-5)).toBe('00:00');
  });
});
