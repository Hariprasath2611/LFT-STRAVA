import { HttpException, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import type { ApiEnvConfig } from '../config/env';
import { AppLoggerService } from '../logger/app-logger.service';
import { mapDatabaseError } from './database.errors';
import type {
  DatabasePoolOptions,
  QueryExecutor,
  TransactionCallback,
} from './database.types';

export function createPgPool(options: DatabasePoolOptions): Pool {
  return new Pool({
    connectionString: options.connectionString,
    min: options.min,
    max: options.max,
    idleTimeoutMillis: options.idleTimeoutMillis,
    connectionTimeoutMillis: options.connectionTimeoutMillis,
    statement_timeout: options.statementTimeoutMillis,
    ssl: options.ssl ? { rejectUnauthorized: true } : false,
  });
}

@Injectable()
export class DatabaseService implements QueryExecutor, OnModuleDestroy {
  private readonly pool: Pool;
  private closed = false;

  constructor(
    config: ConfigService<ApiEnvConfig, true>,
    private readonly logger: AppLoggerService,
  ) {
    this.pool = createPgPool({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      min: config.get('DATABASE_POOL_MIN', { infer: true }),
      max: config.get('DATABASE_POOL_MAX', { infer: true }),
      idleTimeoutMillis: config.get('DATABASE_IDLE_TIMEOUT_MS', { infer: true }),
      connectionTimeoutMillis: config.get('DATABASE_CONNECT_TIMEOUT_MS', { infer: true }),
      statementTimeoutMillis: config.get('DATABASE_STATEMENT_TIMEOUT_MS', { infer: true }),
      ssl: config.get('DATABASE_SSL', { infer: true }) ?? false,
    });

    this.pool.on('error', (err) => {
      this.logger.error('Unexpected idle PostgreSQL client error', err.stack, 'DatabaseService');
    });
  }

  getPool(): Pool {
    return this.pool;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly unknown[] = [],
  ): Promise<QueryResult<T>> {
    try {
      return await this.pool.query<T>(text, params as unknown[]);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }

  async withTransaction<T>(callback: TransactionCallback<T>): Promise<T> {
    let client: PoolClient | null = null;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      if (error instanceof HttpException) {
        throw error;
      }
      throw mapDatabaseError(error);
    } finally {
      client?.release();
    }
  }

  async checkHealth(): Promise<{ ok: boolean; postgisVersion: string | null; message?: string }> {
    try {
      const res = await this.pool.query<{ postgis_version: string | null }>(
        `SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN PostGIS_Version() ELSE NULL END AS postgis_version`,
      );
      const postgisVersion = res.rows[0]?.postgis_version ?? null;
      return { ok: Boolean(postgisVersion), postgisVersion };
    } catch (error) {
      const dbErr = mapDatabaseError(error);
      return { ok: false, postgisVersion: null, message: dbErr.message };
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
    this.logger.info('PostgreSQL connection pool closed cleanly', undefined, 'DatabaseService');
  }
}
