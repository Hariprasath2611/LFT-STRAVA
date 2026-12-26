import * as SQLite from 'expo-sqlite';
import { logger } from '../logger';
import { ACTIVITY_SQLITE_MIGRATIONS } from './migrations/activityMigrations';

export const LOCAL_DATABASE_NAME = 'lft_strava_local.db';

export type SqliteBindValue = string | number | null | Uint8Array;

export interface SqliteRunResult {
  changes: number;
  lastInsertRowId?: number;
}

/**
 * Minimal async SQLite contract matching expo-sqlite so production mobile code
 * and real Node 24 node:sqlite integration tests execute identical SQL & transactions.
 */
export interface SqliteExecutor {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: readonly SqliteBindValue[]): Promise<SqliteRunResult>;
  getFirstAsync<T>(sql: string, params?: readonly SqliteBindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: readonly SqliteBindValue[]): Promise<T[]>;
  withTransactionAsync<T>(fn: () => Promise<T>): Promise<T>;
  closeAsync(): Promise<void>;
}

export interface SqliteMigration {
  version: number;
  name: string;
  upSql: string;
}

export async function runSqliteMigrations(
  db: SqliteExecutor,
  migrations: readonly SqliteMigration[] = ACTIVITY_SQLITE_MIGRATIONS,
): Promise<number[]> {
  await db.execAsync(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS local_schema_migrations (
      version        INTEGER PRIMARY KEY,
      name           TEXT NOT NULL,
      applied_at_utc TEXT NOT NULL
    );
  `);

  const rows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM local_schema_migrations ORDER BY version ASC',
  );
  const appliedSet = new Set(rows.map((r) => r.version));

  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const newlyApplied: number[] = [];

  for (const migration of sorted) {
    if (appliedSet.has(migration.version)) {
      continue;
    }

    await db.withTransactionAsync(async () => {
      await db.execAsync(migration.upSql);
      await db.runAsync(
        `INSERT INTO local_schema_migrations (version, name, applied_at_utc)
         VALUES (?, ?, ?)`,
        [migration.version, migration.name, new Date().toISOString()],
      );
    });
    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}

export async function getSqliteMigrationVersion(db: SqliteExecutor): Promise<number> {
  const tableCheck = await db.getFirstAsync<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'local_schema_migrations'`,
  );
  if (!tableCheck) {
    return 0;
  }
  const row = await db.getFirstAsync<{ max_version: number | null }>(
    'SELECT MAX(version) AS max_version FROM local_schema_migrations',
  );
  return row?.max_version ?? 0;
}

export function createExpoSqliteAdapter(db: SQLite.SQLiteDatabase): SqliteExecutor {
  return {
    execAsync: (sql) => db.execAsync(sql),
    async runAsync(sql, params = []) {
      const result = await db.runAsync(sql, [...params]);
      return {
        changes: result.changes,
        lastInsertRowId: result.lastInsertRowId,
      };
    },
    getFirstAsync: (sql, params = []) => db.getFirstAsync(sql, [...params]),
    getAllAsync: (sql, params = []) => db.getAllAsync(sql, [...params]),
    async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
      let value!: T;
      await db.withTransactionAsync(async () => {
        value = await fn();
      });
      return value;
    },
    closeAsync: () => db.closeAsync(),
  };
}

export async function openLocalDatabase(
  databaseName: string = LOCAL_DATABASE_NAME,
): Promise<SqliteExecutor> {
  const rawDb = await SQLite.openDatabaseAsync(databaseName);
  const adapter = createExpoSqliteAdapter(rawDb);
  await adapter.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const applied = await runSqliteMigrations(adapter, ACTIVITY_SQLITE_MIGRATIONS);
  if (applied.length > 0) {
    logger.info('Applied local SQLite migrations', { database: databaseName, applied });
  }
  return adapter;
}

/**
 * Preserved Milestone 01 readiness helper — opens the single local SQLite DB with WAL mode.
 */
export async function checkSqliteReadiness(): Promise<{ ready: boolean; mode?: string }> {
  let db: SQLite.SQLiteDatabase | null = null;
  try {
    db = await SQLite.openDatabaseAsync(LOCAL_DATABASE_NAME);
    const row = await db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode = WAL;');
    const mode = row?.journal_mode ?? 'unknown';
    logger.info('SQLite local database ready', { database: LOCAL_DATABASE_NAME, mode });
    return { ready: true, mode };
  } catch (error) {
    logger.error('SQLite readiness check failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return { ready: false };
  } finally {
    await db?.closeAsync().catch(() => undefined);
  }
}
