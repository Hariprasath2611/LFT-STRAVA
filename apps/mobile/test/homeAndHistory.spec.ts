import type { ActivityDomainRecord } from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import {
  buildDateRangeFilterBounds,
  computeHomeDashboardRollups,
  formatActiveTimeCompact,
  formatWeeklyDistanceValue,
  getLocalWeekBounds,
  getNotificationBadgeCount,
} from '../src/features/home/homeRollups';
import { AnalyticsApi } from '../src/services/api/analyticsApi';
import type { AuthApiClient } from '../src/services/api/authApi';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

function makeActivity(overrides: Partial<ActivityDomainRecord> = {}): ActivityDomainRecord {
  return {
    id: 'act-1',
    userId: 'u-home',
    clientActivityId: 'cli-1',
    sportType: 'running',
    engineType: 'outdoor_gps',
    status: 'completed',
    title: 'Morning Run',
    notes: null,
    startedAtUtc: '2026-12-30T06:00:00.000Z',
    endedAtUtc: '2026-12-30T06:30:00.000Z',
    localDate: '2026-12-30',
    localTimezone: 'UTC',
    durationSeconds: 1800,
    distanceMeters: 5000,
    distanceUnit: 'km',
    metadata: {},
    visibility: 'followers_only',
    syncStatus: 'pending',
    version: 1,
    serverId: null,
    serverVersion: null,
    deletedAtUtc: null,
    createdAtUtc: '2026-12-30T06:00:00.000Z',
    updatedAtUtc: '2026-12-30T06:30:00.000Z',
    ...overrides,
  };
}

describe('Phase 11.5: Home rollups, Notifications badge & Activity History search', () => {
  it('computes Monday-start local week bounds and date-range filter presets', () => {
    const wed = new Date(2026, 11, 30, 14, 0, 0); // Wed Dec 30, 2026
    const bounds = getLocalWeekBounds(wed);
    expect(bounds.weekStartLocalDate).toBe('2026-12-28'); // Monday
    expect(bounds.weekEndLocalDate).toBe('2027-01-04'); // Next Monday

    expect(buildDateRangeFilterBounds('all', wed)).toEqual({});
    expect(buildDateRangeFilterBounds('week', wed)).toEqual({
      dateFrom: '2026-12-28',
      dateTo: '2026-12-30',
    });
    expect(buildDateRangeFilterBounds('30d', wed)).toEqual({
      dateFrom: '2026-12-01',
      dateTo: '2026-12-30',
    });
  });

  it('aggregates weekly rollups across all 6 sports, excludes gym distance, deduplicates clientActivityId, and ignores deleted/in-progress rows', () => {
    const wed = new Date(2026, 11, 30, 14, 0, 0);
    const inWeekIso = (day: number) => new Date(2026, 11, day, 8, 0, 0).toISOString();
    const prevWeekIso = new Date(2026, 11, 27, 23, 0, 0).toISOString();

    const rollups = computeHomeDashboardRollups(
      [
        makeActivity({ id: '1', clientActivityId: 'c1', sportType: 'running', startedAtUtc: inWeekIso(28), distanceMeters: 5000, durationSeconds: 1500 }),
        // Duplicate clientActivityId must NOT be double counted
        makeActivity({ id: '1b', clientActivityId: 'c1', sportType: 'running', startedAtUtc: inWeekIso(28), distanceMeters: 5000, durationSeconds: 1500 }),
        makeActivity({ id: '2', clientActivityId: 'c2', sportType: 'walking', startedAtUtc: inWeekIso(29), distanceMeters: 2000, durationSeconds: 1200 }),
        makeActivity({ id: '3', clientActivityId: 'c3', sportType: 'cycling', startedAtUtc: inWeekIso(29), distanceMeters: 10000, durationSeconds: 1800 }),
        makeActivity({ id: '4', clientActivityId: 'c4', sportType: 'hiking', startedAtUtc: inWeekIso(30), distanceMeters: 3000, durationSeconds: 2400 }),
        // Gym counts for workout count + active time, 0 distance
        makeActivity({ id: '5', clientActivityId: 'c5', sportType: 'gym', engineType: 'indoor_manual', startedAtUtc: inWeekIso(30), distanceMeters: 999, durationSeconds: 2700 }),
        makeActivity({ id: '6', clientActivityId: 'c6', sportType: 'swimming', engineType: 'indoor_manual', startedAtUtc: inWeekIso(30), distanceMeters: 500, durationSeconds: 900, title: 'Latest Swim' }),
        // Previous week -> excluded from weekly KPIs
        makeActivity({ id: '7', clientActivityId: 'c7', sportType: 'running', startedAtUtc: prevWeekIso, distanceMeters: 9000, durationSeconds: 3000 }),
        // Deleted and in_progress -> excluded completely
        makeActivity({ id: '8', clientActivityId: 'c8', sportType: 'running', startedAtUtc: inWeekIso(30), deletedAtUtc: inWeekIso(30), distanceMeters: 99999, title: 'Deleted' }),
        makeActivity({ id: '9', clientActivityId: 'c9', sportType: 'running', startedAtUtc: inWeekIso(30), status: 'in_progress', distanceMeters: 88888, title: 'Active' }),
      ],
      wed,
    );

    expect(rollups.weeklyWorkoutCount).toBe(6);
    expect(rollups.weeklyDistanceMeters).toBe(20500);
    expect(rollups.weeklyActiveSeconds).toBe(1500 + 1200 + 1800 + 2400 + 2700 + 900);
    expect(rollups.latestWorkout?.id).toBe('6');
    expect(rollups.latestWorkout?.title).toBe('Latest Swim');
  });

  it('formats distance, compact active time, notification badge count, and AnalyticsApi queries', async () => {
    expect(formatWeeklyDistanceValue(10000, 'km')).toBe('10.0');
    expect(formatWeeklyDistanceValue(16093.44, 'mi')).toBe('10.0');
    expect(formatActiveTimeCompact(0)).toBe('—');
    expect(formatActiveTimeCompact(45)).toBe('45s');
    expect(formatActiveTimeCompact(2700)).toBe('45m');
    expect(formatActiveTimeCompact(5100)).toBe('1h 25m');
    expect(formatActiveTimeCompact(7200)).toBe('2h');

    expect(getNotificationBadgeCount({ unresolvedConflictCount: 0, ordinaryPendingCount: 0 })).toBe(0);
    expect(getNotificationBadgeCount({ unresolvedConflictCount: 0, ordinaryPendingCount: 3 })).toBe(1);
    expect(getNotificationBadgeCount({ unresolvedConflictCount: 2, ordinaryPendingCount: 3 })).toBe(3);

    const authenticatedRequest = jest.fn().mockResolvedValueOnce({ weeklyWorkoutCount: 0 });
    const api = new AnalyticsApi({ authenticatedRequest } as unknown as AuthApiClient);
    await api.getHomeSummary({
      weekStartUtc: '2026-12-28T00:00:00.000Z',
      weekEndUtc: '2027-01-04T00:00:00.000Z',
    });
    expect(authenticatedRequest).toHaveBeenCalledWith(
      '/analytics/home-summary?weekStartUtc=2026-12-28T00%3A00%3A00.000Z&weekEndUtc=2027-01-04T00%3A00%3A00.000Z',
      { method: 'GET' },
    );
  });

  it('searches, filters, sorts, and isolates local SQLite activity history safely incl. SQL wildcard escaping', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalActivityRepository(db);

      await repo.createActivity({
        userId: 'u1',
        clientActivityId: 'c1',
        sportType: 'running',
        title: 'Hill 100% effort',
        notes: 'Steep climbs',
        startedAtUtc: '2026-12-20T06:00:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 5000,
        status: 'completed',
      });
      await repo.createActivity({
        userId: 'u1',
        clientActivityId: 'c2',
        sportType: 'gym',
        title: 'Upper push',
        notes: 'Great hill mobility warm-up',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
        durationSeconds: 2700,
        distanceMeters: 0,
        status: 'completed',
      });
      await repo.createActivity({
        userId: 'u2',
        clientActivityId: 'c3',
        sportType: 'running',
        title: 'Hill secret u2',
        startedAtUtc: '2026-12-25T06:00:00.000Z',
        durationSeconds: 1200,
        distanceMeters: 3000,
        status: 'completed',
      });

      const pct = await repo.listActivities('u1', { searchQuery: '100%' });
      expect(pct.map((a) => a.title)).toEqual(['Hill 100% effort']);

      const hillDesc = await repo.listActivities('u1', { searchQuery: 'HILL', sortOrder: 'desc' });
      expect(hillDesc.map((a) => a.title)).toEqual(['Upper push', 'Hill 100% effort']);

      const hillAsc = await repo.listActivities('u1', { searchQuery: 'hill', sortOrder: 'asc' });
      expect(hillAsc.map((a) => a.title)).toEqual(['Hill 100% effort', 'Upper push']);

      const filteredSport = await repo.listActivities('u1', {
        searchQuery: 'hill',
        sportType: 'gym',
      });
      expect(filteredSport.map((a) => a.title)).toEqual(['Upper push']);
    } finally {
      await db.closeAsync();
    }
  });
});
