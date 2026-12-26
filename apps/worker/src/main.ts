import { Worker } from 'bullmq';
import Redis from 'ioredis';
import type { DependencyCheckResult } from '@lft-strava/shared';
import { validateWorkerEnv } from './config/env';
import { createHealthServer } from './health-server';
import { WorkerLogger } from './logger';
import { ACTIVE_FOUNDATION_QUEUES, WORKER_QUEUES } from './queues/registry';

async function bootstrap(): Promise<void> {
  const logger = new WorkerLogger();
  const env = validateWorkerEnv(process.env);

  const redis = new Redis({
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD && env.REDIS_PASSWORD.length > 0 ? env.REDIS_PASSWORD : undefined,
    maxRetriesPerRequest: null,
    lazyConnect: true,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });

  redis.on('error', (err) => {
    logger.warn('Redis connection error', { error: err.message });
  });

  redis.on('ready', () => {
    logger.info('Redis connection ready', { host: env.REDIS_HOST, port: env.REDIS_PORT });
  });

  const checkRedis = async (): Promise<DependencyCheckResult> => {
    const started = Date.now();
    try {
      if (redis.status === 'wait') {
        await redis.connect();
      }
      const reply = await redis.ping();
      const latencyMs = Date.now() - started;
      return reply === 'PONG'
        ? { status: 'ok', latencyMs }
        : { status: 'error', latencyMs, message: `Unexpected reply: ${reply}` };
    } catch (error) {
      return {
        status: 'error',
        latencyMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Redis unavailable',
      };
    }
  };

  // Minimal internal connectivity worker only — no production business jobs in Milestone 01.
  const connectivityWorker = new Worker(
    WORKER_QUEUES.SYSTEM_CONNECTIVITY,
    async (job) => {
      logger.info('Processed internal connectivity check job', {
        jobId: job.id,
        name: job.name,
      });
      return { acknowledged: true, processedAt: new Date().toISOString() };
    },
    {
      connection: {
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        password:
          env.REDIS_PASSWORD && env.REDIS_PASSWORD.length > 0 ? env.REDIS_PASSWORD : undefined,
      },
    },
  );

  connectivityWorker.on('error', (err) => {
    logger.warn('BullMQ worker error', { queue: WORKER_QUEUES.SYSTEM_CONNECTIVITY, error: err.message });
  });

  const server = createHealthServer(checkRedis);
  server.listen(env.WORKER_HEALTH_PORT, () => {
    logger.info('LFT-STRAVA worker foundation started', {
      healthPort: env.WORKER_HEALTH_PORT,
      activeQueues: ACTIVE_FOUNDATION_QUEUES,
    });
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info('Graceful shutdown initiated', { signal });
    server.close();
    await connectivityWorker.close().catch(() => undefined);
    await redis.quit().catch(() => redis.disconnect());
    logger.info('Worker shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void bootstrap();
