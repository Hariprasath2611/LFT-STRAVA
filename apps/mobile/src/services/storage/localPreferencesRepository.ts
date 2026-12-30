import {
  DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  DEFAULT_USER_PREFERENCES,
  type DistanceUnit,
  type ElevationUnit,
  type MassUnit,
  type PreferencesResponse,
  type RouteMaskingRadiusMeters,
  type UserPreferencesValues,
} from '@lft-strava/shared';
import type { SqliteExecutor } from './sqlite';

export interface LocalPreferencesRecord extends UserPreferencesValues {
  userId: string;
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
  dirty: boolean;
  updatedAtUtc: string;
  lastSyncedAtUtc: string | null;
}

export interface LocalPreferencesPatch {
  distanceUnit?: DistanceUnit;
  elevationUnit?: ElevationUnit;
  gymMassUnit?: MassUnit;
  reduceMotion?: boolean;
  notificationsEnabled?: boolean;
  timezone?: string;
  hideRouteStartEnd?: boolean;
  maskRadiusM?: RouteMaskingRadiusMeters;
}

interface LocalPreferencesRow {
  user_id: string;
  distance_unit: DistanceUnit;
  elevation_unit: ElevationUnit;
  gym_mass_unit: MassUnit;
  reduce_motion: number;
  notifications_enabled: number;
  timezone: string;
  hide_route_start_end: number;
  mask_radius_m: RouteMaskingRadiusMeters;
  dirty: number;
  updated_at_utc: string;
  last_synced_at_utc: string | null;
}

const SYNCED_FIELDS: readonly (keyof UserPreferencesValues)[] = [
  'distanceUnit',
  'elevationUnit',
  'gymMassUnit',
  'reduceMotion',
  'notificationsEnabled',
  'timezone',
];

function mapRow(row: LocalPreferencesRow): LocalPreferencesRecord {
  return {
    userId: row.user_id,
    distanceUnit: row.distance_unit,
    elevationUnit: row.elevation_unit,
    gymMassUnit: row.gym_mass_unit,
    reduceMotion: row.reduce_motion === 1,
    notificationsEnabled: row.notifications_enabled === 1,
    timezone: row.timezone,
    hideRouteStartEnd: row.hide_route_start_end === 1,
    maskRadiusM: row.mask_radius_m,
    dirty: row.dirty === 1,
    updatedAtUtc: row.updated_at_utc,
    lastSyncedAtUtc: row.last_synced_at_utc,
  };
}

export function buildDefaultLocalPreferences(
  userId: string,
  nowUtc: string,
): LocalPreferencesRecord {
  return {
    userId,
    ...DEFAULT_USER_PREFERENCES,
    hideRouteStartEnd: true,
    maskRadiusM: DEFAULT_ROUTE_MASKING_RADIUS_METERS,
    dirty: false,
    updatedAtUtc: nowUtc,
    lastSyncedAtUtc: null,
  };
}

/**
 * User-scoped SQLite repository for `local_preferences` (migration v8).
 * Tracks `dirty` and `updated_at_utc` for offline-first backend preference sync.
 * Privacy fields (`hideRouteStartEnd`, `maskRadiusM`) persist locally only until
 * Phase 11.4 Privacy API ships and never mark the backend preference record dirty.
 */
export class LocalPreferencesRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async get(userId: string): Promise<LocalPreferencesRecord | null> {
    const row = await this.db.getFirstAsync<LocalPreferencesRow>(
      `SELECT user_id, distance_unit, elevation_unit, gym_mass_unit,
              reduce_motion, notifications_enabled, timezone,
              hide_route_start_end, mask_radius_m, dirty,
              updated_at_utc, last_synced_at_utc
       FROM local_preferences
       WHERE user_id = ?`,
      [userId],
    );
    return row ? mapRow(row) : null;
  }

  /**
   * Persists a local user edit immediately.
   * Avoids unnecessary writes when every supplied field already matches the stored value.
   * Marks `dirty = 1` and updates `updated_at_utc` only when a backend-synced field changes.
   */
  async saveLocalUpdate(
    userId: string,
    patch: LocalPreferencesPatch,
    nowUtc = new Date().toISOString(),
  ): Promise<{ record: LocalPreferencesRecord; changed: boolean; syncedFieldChanged: boolean }> {
    return this.db.withTransactionAsync(async (tx) => {
      const existingRow = await tx.getFirstAsync<LocalPreferencesRow>(
        `SELECT user_id, distance_unit, elevation_unit, gym_mass_unit,
                reduce_motion, notifications_enabled, timezone,
                hide_route_start_end, mask_radius_m, dirty,
                updated_at_utc, last_synced_at_utc
         FROM local_preferences
         WHERE user_id = ?`,
        [userId],
      );

      const base = existingRow ? mapRow(existingRow) : buildDefaultLocalPreferences(userId, nowUtc);
      const next: LocalPreferencesRecord = {
        ...base,
        distanceUnit: patch.distanceUnit ?? base.distanceUnit,
        elevationUnit: patch.elevationUnit ?? base.elevationUnit,
        gymMassUnit: patch.gymMassUnit ?? base.gymMassUnit,
        reduceMotion: patch.reduceMotion ?? base.reduceMotion,
        notificationsEnabled: patch.notificationsEnabled ?? base.notificationsEnabled,
        timezone: patch.timezone !== undefined ? patch.timezone.trim() || base.timezone : base.timezone,
        hideRouteStartEnd: patch.hideRouteStartEnd ?? base.hideRouteStartEnd,
        maskRadiusM: patch.maskRadiusM ?? base.maskRadiusM,
      };

      const syncedFieldChanged = SYNCED_FIELDS.some((key) => next[key] !== base[key]);
      const localOnlyChanged =
        next.hideRouteStartEnd !== base.hideRouteStartEnd || next.maskRadiusM !== base.maskRadiusM;
      const changed = syncedFieldChanged || localOnlyChanged;

      if (existingRow && !changed) {
        return { record: base, changed: false, syncedFieldChanged: false };
      }

      const nextDirty = syncedFieldChanged ? true : base.dirty;
      const nextUpdatedAt = syncedFieldChanged ? nowUtc : base.updatedAtUtc;

      const persisted: LocalPreferencesRecord = {
        ...next,
        dirty: nextDirty,
        updatedAtUtc: nextUpdatedAt,
      };

      await tx.runAsync(
        `INSERT INTO local_preferences (
           user_id, distance_unit, elevation_unit, gym_mass_unit,
           reduce_motion, notifications_enabled, timezone,
           hide_route_start_end, mask_radius_m, dirty,
           updated_at_utc, last_synced_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           distance_unit = excluded.distance_unit,
           elevation_unit = excluded.elevation_unit,
           gym_mass_unit = excluded.gym_mass_unit,
           reduce_motion = excluded.reduce_motion,
           notifications_enabled = excluded.notifications_enabled,
           timezone = excluded.timezone,
           hide_route_start_end = excluded.hide_route_start_end,
           mask_radius_m = excluded.mask_radius_m,
           dirty = excluded.dirty,
           updated_at_utc = excluded.updated_at_utc,
           last_synced_at_utc = excluded.last_synced_at_utc`,
        [
          persisted.userId,
          persisted.distanceUnit,
          persisted.elevationUnit,
          persisted.gymMassUnit,
          persisted.reduceMotion ? 1 : 0,
          persisted.notificationsEnabled ? 1 : 0,
          persisted.timezone,
          persisted.hideRouteStartEnd ? 1 : 0,
          persisted.maskRadiusM,
          persisted.dirty ? 1 : 0,
          persisted.updatedAtUtc,
          persisted.lastSyncedAtUtc,
        ],
      );

      return { record: persisted, changed, syncedFieldChanged };
    });
  }

  /**
   * Stores an authoritative server preference snapshot while keeping local-only
   * privacy fields (`hideRouteStartEnd`, `maskRadiusM`) intact.
   */
  async applyRemoteSnapshot(
    userId: string,
    remote: PreferencesResponse,
    syncedAtUtc = new Date().toISOString(),
  ): Promise<LocalPreferencesRecord> {
    return this.db.withTransactionAsync(async (tx) => {
      const existingRow = await tx.getFirstAsync<LocalPreferencesRow>(
        `SELECT user_id, distance_unit, elevation_unit, gym_mass_unit,
                reduce_motion, notifications_enabled, timezone,
                hide_route_start_end, mask_radius_m, dirty,
                updated_at_utc, last_synced_at_utc
         FROM local_preferences
         WHERE user_id = ?`,
        [userId],
      );

      const hideRouteStartEnd = existingRow ? existingRow.hide_route_start_end === 1 : true;
      const maskRadiusM = existingRow
        ? existingRow.mask_radius_m
        : DEFAULT_ROUTE_MASKING_RADIUS_METERS;

      await tx.runAsync(
        `INSERT INTO local_preferences (
           user_id, distance_unit, elevation_unit, gym_mass_unit,
           reduce_motion, notifications_enabled, timezone,
           hide_route_start_end, mask_radius_m, dirty,
           updated_at_utc, last_synced_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           distance_unit = excluded.distance_unit,
           elevation_unit = excluded.elevation_unit,
           gym_mass_unit = excluded.gym_mass_unit,
           reduce_motion = excluded.reduce_motion,
           notifications_enabled = excluded.notifications_enabled,
           timezone = excluded.timezone,
           dirty = 0,
           updated_at_utc = excluded.updated_at_utc,
           last_synced_at_utc = excluded.last_synced_at_utc`,
        [
          userId,
          remote.distanceUnit,
          remote.elevationUnit,
          remote.gymMassUnit,
          remote.reduceMotion ? 1 : 0,
          remote.notificationsEnabled ? 1 : 0,
          remote.timezone,
          hideRouteStartEnd ? 1 : 0,
          maskRadiusM,
          remote.updatedAtUtc,
          syncedAtUtc,
        ],
      );

      return {
        userId,
        distanceUnit: remote.distanceUnit,
        elevationUnit: remote.elevationUnit,
        gymMassUnit: remote.gymMassUnit,
        reduceMotion: remote.reduceMotion,
        notificationsEnabled: remote.notificationsEnabled,
        timezone: remote.timezone,
        hideRouteStartEnd,
        maskRadiusM,
        dirty: false,
        updatedAtUtc: remote.updatedAtUtc,
        lastSyncedAtUtc: syncedAtUtc,
      };
    });
  }

  /**
   * Clears `dirty` and records the server timestamp ONLY if the local row has not
   * been modified again since the push started (`updated_at_utc === pushedUpdatedAtUtc`).
   * Prevents mid-flight edits from being silently marked clean or overwritten.
   */
  async markSyncedIfUnchanged(
    userId: string,
    pushedUpdatedAtUtc: string,
    serverUpdatedAtUtc: string,
    syncedAtUtc = new Date().toISOString(),
  ): Promise<boolean> {
    const result = await this.db.runAsync(
      `UPDATE local_preferences
       SET dirty = 0,
           updated_at_utc = ?,
           last_synced_at_utc = ?
       WHERE user_id = ?
         AND updated_at_utc = ?`,
      [serverUpdatedAtUtc, syncedAtUtc, userId, pushedUpdatedAtUtc],
    );
    return result.changes > 0;
  }
}
