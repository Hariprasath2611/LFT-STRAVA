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
  withTransactionAsync<T>(fn: (tx: SqliteExecutor) => Promise<T>): Promise<T>;
  closeAsync(): Promise<void>;
}

/**
 * Serializes top-level transactions on a single SQLite connection with a FIFO async mutex
 * and provides SQLite SAVEPOINT support strictly on the scoped `tx` executor passed into `fn`.
 *
 * Why this is required for expo-sqlite:
 * `expo-sqlite`'s `db.withTransactionAsync` executes raw `BEGIN` / `COMMIT` / `ROLLBACK`
 * without a mutex or savepoint tracking. Any overlapping or nested call throws
 * `cannot start a transaction within a transaction`.
 */
export function wrapWithSerializedTransactions(raw: {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: readonly SqliteBindValue[]): Promise<SqliteRunResult>;
  getFirstAsync<T>(sql: string, params?: readonly SqliteBindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: readonly SqliteBindValue[]): Promise<T[]>;
  closeAsync(): Promise<void>;
}): SqliteExecutor {
  let txQueue: Promise<void> = Promise.resolve();
  let savepointCounter = 0;

  function makeScopedExecutor(depth: number): SqliteExecutor {
    return {
      execAsync: (sql) => raw.execAsync(sql),
      runAsync: (sql, params) => raw.runAsync(sql, params),
      getFirstAsync: (sql, params) => raw.getFirstAsync(sql, params),
      getAllAsync: (sql, params) => raw.getAllAsync(sql, params),
      async withTransactionAsync<T>(fn: (innerTx: SqliteExecutor) => Promise<T>): Promise<T> {
        savepointCounter += 1;
        const spName = `lft_sp_${depth}_${savepointCounter}`;
        await raw.execAsync(`SAVEPOINT ${spName}`);
        try {
          const result = await fn(makeScopedExecutor(depth + 1));
          await raw.execAsync(`RELEASE SAVEPOINT ${spName}`);
          return result;
        } catch (error) {
          try {
            await raw.execAsync(`ROLLBACK TO SAVEPOINT ${spName}; RELEASE SAVEPOINT ${spName}`);
          } catch {
            // Preserve the original error if SQLite already rolled back the savepoint.
          }
          throw error;
        }
      },
      closeAsync: () => raw.closeAsync(),
    };
  }

  return {
    execAsync: (sql) => raw.execAsync(sql),
    runAsync: (sql, params) => raw.runAsync(sql, params),
    getFirstAsync: (sql, params) => raw.getFirstAsync(sql, params),
    getAllAsync: (sql, params) => raw.getAllAsync(sql, params),
    withTransactionAsync<T>(fn: (tx: SqliteExecutor) => Promise<T>): Promise<T> {
      const run = async (): Promise<T> => {
        await raw.execAsync('BEGIN');
        try {
          const result = await fn(makeScopedExecutor(1));
          await raw.execAsync('COMMIT');
          return result;
        } catch (error) {
          try {
            await raw.execAsync('ROLLBACK');
          } catch {
            // SQLite may already have rolled back; preserve original error.
          }
          throw error;
        }
      };

      // Chain onto txQueue so concurrent top-level callers wait cleanly instead of firing nested BEGIN.
      const resultPromise = txQueue.then(run, run);
      txQueue = resultPromise.then(
        () => undefined,
        () => undefined,
      );
      return resultPromise;
    },
    closeAsync: () => raw.closeAsync(),
  };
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

    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(migration.upSql);
      await tx.runAsync(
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
  return wrapWithSerializedTransactions({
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
    closeAsync: () => db.closeAsync(),
  });
}

const openDatabasePromises = new Map<string, Promise<SqliteExecutor>>();

export async function openLocalDatabase(
  databaseName: string = LOCAL_DATABASE_NAME,
): Promise<SqliteExecutor> {
  const existing = openDatabasePromises.get(databaseName);
  if (existing) {
    return existing;
  }

  // Single-flight per database name so PreferencesProvider, ActivityDataProvider, and
  // account cleanup all share ONE serialized txQueue mutex over the underlying native handle.
  const pending = (async (): Promise<SqliteExecutor> => {
    const rawDb = await SQLite.openDatabaseAsync(databaseName);
    const baseAdapter = createExpoSqliteAdapter(rawDb);
    const managedAdapter: SqliteExecutor = {
      ...baseAdapter,
      async closeAsync(): Promise<void> {
        openDatabasePromises.delete(databaseName);
        await baseAdapter.closeAsync();
      },
    };
    await managedAdapter.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    const applied = await runSqliteMigrations(managedAdapter, ACTIVITY_SQLITE_MIGRATIONS);
    if (applied.length > 0) {
      logger.info('Applied local SQLite migrations', { database: databaseName, applied });
    }
    return managedAdapter;
  })();

  openDatabasePromises.set(databaseName, pending);
  try {
    return await pending;
  } catch (error) {
    openDatabasePromises.delete(databaseName);
    throw error;
  }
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
