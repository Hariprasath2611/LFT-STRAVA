import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DependencyCheckResult, ReadinessResponse } from '@lft-strava/shared';
import Redis from 'ioredis';
import { Client as PgClient } from 'pg';
import type { ApiEnvConfig } from '../../config/env';

const PROBE_TIMEOUT_MS = 1500;

@Injectable()
export class ReadinessService {
  constructor(private readonly config: ConfigService<ApiEnvConfig, true>) {}

  async checkReadiness(): Promise<{ httpStatus: number; body: ReadinessResponse }> {
    const [postgres, redis] = await Promise.all([this.checkPostgres(), this.checkRedis()]);
    const allOk = postgres.status === 'ok' && redis.status === 'ok';

    return {
      httpStatus: allOk ? 200 : 503,
      body: {
        status: allOk ? 'ok' : 'degraded',
        service: 'lft-strava-api',
        version: '0.1.0',
        timestamp: new Date().toISOString(),
        dependencies: {
          postgres,
          redis,
        },
      },
    };
  }

  protected async checkPostgres(): Promise<DependencyCheckResult> {
    const started = Date.now();
    const client = new PgClient({
      connectionString: this.config.get('DATABASE_URL', { infer: true }),
      connectionTimeoutMillis: PROBE_TIMEOUT_MS,
      statement_timeout: PROBE_TIMEOUT_MS,
    });

    try {
      await client.connect();
      const res = await client.query<{ postgis_version: string | null }>(
        `SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN PostGIS_Version() ELSE NULL END AS postgis_version`,
      );
      const latencyMs = Date.now() - started;
      const postgisVersion = res.rows[0]?.postgis_version;
      if (!postgisVersion) {
        return {
          status: 'degraded',
          latencyMs,
          message: 'PostgreSQL reachable, PostGIS extension not enabled.',
        };
      }
      return { status: 'ok', latencyMs, message: `PostGIS ${postgisVersion}` };
    } catch (error) {
      return {
        status: 'error',
        latencyMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'PostgreSQL connection failed',
      };
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  protected async checkRedis(): Promise<DependencyCheckResult> {
    const started = Date.now();
    const password = this.config.get('REDIS_PASSWORD', { infer: true });
    const redis = new Redis({
      host: this.config.get('REDIS_HOST', { infer: true }),
      port: this.config.get('REDIS_PORT', { infer: true }),
      password: password && password.length > 0 ? password : undefined,
      connectTimeout: PROBE_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: () => null,
    });

    try {
      redis.on('error', () => undefined);
      await redis.connect();
      const reply = await redis.ping();
      const latencyMs = Date.now() - started;
      return reply === 'PONG'
        ? { status: 'ok', latencyMs }
        : { status: 'error', latencyMs, message: `Unexpected ping reply: ${reply}` };
    } catch (error) {
      return {
        status: 'error',
        latencyMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Redis connection failed',
      };
    } finally {
      redis.disconnect();
    }
  }
}
