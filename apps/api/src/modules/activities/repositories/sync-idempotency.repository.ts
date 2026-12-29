import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import type { QueryExecutor } from '../../../database/database.types';
import { BaseRepository } from '../../../database/repositories/base.repository';

export type SyncIdempotencyOperationType = 'create' | 'update' | 'delete';

export interface SyncIdempotencyRow {
  user_id: string;
  idempotency_key: string;
  operation_type: SyncIdempotencyOperationType;
  entity_id: string | null;
  request_hash: string;
  status: 'processing' | 'completed';
  response_status: number | null;
  response_body: Record<string, unknown> | null;
  created_at: Date;
  updated_at: Date;
  expires_at: Date;
}

export type ReserveIdempotencyResult =
  | { state: 'reserved' }
  | { state: 'existing'; record: SyncIdempotencyRow };

/**
 * Transactional, user-scoped idempotency store backed by `sync_idempotency_keys` (migration 007).
 *
 * Concurrency guarantee:
 * `INSERT ... ON CONFLICT (user_id, idempotency_key) DO NOTHING` runs inside the same
 * PostgreSQL transaction as the activity mutation. A concurrent duplicate blocks on the
 * unique-index lock until the first transaction commits (seeing the completed record) or
 * rolls back (acquiring the lock cleanly with zero stuck rows).
 */
@Injectable()
export class SyncIdempotencyRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async reserveOrFetch(
    input: {
      userId: string;
      idempotencyKey: string;
      operationType: SyncIdempotencyOperationType;
      entityId: string | null;
      requestHash: string;
    },
    executor: QueryExecutor,
  ): Promise<ReserveIdempotencyResult> {
    const inserted = await this.execute<{ idempotency_key: string }>(
      `INSERT INTO sync_idempotency_keys (
         user_id, idempotency_key, operation_type, entity_id, request_hash, status
       )
       VALUES ($1, $2, $3, $4, $5, 'processing')
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING idempotency_key`,
      [
        input.userId,
        input.idempotencyKey,
        input.operationType,
        input.entityId,
        input.requestHash,
      ],
      executor,
    );

    if ((inserted.rowCount ?? 0) === 1) {
      return { state: 'reserved' };
    }

    const existing = await this.execute<SyncIdempotencyRow>(
      `SELECT *
       FROM sync_idempotency_keys
       WHERE user_id = $1 AND idempotency_key = $2`,
      [input.userId, input.idempotencyKey],
      executor,
    );

    if (!existing.rows[0]) {
      // Defensive retry if an expired row was purged concurrently between statements.
      return this.reserveOrFetch(input, executor);
    }

    return { state: 'existing', record: existing.rows[0] };
  }

  async markCompleted(
    input: {
      userId: string;
      idempotencyKey: string;
      entityId: string | null;
      responseStatus: number;
      responseBody: Record<string, unknown>;
    },
    executor: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `UPDATE sync_idempotency_keys
       SET status = 'completed',
           entity_id = COALESCE($3, entity_id),
           response_status = $4,
           response_body = $5::jsonb
       WHERE user_id = $1 AND idempotency_key = $2`,
      [
        input.userId,
        input.idempotencyKey,
        input.entityId,
        input.responseStatus,
        JSON.stringify(input.responseBody),
      ],
      executor,
    );
  }

  async pruneExpired(executor?: QueryExecutor): Promise<number> {
    const res = await this.execute(
      `DELETE FROM sync_idempotency_keys WHERE expires_at <= NOW()`,
      [],
      executor,
    );
    return res.rowCount ?? 0;
  }
}
