import { Injectable } from '@nestjs/common';
import type { ActivityType } from '@lft-strava/shared';
import { DatabaseService } from '../database.service';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

export interface GoalRecord {
  id: string;
  user_id: string;
  goal_type: 'weekly_distance' | 'monthly_activities' | 'custom_distance' | 'custom_time' | 'daily_steps';
  target_value_si: number;
  eligible_sports: ActivityType[];
  status: 'active' | 'achieved' | 'archived';
  created_at: Date;
}

export interface CreateGoalInput {
  userId: string;
  goalType: GoalRecord['goal_type'];
  targetValueSi: number;
  eligibleSports?: ActivityType[];
}

@Injectable()
export class GoalsRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async createGoal(input: CreateGoalInput, executor?: QueryExecutor): Promise<GoalRecord> {
    const res = await this.execute<GoalRecord>(
      `INSERT INTO goals (user_id, goal_type, target_value_si, eligible_sports)
       VALUES ($1, $2, $3, COALESCE($4, ARRAY['running','walking','cycling','hiking','gym','swimming']::TEXT[]))
       RETURNING *`,
      [input.userId, input.goalType, input.targetValueSi, input.eligibleSports ?? null],
      executor,
    );
    return res.rows[0]!;
  }

  async listActiveByUser(userId: string, executor?: QueryExecutor): Promise<GoalRecord[]> {
    const res = await this.execute<GoalRecord>(
      `SELECT * FROM goals WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC`,
      [userId],
      executor,
    );
    return res.rows;
  }
}
