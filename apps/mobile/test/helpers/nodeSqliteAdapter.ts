import { DatabaseSync } from 'node:sqlite';
import {
  wrapWithSerializedTransactions,
  type SqliteBindValue,
  type SqliteExecutor,
  type SqliteRunResult,
} from '../../src/services/storage/sqlite';

export interface NodeSqliteAdapterOptions {
  /**
   * When true, bypasses transaction serialization to mimic unpatched expo-sqlite
   * so regression tests can reproduce `cannot start a transaction within a transaction`.
   */
  rawUnserializedTransactions?: boolean;
}

/**
 * Real SQLite adapter backed by Node.js 24 built-in `node:sqlite` (DatabaseSync).
 * Executes identical SQLite DDL, foreign keys, CHECK constraints, indexes, and
 * serialized/savepoint transactions as production `createExpoSqliteAdapter`.
 */
export function openNodeSqliteAdapter(
  filename = ':memory:',
  options: NodeSqliteAdapterOptions = {},
): SqliteExecutor {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON;');
  if (filename !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  const raw = {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },

    async runAsync(sql: string, params: readonly SqliteBindValue[] = []): Promise<SqliteRunResult> {
      const stmt = db.prepare(sql);
      const info = stmt.run(...params);
      return {
        changes: Number(info.changes),
        lastInsertRowId: Number(info.lastInsertRowid),
      };
    },

    async getFirstAsync<T>(sql: string, params: readonly SqliteBindValue[] = []): Promise<T | null> {
      const stmt = db.prepare(sql);
      const row = stmt.get(...params) as T | undefined;
      return row ?? null;
    },

    async getAllAsync<T>(sql: string, params: readonly SqliteBindValue[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      return stmt.all(...params) as T[];
    },

    async closeAsync(): Promise<void> {
      db.close();
    },
  };

  if (options.rawUnserializedTransactions) {
    return {
      ...raw,
      async withTransactionAsync<T>(fn: (tx: SqliteExecutor) => Promise<T>): Promise<T> {
        await raw.execAsync('BEGIN');
        try {
          const result = await fn(this);
          await raw.execAsync('COMMIT');
          return result;
        } catch (error) {
          try {
            await raw.execAsync('ROLLBACK');
          } catch {
            // Preserve original SQLite error.
          }
          throw error;
        }
      },
    };
  }

  return wrapWithSerializedTransactions(raw);
}
