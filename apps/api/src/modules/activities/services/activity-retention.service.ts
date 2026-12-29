import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvConfig } from '../../../config/env';
import { DatabaseService } from '../../../database/database.service';
import { ActivitiesRepository } from '../../../database/repositories/activities.repository';
import { AppLoggerService } from '../../../logger/app-logger.service';
import { SyncIdempotencyRepository } from '../repositories/sync-idempotency.repository';

export const DEFAULT_DELETED_CONTENT_RETENTION_DAYS = 90;
export const DAILY_RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface RetentionCleanupResult {
  prunedIdempotencyKeys: number;
  deletedGpsPoints: number;
  deletedRoutes: number;
  deletedTrackChunks: number;
  deletedSplits: number;
  deletedGymExercises: number;
  deletedSwimLaps: number;
  deletedSwimSessions: number;
  scrubbedTombstones: number;
}

/**
 * Scheduled daily maintenance for:
 * 1. Expired `sync_idempotency_keys` rows (`SyncIdempotencyRepository.pruneExpired()`).
 * 2. Deleted-activity child content older than 90 days (`ActivitiesRepository.purgeDeletedActivityContentOlderThan(90)`),
 *    preserving minimal durable tombstone rows for cross-device reconciliation.
 */
@Injectable()
export class ActivityRetentionService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly config: ConfigService<ApiEnvConfig, true>,
    private readonly database: DatabaseService,
    private readonly activitiesRepo: ActivitiesRepository,
    private readonly idempotencyRepo: SyncIdempotencyRepository,
    private readonly logger: AppLoggerService,
  ) {}

  onModuleInit(): void {
    const env = this.config.get('NODE_ENV', { infer: true });
    if (env === 'test') {
      return;
    }

    this.timer = setInterval(() => {
      void this.runOnceSafe();
    }, DAILY_RETENTION_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(
    retentionDays = DEFAULT_DELETED_CONTENT_RETENTION_DAYS,
  ): Promise<RetentionCleanupResult> {
    if (this.isRunning) {
      return {
        prunedIdempotencyKeys: 0,
        deletedGpsPoints: 0,
        deletedRoutes: 0,
        deletedTrackChunks: 0,
        deletedSplits: 0,
        deletedGymExercises: 0,
        deletedSwimLaps: 0,
        deletedSwimSessions: 0,
        scrubbedTombstones: 0,
      };
    }

    this.isRunning = true;
    try {
      const result = await this.database.withTransaction(async (client) => {
        const prunedIdempotencyKeys = await this.idempotencyRepo.pruneExpired(client);
        const purged = await this.activitiesRepo.purgeDeletedActivityContentOlderThan(
          retentionDays,
          client,
        );
        return {
          prunedIdempotencyKeys,
          ...purged,
        };
      });

      this.logger.info(
        'Activity retention cleanup completed',
        { retentionDays, ...result },
        'ActivityRetentionService',
      );
      return result;
    } finally {
      this.isRunning = false;
    }
  }

  private async runOnceSafe(): Promise<void> {
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.warn(
        `Activity retention cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
        'ActivityRetentionService',
      );
    }
  }
}
