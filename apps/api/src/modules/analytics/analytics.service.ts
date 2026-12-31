import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ActivityType,
  HomeSportBreakdownItem,
  HomeSummaryResponse,
  LatestWorkoutSummary,
} from '@lft-strava/shared';
import { DatabaseService } from '../../database/database.service';
import {
  ActivitiesRepository,
  type ActivityRecord,
} from '../../database/repositories/activities.repository';
import { UsersRepository } from '../../database/repositories/users.repository';
import type { HomeSummaryQueryDto } from './dto/analytics.dto';

const MAX_WEEK_WINDOW_MS = 8 * 24 * 60 * 60 * 1000;

export function normalizeIanaTimezone(raw?: string | null): string {
  const candidate = raw?.trim();
  if (!candidate) {
    return 'UTC';
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

/**
 * Computes the UTC bounds `[weekStartUtc, weekEndUtc)` for the Monday-start week
 * containing `referenceUtc` inside PostgreSQL's IANA timezone rules.
 */
export function resolveUtcWeekBounds(referenceUtc: Date = new Date()): {
  weekStartUtc: string;
  weekEndUtc: string;
} {
  const day = referenceUtc.getUTCDay(); // 0=Sun .. 6=Sat
  const daysSinceMonday = (day + 6) % 7;
  const monday = new Date(
    Date.UTC(
      referenceUtc.getUTCFullYear(),
      referenceUtc.getUTCMonth(),
      referenceUtc.getUTCDate() - daysSinceMonday,
      0,
      0,
      0,
      0,
    ),
  );
  const nextMonday = new Date(monday.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    weekStartUtc: monday.toISOString(),
    weekEndUtc: nextMonday.toISOString(),
  };
}

function mapLatestWorkout(row: ActivityRecord | null): LatestWorkoutSummary | null {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    clientActivityId: row.client_activity_id,
    sportType: row.sport_type,
    engineType: row.engine_type,
    title: row.title,
    startedAtUtc: row.started_at_utc.toISOString(),
    endedAtUtc: row.ended_at_utc.toISOString(),
    activeSeconds: Number(row.moving_seconds ?? 0),
    elapsedSeconds: Number(row.elapsed_seconds ?? 0),
    distanceMeters: row.sport_type === 'gym' ? 0 : Number(row.distance_meters ?? 0),
    elevationGainMeters:
      row.elevation_gain_meters === null ? null : Number(row.elevation_gain_meters),
    visibility: row.visibility,
    version: row.version,
  };
}

interface WeeklySportAggregateRow {
  sport_type: ActivityType;
  workout_count: number;
  distance_meters: number;
  active_seconds: number;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly usersRepo: UsersRepository,
    private readonly activitiesRepo: ActivitiesRepository,
  ) {}

  async getHomeSummary(
    userId: string,
    query: HomeSummaryQueryDto = {},
  ): Promise<HomeSummaryResponse> {
    const user = await this.usersRepo.findById(userId);
    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    const prefs = query.timezone ? null : await this.usersRepo.getPreferences(userId);
    const timezone = normalizeIanaTimezone(query.timezone ?? prefs?.timezone ?? 'UTC');

    const { weekStartUtc, weekEndUtc } = await this.resolveWindow(query, timezone);

    const [aggRes, latestRow] = await Promise.all([
      this.database.query<WeeklySportAggregateRow>(
        `SELECT
           sport_type,
           COUNT(*)::INT AS workout_count,
           COALESCE(
             SUM(CASE WHEN sport_type <> 'gym' THEN distance_meters ELSE 0 END),
             0
           )::DOUBLE PRECISION AS distance_meters,
           COALESCE(SUM(moving_seconds), 0)::INT AS active_seconds
         FROM activities
         WHERE user_id = $1
           AND deleted_at_utc IS NULL
           AND processing_status <> 'soft_flagged'
           AND started_at_utc >= $2::TIMESTAMPTZ
           AND started_at_utc < $3::TIMESTAMPTZ
         GROUP BY sport_type
         ORDER BY sport_type ASC`,
        [userId, weekStartUtc, weekEndUtc],
      ),
      this.activitiesRepo.findLatestForUser(userId),
    ]);

    const bySport: HomeSportBreakdownItem[] = aggRes.rows.map((r) => ({
      sportType: r.sport_type,
      workoutCount: Number(r.workout_count ?? 0),
      distanceMeters: Number(r.distance_meters ?? 0),
      activeSeconds: Number(r.active_seconds ?? 0),
    }));

    const weeklyDistanceMeters = bySport.reduce((sum, item) => sum + item.distanceMeters, 0);
    const weeklyActiveSeconds = bySport.reduce((sum, item) => sum + item.activeSeconds, 0);
    const weeklyWorkoutCount = bySport.reduce((sum, item) => sum + item.workoutCount, 0);

    return {
      weekStartUtc,
      weekEndUtc,
      timezone,
      weeklyDistanceMeters: Math.round(weeklyDistanceMeters * 100) / 100,
      weeklyActiveSeconds,
      weeklyWorkoutCount,
      bySport,
      latestWorkout: mapLatestWorkout(latestRow),
      serverTimeUtc: new Date().toISOString(),
    };
  }

  private async resolveWindow(
    query: HomeSummaryQueryDto,
    timezone: string,
  ): Promise<{ weekStartUtc: string; weekEndUtc: string }> {
    const hasStart = query.weekStartUtc !== undefined;
    const hasEnd = query.weekEndUtc !== undefined;
    if (hasStart !== hasEnd) {
      throw new BadRequestException('Provide both weekStartUtc and weekEndUtc together.');
    }
    if (hasStart && hasEnd) {
      const startMs = Date.parse(query.weekStartUtc!);
      const endMs = Date.parse(query.weekEndUtc!);
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        throw new BadRequestException('weekEndUtc must be strictly after weekStartUtc.');
      }
      if (endMs - startMs > MAX_WEEK_WINDOW_MS) {
        throw new BadRequestException('Weekly summary window cannot exceed 8 days.');
      }
      return {
        weekStartUtc: new Date(startMs).toISOString(),
        weekEndUtc: new Date(endMs).toISOString(),
      };
    }

    // Compute Monday 00:00:00 local -> next Monday 00:00:00 local using PostgreSQL IANA rules.
    const boundsRes = await this.database.query<{ week_start: Date; week_end: Date }>(
      `SELECT
         (date_trunc('week', NOW() AT TIME ZONE $1) AT TIME ZONE $1) AS week_start,
         ((date_trunc('week', NOW() AT TIME ZONE $1) + INTERVAL '7 days') AT TIME ZONE $1) AS week_end`,
      [timezone],
    );
    const row = boundsRes.rows[0];
    if (!row) {
      return resolveUtcWeekBounds();
    }
    return {
      weekStartUtc: row.week_start.toISOString(),
      weekEndUtc: row.week_end.toISOString(),
    };
  }
}
