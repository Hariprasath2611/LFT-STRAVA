import {
  EXERCISE_LIMITS,
  isExerciseCategory,
  isExerciseEquipmentType,
  isStandardExerciseName,
  normalizeExerciseName,
  type ExerciseCatalogItem,
  type ExerciseCategory,
  type ExerciseEquipmentType,
} from '@lft-strava/shared';
import type { SqliteExecutor } from './sqlite';

export type CustomExerciseSyncStatus = 'pending' | 'synced' | 'failed';

export interface LocalCustomExerciseRecord {
  id: string;
  userId: string;
  name: string;
  category: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
  defaultBodyweight: boolean;
  syncStatus: CustomExerciseSyncStatus;
  dirty: boolean;
  lastError: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  lastSyncedAtUtc: string | null;
}

interface CustomExerciseRow {
  id: string;
  user_id: string;
  name: string;
  muscle_group: string;
  equipment_type: string;
  is_bodyweight: number;
  sync_status: CustomExerciseSyncStatus;
  dirty: number;
  last_error: string | null;
  created_at_utc: string;
  updated_at_utc: string;
  last_synced_at_utc: string | null;
}

function mapRow(row: CustomExerciseRow): LocalCustomExerciseRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: isExerciseCategory(row.muscle_group) ? row.muscle_group : 'Full body',
    equipmentType: isExerciseEquipmentType(row.equipment_type) ? row.equipment_type : 'other',
    defaultBodyweight: row.is_bodyweight === 1 || row.equipment_type === 'bodyweight',
    syncStatus: row.sync_status,
    dirty: row.dirty === 1,
    lastError: row.last_error,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
    lastSyncedAtUtc: row.last_synced_at_utc,
  };
}

/**
 * Per-user offline repository for custom gym exercises (SQLite migration v9).
 * Preserves stable RFC 4122 UUID v4 identifiers across offline creation and server sync.
 */
export class LocalCustomExerciseRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async listByUser(userId: string): Promise<LocalCustomExerciseRecord[]> {
    const rows = await this.db.getAllAsync<CustomExerciseRow>(
      `SELECT * FROM local_custom_exercises
       WHERE user_id = ?
       ORDER BY lower(name) ASC`,
      [userId],
    );
    return rows.map(mapRow);
  }

  async listDirtyByUser(userId: string): Promise<LocalCustomExerciseRecord[]> {
    const rows = await this.db.getAllAsync<CustomExerciseRow>(
      `SELECT * FROM local_custom_exercises
       WHERE user_id = ? AND dirty = 1
       ORDER BY created_at_utc ASC`,
      [userId],
    );
    return rows.map(mapRow);
  }

  async findById(userId: string, id: string): Promise<LocalCustomExerciseRecord | null> {
    const row = await this.db.getFirstAsync<CustomExerciseRow>(
      `SELECT * FROM local_custom_exercises WHERE user_id = ? AND id = ?`,
      [userId, id],
    );
    return row ? mapRow(row) : null;
  }

  async createLocal(params: {
    id: string;
    userId: string;
    name: string;
    category: ExerciseCategory;
    equipmentType: ExerciseEquipmentType;
    defaultBodyweight?: boolean;
    nowUtc?: string;
  }): Promise<LocalCustomExerciseRecord> {
    const name = normalizeExerciseName(params.name);
    if (name.length < EXERCISE_LIMITS.MIN_NAME_LENGTH) {
      throw new Error(
        `Exercise name must be at least ${EXERCISE_LIMITS.MIN_NAME_LENGTH} characters.`,
      );
    }
    if (name.length > EXERCISE_LIMITS.MAX_NAME_LENGTH) {
      throw new Error(
        `Exercise name must be ${EXERCISE_LIMITS.MAX_NAME_LENGTH} characters or fewer.`,
      );
    }
    if (!isExerciseCategory(params.category)) {
      throw new Error('Select a valid muscle group.');
    }
    if (!isExerciseEquipmentType(params.equipmentType)) {
      throw new Error('Select a valid equipment type.');
    }
    if (isStandardExerciseName(name)) {
      throw new Error(`"${name}" already exists in the standard exercise catalog.`);
    }

    const existing = await this.db.getFirstAsync<CustomExerciseRow>(
      `SELECT * FROM local_custom_exercises WHERE user_id = ? AND lower(trim(name)) = lower(trim(?))`,
      [params.userId, name],
    );
    if (existing) {
      throw new Error(`You already have a custom exercise named "${existing.name}".`);
    }

    const now = params.nowUtc ?? new Date().toISOString();
    const isBodyweight = params.defaultBodyweight === true || params.equipmentType === 'bodyweight';
    const equipmentType: ExerciseEquipmentType = isBodyweight
      ? 'bodyweight'
      : params.equipmentType;

    await this.db.runAsync(
      `INSERT INTO local_custom_exercises (
         id, user_id, name, muscle_group, equipment_type, is_bodyweight,
         sync_status, dirty, last_error, created_at_utc, updated_at_utc, last_synced_at_utc
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 1, NULL, ?, ?, NULL)`,
      [params.id, params.userId, name, params.category, equipmentType, isBodyweight ? 1 : 0, now, now],
    );

    const created = await this.findById(params.userId, params.id);
    if (!created) {
      throw new Error('Failed to load newly created custom exercise.');
    }
    return created;
  }

  async markSynced(userId: string, id: string, syncedAtUtc: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE local_custom_exercises
       SET sync_status = 'synced',
           dirty = 0,
           last_error = NULL,
           last_synced_at_utc = ?,
           updated_at_utc = ?
       WHERE user_id = ? AND id = ?`,
      [syncedAtUtc, syncedAtUtc, userId, id],
    );
  }

  async markFailed(userId: string, id: string, errorMessage: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE local_custom_exercises
       SET sync_status = 'failed',
           dirty = 1,
           last_error = ?
       WHERE user_id = ? AND id = ?`,
      [errorMessage.slice(0, 300), userId, id],
    );
  }

  async upsertRemoteSnapshot(
    userId: string,
    remote: ExerciseCatalogItem,
    syncedAtUtc: string,
  ): Promise<void> {
    if (!remote.isCustom) {
      return;
    }
    const existing = await this.db.getFirstAsync<CustomExerciseRow>(
      `SELECT * FROM local_custom_exercises
       WHERE user_id = ? AND (id = ? OR lower(trim(name)) = lower(trim(?)))`,
      [userId, remote.id, remote.name],
    );
    // Never overwrite a dirty local exercise with an older remote snapshot.
    if (existing && existing.dirty === 1 && existing.id === remote.id) {
      return;
    }
    if (existing) {
      await this.db.runAsync(
        `UPDATE local_custom_exercises
         SET name = ?,
             muscle_group = ?,
             equipment_type = ?,
             is_bodyweight = ?,
             sync_status = 'synced',
             dirty = 0,
             last_error = NULL,
             last_synced_at_utc = ?
         WHERE user_id = ? AND id = ?`,
        [
          remote.name,
          remote.category,
          remote.equipmentType,
          remote.defaultBodyweight ? 1 : 0,
          syncedAtUtc,
          userId,
          existing.id,
        ],
      );
      return;
    }
    const createdAt = remote.createdAtUtc ?? syncedAtUtc;
    await this.db.runAsync(
      `INSERT INTO local_custom_exercises (
         id, user_id, name, muscle_group, equipment_type, is_bodyweight,
         sync_status, dirty, last_error, created_at_utc, updated_at_utc, last_synced_at_utc
       ) VALUES (?, ?, ?, ?, ?, ?, 'synced', 0, NULL, ?, ?, ?)`,
      [
        remote.id,
        userId,
        remote.name,
        remote.category,
        remote.equipmentType,
        remote.defaultBodyweight ? 1 : 0,
        createdAt,
        createdAt,
        syncedAtUtc,
      ],
    );
  }
}
