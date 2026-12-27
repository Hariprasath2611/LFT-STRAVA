import { Injectable } from '@nestjs/common';
import type { ActivityType } from '@lft-strava/shared';
import { DatabaseService } from '../database.service';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

export interface ChallengeRecord {
  id: string;
  title: string;
  eligible_sports: ActivityType[];
  metric_type: 'distance' | 'active_time' | 'workout_count' | 'streak';
  target_value_si: number;
  starts_at_utc: Date;
  ends_at_utc: Date;
  status: 'draft' | 'upcoming' | 'active' | 'completed';
}

export interface CreateChallengeInput {
  title: string;
  eligibleSports: ActivityType[];
  metricType: ChallengeRecord['metric_type'];
  targetValueSi: number;
  startsAtUtc: string;
  endsAtUtc: string;
}

@Injectable()
export class ChallengesRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async createChallenge(
    input: CreateChallengeInput,
    executor?: QueryExecutor,
  ): Promise<ChallengeRecord> {
    const res = await this.execute<ChallengeRecord>(
      `INSERT INTO challenges (title, eligible_sports, metric_type, target_value_si, starts_at_utc, ends_at_utc)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        input.title,
        input.eligibleSports,
        input.metricType,
        input.targetValueSi,
        input.startsAtUtc,
        input.endsAtUtc,
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async joinChallenge(
    challengeId: string,
    userId: string,
    isHiddenFromLeaderboard = false,
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `INSERT INTO challenge_participants (challenge_id, user_id, is_hidden_from_leaderboard)
       VALUES ($1, $2, $3)
       ON CONFLICT (challenge_id, user_id) DO NOTHING`,
      [challengeId, userId, isHiddenFromLeaderboard],
      executor,
    );
  }
}
