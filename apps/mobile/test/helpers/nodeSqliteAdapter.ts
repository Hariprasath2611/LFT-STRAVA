import { DatabaseSync } from 'node:sqlite';
import type { SqliteBindValue, SqliteExecutor, SqliteRunResult } from '../../src/services/storage/sqlite';

/**
 * Real SQLite adapter backed by Node.js 24 built-in `node:sqlite` (DatabaseSync).
 * Executes identical SQLite DDL, foreign keys, CHECK constraints, indexes, and transactions
 * as expo-sqlite on device — zero database mocking.
 */
export function openNodeSqliteAdapter(filename = ':memory:'): SqliteExecutor {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON;');
  if (filename !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  let txDepth = 0;

  return {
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

    async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
      const isOuter = txDepth === 0;
      const savepointName = `sp_${txDepth}`;
      txDepth += 1;
      db.exec(isOuter ? 'BEGIN' : `SAVEPOINT ${savepointName}`);
      try {
        const result = await fn();
        db.exec(isOuter ? 'COMMIT' : `RELEASE SAVEPOINT ${savepointName}`);
        return result;
      } catch (error) {
        db.exec(
          isOuter
            ? 'ROLLBACK'
            : `ROLLBACK TO SAVEPOINT ${savepointName}; RELEASE SAVEPOINT ${savepointName}`,
        );
        throw error;
      } finally {
        txDepth -= 1;
      }
    },

    async closeAsync(): Promise<void> {
      db.close();
    },
  };
}
