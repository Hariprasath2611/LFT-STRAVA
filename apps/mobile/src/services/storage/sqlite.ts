import * as SQLite from 'expo-sqlite';
import { logger } from '../logger';

const DATABASE_NAME = 'lft_strava_local.db';

/**
 * SQLite readiness adapter for offline-first persistence (ADR-005).
 *
 * Milestone 01 intentionally creates NO production workout schemas or sync tables yet.
 * It verifies database open capability and enables WAL journaling mode.
 */
export async function checkSqliteReadiness(): Promise<{ ready: boolean; mode?: string }> {
  let db: SQLite.SQLiteDatabase | null = null;
  try {
    db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    const row = await db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode = WAL;');
    const mode = row?.journal_mode ?? 'unknown';
    logger.info('SQLite local database ready', { database: DATABASE_NAME, mode });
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
