import type { SqliteExecutor } from './sqlite';

const DELTA_WATERMARK_KEY = 'activities_delta_updated_since_utc';

/**
 * User-scoped key/value repository backed by SQLite v7 `sync_metadata`.
 * Stores delta-pull synchronization watermarks strictly isolated by `user_id`.
 */
export class SyncMetadataRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async getValue(userId: string, key: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ meta_value: string }>(
      `SELECT meta_value FROM sync_metadata WHERE user_id = ? AND meta_key = ?`,
      [userId, key],
    );
    return row?.meta_value ?? null;
  }

  async setValue(
    userId: string,
    key: string,
    value: string,
    nowUtc = new Date().toISOString(),
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sync_metadata (user_id, meta_key, meta_value, updated_at_utc)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, meta_key) DO UPDATE SET
         meta_value = excluded.meta_value,
         updated_at_utc = excluded.updated_at_utc`,
      [userId, key, value, nowUtc],
    );
  }

  async deleteValue(userId: string, key: string): Promise<void> {
    await this.db.runAsync(
      `DELETE FROM sync_metadata WHERE user_id = ? AND meta_key = ?`,
      [userId, key],
    );
  }

  getActivitiesDeltaWatermark(userId: string): Promise<string | null> {
    return this.getValue(userId, DELTA_WATERMARK_KEY);
  }

  setActivitiesDeltaWatermark(
    userId: string,
    watermarkUtc: string,
    nowUtc = new Date().toISOString(),
  ): Promise<void> {
    if (Number.isNaN(Date.parse(watermarkUtc))) {
      throw new Error(`Invalid delta watermark timestamp: "${watermarkUtc}".`);
    }
    return this.setValue(
      userId,
      DELTA_WATERMARK_KEY,
      new Date(Date.parse(watermarkUtc)).toISOString(),
      nowUtc,
    );
  }
}
