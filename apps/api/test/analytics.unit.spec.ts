import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../src/database/database.service';
import type {
  ActivitiesRepository,
  ActivityRecord,
} from '../src/database/repositories/activities.repository';
import type { UsersRepository } from '../src/database/repositories/users.repository';
import {
  AnalyticsService,
  normalizeIanaTimezone,
  resolveUtcWeekBounds,
} from '../src/modules/analytics/analytics.service';

describe('AnalyticsService unit tests', () => {
  const createDeps = (opts?: {
    userExists?: boolean;
    aggRows?: Array<{
      sport_type: string;
      workout_count: number;
      distance_meters: number;
      active_seconds: number;
    }>;
    latestRow?: ActivityRecord | null;
  }) => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('date_trunc')) {
        return {
          rows: [
            {
              week_start: new Date('2026-12-28T00:00:00.000Z'),
              week_end: new Date('2027-01-04T00:00:00.000Z'),
            },
          ],
        };
      }
      return { rows: opts?.aggRows ?? [] };
    });

    const database = { query } as unknown as DatabaseService;
    const usersRepo = {
      findById: jest.fn().mockResolvedValue(opts?.userExists === false ? null : { id: 'u1' }),
      getPreferences: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
    } as unknown as UsersRepository;
    const activitiesRepo = {
      findLatestForUser: jest.fn().mockResolvedValue(opts?.latestRow ?? null),
    } as unknown as ActivitiesRepository;

    const service = new AnalyticsService(database, usersRepo, activitiesRepo);
    return { service, query, usersRepo, activitiesRepo };
  };

  it('normalizes valid and invalid IANA timezones safely', () => {
    expect(normalizeIanaTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(normalizeIanaTimezone('Invalid/Zone')).toBe('UTC');
    expect(normalizeIanaTimezone('   ')).toBe('UTC');
  });

  it('computes Monday-start UTC week boundaries including Sunday edge case', () => {
    // 2026-12-27 is Sunday -> belongs to week starting Monday 2026-12-21
    expect(resolveUtcWeekBounds(new Date('2026-12-27T23:59:59.000Z'))).toEqual({
      weekStartUtc: '2026-12-21T00:00:00.000Z',
      weekEndUtc: '2026-12-28T00:00:00.000Z',
    });
    // 2026-12-28 is Monday -> starts new week
    expect(resolveUtcWeekBounds(new Date('2026-12-28T00:00:00.000Z'))).toEqual({
      weekStartUtc: '2026-12-28T00:00:00.000Z',
      weekEndUtc: '2027-01-04T00:00:00.000Z',
    });
  });

  it('throws NotFoundException when user does not exist', async () => {
    const { service } = createDeps({ userExists: false });
    await expect(service.getHomeSummary('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('validates partial or excessive weekStartUtc/weekEndUtc windows', async () => {
    const { service } = createDeps();
    await expect(
      service.getHomeSummary('u1', { weekStartUtc: '2026-12-28T00:00:00.000Z' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getHomeSummary('u1', {
        weekStartUtc: '2026-12-28T00:00:00.000Z',
        weekEndUtc: '2026-12-27T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getHomeSummary('u1', {
        weekStartUtc: '2026-12-01T00:00:00.000Z',
        weekEndUtc: '2026-12-30T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns real aggregated totals and maps moving_seconds as activeSeconds', async () => {
    const latest: ActivityRecord = {
      id: 'a-latest',
      user_id: 'u1',
      client_activity_id: 'c-latest',
      sport_type: 'gym',
      engine_type: 'indoor_manual',
      title: 'Upper Body',
      notes: null,
      started_at_utc: new Date('2026-12-30T10:00:00.000Z'),
      ended_at_utc: new Date('2026-12-30T11:00:00.000Z'),
      local_timezone: 'UTC',
      elapsed_seconds: 3600,
      moving_seconds: 2400,
      distance_meters: 123, // ignored for gym
      elevation_gain_meters: null,
      visibility: 'followers_only',
      processing_status: 'ready',
      version: 1,
      deleted_at_utc: null,
      updated_at: new Date('2026-12-30T11:00:00.000Z'),
    };
    const { service } = createDeps({
      aggRows: [
        { sport_type: 'running', workout_count: 2, distance_meters: 12500.5, active_seconds: 3600 },
        { sport_type: 'gym', workout_count: 1, distance_meters: 0, active_seconds: 2400 },
      ],
      latestRow: latest,
    });

    const res = await service.getHomeSummary('u1');
    expect(res.weeklyDistanceMeters).toBe(12500.5);
    expect(res.weeklyActiveSeconds).toBe(6000);
    expect(res.weeklyWorkoutCount).toBe(3);
    expect(res.latestWorkout?.activeSeconds).toBe(2400);
    expect(res.latestWorkout?.elapsedSeconds).toBe(3600);
    expect(res.latestWorkout?.distanceMeters).toBe(0);
  });
});
