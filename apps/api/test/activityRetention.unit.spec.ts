import type { ConfigService } from '@nestjs/config';
import type { ApiEnvConfig } from '../src/config/env';
import type { DatabaseService } from '../src/database/database.service';
import type { ActivitiesRepository } from '../src/database/repositories/activities.repository';
import type { AppLoggerService } from '../src/logger/app-logger.service';
import type { SyncIdempotencyRepository } from '../src/modules/activities/repositories/sync-idempotency.repository';
import {
  ActivityRetentionService,
  DEFAULT_DELETED_CONTENT_RETENTION_DAYS,
} from '../src/modules/activities/services/activity-retention.service';

describe('ActivityRetentionService unit tests', () => {
  const createDeps = (env: ApiEnvConfig['NODE_ENV'] = 'test') => {
    const fakeClient = { query: jest.fn() };
    const database = {
      withTransaction: jest.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(fakeClient)),
    } as unknown as DatabaseService;

    const activitiesRepo = {
      purgeDeletedActivityContentOlderThan: jest.fn().mockResolvedValue({
        deletedGpsPoints: 12,
        deletedRoutes: 1,
        deletedTrackChunks: 2,
        deletedSplits: 3,
        deletedGymExercises: 4,
        deletedSwimLaps: 5,
        deletedSwimSessions: 1,
        scrubbedTombstones: 2,
      }),
    } as unknown as ActivitiesRepository;

    const idempotencyRepo = {
      pruneExpired: jest.fn().mockResolvedValue(7),
    } as unknown as SyncIdempotencyRepository;

    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLoggerService;

    const config = {
      get: jest.fn(() => env),
    } as unknown as ConfigService<ApiEnvConfig, true>;

    const service = new ActivityRetentionService(
      config,
      database,
      activitiesRepo,
      idempotencyRepo,
      logger,
    );

    return { service, database, activitiesRepo, idempotencyRepo, logger, fakeClient };
  };

  it('runs idempotency pruning and 90-day deleted-content cleanup inside one transaction', async () => {
    const { service, database, activitiesRepo, idempotencyRepo, logger, fakeClient } = createDeps();

    const result = await service.runOnce();

    expect(database.withTransaction).toHaveBeenCalledTimes(1);
    expect(idempotencyRepo.pruneExpired).toHaveBeenCalledWith(fakeClient);
    expect(activitiesRepo.purgeDeletedActivityContentOlderThan).toHaveBeenCalledWith(
      DEFAULT_DELETED_CONTENT_RETENTION_DAYS,
      fakeClient,
    );
    expect(result).toEqual({
      prunedIdempotencyKeys: 7,
      deletedGpsPoints: 12,
      deletedRoutes: 1,
      deletedTrackChunks: 2,
      deletedSplits: 3,
      deletedGymExercises: 4,
      deletedSwimLaps: 5,
      deletedSwimSessions: 1,
      scrubbedTombstones: 2,
    });
    expect(logger.info).toHaveBeenCalledWith(
      'Activity retention cleanup completed',
      expect.objectContaining({ prunedIdempotencyKeys: 7, scrubbedTombstones: 2 }),
      'ActivityRetentionService',
    );
  });

  it('skips scheduling timers in test environment', () => {
    jest.useFakeTimers();
    try {
      const { service } = createDeps('test');
      service.onModuleInit();
      expect(jest.getTimerCount()).toBe(0);
      service.onModuleDestroy();
    } finally {
      jest.useRealTimers();
    }
  });
});
