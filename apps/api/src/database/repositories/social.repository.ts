import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database.service';
import type { QueryExecutor } from '../database.types';
import { BaseRepository } from './base.repository';

@Injectable()
export class SocialRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async upsertFollow(
    followerId: string,
    followeeId: string,
    status: 'accepted' | 'requested' = 'accepted',
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `INSERT INTO follows (follower_id, followee_id, status)
       VALUES ($1, $2, $3)
       ON CONFLICT (follower_id, followee_id) DO UPDATE SET status = EXCLUDED.status`,
      [followerId, followeeId, status],
      executor,
    );
  }

  async addReaction(
    activityId: string,
    userId: string,
    reactionType: 'like' | 'fire' | 'clap',
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `INSERT INTO reactions (activity_id, user_id, reaction_type)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [activityId, userId, reactionType],
      executor,
    );
  }

  async blockUser(
    blockerId: string,
    blockedId: string,
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `INSERT INTO user_blocks (blocker_id, blocked_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [blockerId, blockedId],
      executor,
    );
  }
}
