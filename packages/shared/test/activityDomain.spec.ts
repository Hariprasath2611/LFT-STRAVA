import {
  ALL_ACTIVITIES,
  INDOOR_MANUAL_ACTIVITIES,
  InvalidActivityTransitionError,
  OUTDOOR_GPS_ACTIVITIES,
  SportEngineMismatchError,
  assertValidUtcTimeRange,
  canTransitionActivityStatus,
  deriveLocalDateKey,
  getTrackingEngineForActivity,
  isActivityCompleted,
  isActivityRecoverable,
  isSupportedActivityType,
  transitionActivityStatus,
  validateSportMatchesEngine,
} from '../src';

describe('Shared activity domain & lifecycle state machine', () => {
  it('supports exactly the 6 ratified Hybrid MVP activity types split cleanly across 2 engines', () => {
    expect(ALL_ACTIVITIES).toHaveLength(6);
    expect(OUTDOOR_GPS_ACTIVITIES).toEqual(['running', 'walking', 'cycling', 'hiking']);
    expect(INDOOR_MANUAL_ACTIVITIES).toEqual(['gym', 'swimming']);

    for (const sport of OUTDOOR_GPS_ACTIVITIES) {
      expect(getTrackingEngineForActivity(sport)).toBe('outdoor_gps');
      expect(() => validateSportMatchesEngine(sport, 'outdoor_gps')).not.toThrow();
      expect(() => validateSportMatchesEngine(sport, 'indoor_manual')).toThrow(
        SportEngineMismatchError,
      );
    }

    for (const sport of INDOOR_MANUAL_ACTIVITIES) {
      expect(getTrackingEngineForActivity(sport)).toBe('indoor_manual');
      expect(() => validateSportMatchesEngine(sport, 'indoor_manual')).not.toThrow();
      expect(() => validateSportMatchesEngine(sport, 'outdoor_gps')).toThrow(
        SportEngineMismatchError,
      );
    }

    expect(isSupportedActivityType('running')).toBe(true);
    expect(isSupportedActivityType('swimming')).toBe(true);
    expect(isSupportedActivityType('yoga')).toBe(false);
  });

  it('enforces valid lifecycle transitions and rejects invalid transitions', () => {
    // Valid transitions
    expect(transitionActivityStatus('created', 'in_progress')).toBe('in_progress');
    expect(transitionActivityStatus('created', 'discarded')).toBe('discarded');
    expect(transitionActivityStatus('in_progress', 'paused')).toBe('paused');
    expect(transitionActivityStatus('paused', 'in_progress')).toBe('in_progress');
    expect(transitionActivityStatus('in_progress', 'completed')).toBe('completed');
    expect(transitionActivityStatus('paused', 'completed')).toBe('completed');
    expect(transitionActivityStatus('paused', 'discarded')).toBe('discarded');

    // Invalid transitions
    expect(canTransitionActivityStatus('created', 'completed')).toBe(false);
    expect(canTransitionActivityStatus('created', 'paused')).toBe(false);
    expect(canTransitionActivityStatus('paused', 'paused')).toBe(false);
    expect(canTransitionActivityStatus('completed', 'in_progress')).toBe(false);
    expect(canTransitionActivityStatus('completed', 'paused')).toBe(false);
    expect(canTransitionActivityStatus('discarded', 'in_progress')).toBe(false);
    expect(canTransitionActivityStatus('discarded', 'completed')).toBe(false);

    expect(() => transitionActivityStatus('created', 'completed')).toThrow(
      InvalidActivityTransitionError,
    );
    expect(() => transitionActivityStatus('completed', 'paused')).toThrow(
      InvalidActivityTransitionError,
    );
  });

  it('never treats paused as completed and identifies recoverable states accurately', () => {
    expect(isActivityCompleted('paused')).toBe(false);
    expect(isActivityCompleted('in_progress')).toBe(false);
    expect(isActivityCompleted('created')).toBe(false);
    expect(isActivityCompleted('discarded')).toBe(false);
    expect(isActivityCompleted('completed')).toBe(true);

    expect(isActivityRecoverable('created')).toBe(true);
    expect(isActivityRecoverable('in_progress')).toBe(true);
    expect(isActivityRecoverable('paused')).toBe(true);
    expect(isActivityRecoverable('completed')).toBe(false);
    expect(isActivityRecoverable('discarded')).toBe(false);
  });

  it('validates UTC timestamp ordering and derives local calendar date keys', () => {
    expect(() =>
      assertValidUtcTimeRange('2026-12-26T06:00:00.000Z', '2026-12-26T06:30:00.000Z'),
    ).not.toThrow();
    expect(() =>
      assertValidUtcTimeRange('2026-12-26T07:00:00.000Z', '2026-12-26T06:30:00.000Z'),
    ).toThrow(/endedAtUtc/);
    expect(() => assertValidUtcTimeRange('not-a-date', null)).toThrow(/startedAtUtc/);

    // 2026-12-25T23:30:00Z is already 2026-12-26 in Asia/Kolkata (+05:30).
    expect(deriveLocalDateKey('2026-12-25T23:30:00.000Z', 'UTC')).toBe('2026-12-25');
    expect(deriveLocalDateKey('2026-12-25T23:30:00.000Z', 'Asia/Kolkata')).toBe('2026-12-26');
  });
});
