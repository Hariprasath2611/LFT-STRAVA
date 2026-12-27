import { Inject } from '@nestjs/common';
import type { QueryResult, QueryResultRow } from 'pg';
import { mapDatabaseError } from '../database.errors';
import { DatabaseService } from '../database.service';
import type { QueryExecutor } from '../database.types';

/**
 * Shared repository base encapsulating parameterized query execution and DB error mapping.
 * Every method accepts an optional transactional QueryExecutor (PoolClient) so callers
 * can compose multi-repository writes inside DatabaseService.withTransaction().
 */
export abstract class BaseRepository {
  constructor(@Inject(DatabaseService) protected readonly database: DatabaseService) {}

  protected async execute<T extends QueryResultRow>(
    sql: string,
    params: readonly unknown[] = [],
    executor?: QueryExecutor,
  ): Promise<QueryResult<T>> {
    try {
      const target = executor ?? this.database;
      return await target.query<T>(sql, params as unknown[]);
    } catch (error) {
      throw mapDatabaseError(error);
    }
  }
}
