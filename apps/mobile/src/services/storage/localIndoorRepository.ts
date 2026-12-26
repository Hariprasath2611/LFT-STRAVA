import type { IndoorManualActivity, MassUnit, SwimPoolUnit } from '@lft-strava/shared';
import type { ExerciseCategory } from '../../features/indoor/exerciseCatalog';
import type {
  GymExerciseEntry,
  GymSetEntry,
  RestTimerState,
} from '../../features/indoor/gymDomain';
import type { SwimLapEntry } from '../../features/indoor/swimmingDomain';
import { validatePoolLength } from '../../features/indoor/swimmingDomain';
import type { SqliteExecutor } from './sqlite';

interface GymExerciseRow {
  id: string;
  session_uuid: string;
  activity_id: string | null;
  exercise_catalog_id: string;
  exercise_name: string;
  category: ExerciseCategory;
  exercise_order: number;
  rest_seconds: number | null;
  notes: string | null;
  created_at_utc: string;
}

interface GymSetRow {
  id: string;
  exercise_row_id: string;
  session_uuid: string;
  activity_id: string | null;
  set_order: number;
  reps: number;
  weight_kg: number;
  weight_unit: MassUnit;
  is_bodyweight: number;
  completed: number;
  notes: string | null;
  recorded_at_utc: string;
}

interface SwimSessionRow {
  session_uuid: string;
  activity_id: string | null;
  pool_length_value: number;
  pool_length_unit: SwimPoolUnit;
  pool_length_meters: number;
  entry_mode: 'live_timer' | 'manual';
  updated_at_utc: string;
}

interface SwimLapRow {
  id: string;
  session_uuid: string;
  activity_id: string | null;
  lap_number: number;
  lap_duration_seconds: number;
  recorded_at_utc: string;
}

export interface StoredSwimSession {
  sessionUuid: string;
  activityId: string | null;
  poolLengthValue: number;
  poolLengthUnit: SwimPoolUnit;
  poolLengthMeters: number;
  entryMode: 'live_timer' | 'manual';
  laps: SwimLapEntry[];
}

function mapSetsToExercises(
  exerciseRows: readonly GymExerciseRow[],
  setRows: readonly GymSetRow[],
): GymExerciseEntry[] {
  const byExercise = new Map<string, GymSetEntry[]>();
  for (const row of setRows) {
    const entry: GymSetEntry = {
      id: row.id,
      setOrder: row.set_order,
      reps: row.reps,
      weightKg: row.weight_kg,
      weightUnit: row.weight_unit,
      isBodyweight: row.is_bodyweight === 1,
      completed: row.completed === 1,
      notes: row.notes,
      recordedAtUtc: row.recorded_at_utc,
    };
    const list = byExercise.get(row.exercise_row_id) ?? [];
    list.push(entry);
    byExercise.set(row.exercise_row_id, list);
  }

  return exerciseRows.map((row) => ({
    id: row.id,
    exerciseCatalogId: row.exercise_catalog_id,
    exerciseName: row.exercise_name,
    category: row.category,
    exerciseOrder: row.exercise_order,
    restSeconds: row.rest_seconds,
    notes: row.notes,
    sets: byExercise.get(row.id) ?? [],
  }));
}

/**
 * Transactional SQLite repository for Gym exercises/sets, Swimming pool/laps,
 * and indoor draft metadata (including timestamp-based rest timer state).
 * Reuses the single `lft_strava_local.db` database via SqliteExecutor.
 */
export class LocalIndoorRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async replaceGymWorkout(
    sessionUuid: string,
    activityId: string | null,
    exercises: readonly GymExerciseEntry[],
    restTimer?: RestTimerState,
  ): Promise<void> {
    const nowUtc = new Date().toISOString();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(`DELETE FROM local_gym_sets WHERE session_uuid = ?`, [sessionUuid]);
      await this.db.runAsync(`DELETE FROM local_gym_exercises WHERE session_uuid = ?`, [sessionUuid]);

      for (const ex of exercises) {
        await this.db.runAsync(
          `INSERT INTO local_gym_exercises (
             id, session_uuid, activity_id, exercise_catalog_id, exercise_name,
             category, exercise_order, rest_seconds, notes, created_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ex.id,
            sessionUuid,
            activityId,
            ex.exerciseCatalogId,
            ex.exerciseName,
            ex.category,
            ex.exerciseOrder,
            ex.restSeconds,
            ex.notes,
            nowUtc,
          ],
        );

        for (const set of ex.sets) {
          await this.db.runAsync(
            `INSERT INTO local_gym_sets (
               id, exercise_row_id, session_uuid, activity_id, set_order,
               reps, weight_kg, weight_unit, is_bodyweight, completed, notes, recorded_at_utc
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              set.id,
              ex.id,
              sessionUuid,
              activityId,
              set.setOrder,
              set.reps,
              set.weightKg,
              set.weightUnit,
              set.isBodyweight ? 1 : 0,
              set.completed ? 1 : 0,
              set.notes,
              set.recordedAtUtc,
            ],
          );
        }
      }

      if (restTimer) {
        await this.saveDraftPayload(sessionUuid, 'gym', { restTimer }, nowUtc);
      }
    });
  }

  async loadGymWorkout(sessionUuid: string): Promise<{
    exercises: GymExerciseEntry[];
    restTimer: RestTimerState | null;
  }> {
    const [exRows, setRows, draft] = await Promise.all([
      this.db.getAllAsync<GymExerciseRow>(
        `SELECT * FROM local_gym_exercises WHERE session_uuid = ? ORDER BY exercise_order ASC`,
        [sessionUuid],
      ),
      this.db.getAllAsync<GymSetRow>(
        `SELECT * FROM local_gym_sets WHERE session_uuid = ? ORDER BY set_order ASC`,
        [sessionUuid],
      ),
      this.loadDraftPayload<{ restTimer?: RestTimerState }>(sessionUuid),
    ]);
    return {
      exercises: mapSetsToExercises(exRows, setRows),
      restTimer: draft?.restTimer ?? null,
    };
  }

  async loadGymWorkoutByActivity(activityId: string): Promise<GymExerciseEntry[]> {
    const [exRows, setRows] = await Promise.all([
      this.db.getAllAsync<GymExerciseRow>(
        `SELECT * FROM local_gym_exercises WHERE activity_id = ? ORDER BY exercise_order ASC`,
        [activityId],
      ),
      this.db.getAllAsync<GymSetRow>(
        `SELECT * FROM local_gym_sets WHERE activity_id = ? ORDER BY set_order ASC`,
        [activityId],
      ),
    ]);
    return mapSetsToExercises(exRows, setRows);
  }

  async upsertSwimSession(
    sessionUuid: string,
    activityId: string | null,
    poolLengthValue: number,
    poolLengthUnit: SwimPoolUnit,
    entryMode: 'live_timer' | 'manual' = 'live_timer',
  ): Promise<void> {
    const poolLengthMeters = validatePoolLength(poolLengthValue, poolLengthUnit);
    const nowUtc = new Date().toISOString();
    await this.db.runAsync(
      `INSERT INTO local_swim_sessions (
         session_uuid, activity_id, pool_length_value, pool_length_unit,
         pool_length_meters, entry_mode, updated_at_utc
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_uuid) DO UPDATE SET
         activity_id = COALESCE(excluded.activity_id, local_swim_sessions.activity_id),
         pool_length_value = excluded.pool_length_value,
         pool_length_unit = excluded.pool_length_unit,
         pool_length_meters = excluded.pool_length_meters,
         entry_mode = excluded.entry_mode,
         updated_at_utc = excluded.updated_at_utc`,
      [
        sessionUuid,
        activityId,
        poolLengthValue,
        poolLengthUnit,
        poolLengthMeters,
        entryMode,
        nowUtc,
      ],
    );
  }

  async appendSwimLap(
    sessionUuid: string,
    activityId: string | null,
    lap: SwimLapEntry,
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT OR IGNORE INTO local_swim_laps (
         id, session_uuid, activity_id, lap_number, lap_duration_seconds, recorded_at_utc
       ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        lap.id,
        sessionUuid,
        activityId,
        lap.lapNumber,
        Math.max(0, Math.round(lap.lapDurationSeconds)),
        lap.recordedAtUtc,
      ],
    );
  }

  async deleteLastSwimLap(sessionUuid: string): Promise<SwimLapEntry | null> {
    const last = await this.db.getFirstAsync<SwimLapRow>(
      `SELECT * FROM local_swim_laps WHERE session_uuid = ? ORDER BY lap_number DESC LIMIT 1`,
      [sessionUuid],
    );
    if (!last) {
      return null;
    }
    await this.db.runAsync(`DELETE FROM local_swim_laps WHERE id = ?`, [last.id]);
    return {
      id: last.id,
      lapNumber: last.lap_number,
      lapDurationSeconds: last.lap_duration_seconds,
      recordedAtUtc: last.recorded_at_utc,
    };
  }

  async loadSwimSession(sessionUuid: string): Promise<StoredSwimSession | null> {
    const session = await this.db.getFirstAsync<SwimSessionRow>(
      `SELECT * FROM local_swim_sessions WHERE session_uuid = ?`,
      [sessionUuid],
    );
    if (!session) return null;
    const laps = await this.db.getAllAsync<SwimLapRow>(
      `SELECT * FROM local_swim_laps WHERE session_uuid = ? ORDER BY lap_number ASC`,
      [sessionUuid],
    );
    return {
      sessionUuid: session.session_uuid,
      activityId: session.activity_id,
      poolLengthValue: session.pool_length_value,
      poolLengthUnit: session.pool_length_unit,
      poolLengthMeters: session.pool_length_meters,
      entryMode: session.entry_mode,
      laps: laps.map((l) => ({
        id: l.id,
        lapNumber: l.lap_number,
        lapDurationSeconds: l.lap_duration_seconds,
        recordedAtUtc: l.recorded_at_utc,
      })),
    };
  }

  async loadSwimSessionByActivity(activityId: string): Promise<StoredSwimSession | null> {
    const session = await this.db.getFirstAsync<SwimSessionRow>(
      `SELECT * FROM local_swim_sessions WHERE activity_id = ?`,
      [activityId],
    );
    if (!session) return null;
    return this.loadSwimSession(session.session_uuid);
  }

  async associateSessionWithActivity(
    sportType: IndoorManualActivity,
    sessionUuid: string,
    activityId: string,
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      if (sportType === 'gym') {
        await this.db.runAsync(
          `UPDATE local_gym_exercises SET activity_id = ? WHERE session_uuid = ?`,
          [activityId, sessionUuid],
        );
        await this.db.runAsync(
          `UPDATE local_gym_sets SET activity_id = ? WHERE session_uuid = ?`,
          [activityId, sessionUuid],
        );
      } else {
        await this.db.runAsync(
          `UPDATE local_swim_sessions SET activity_id = ? WHERE session_uuid = ?`,
          [activityId, sessionUuid],
        );
        await this.db.runAsync(
          `UPDATE local_swim_laps SET activity_id = ? WHERE session_uuid = ?`,
          [activityId, sessionUuid],
        );
      }
    });
  }

  async deleteIndoorSessionData(
    sportType: IndoorManualActivity,
    sessionUuid: string,
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      if (sportType === 'gym') {
        await this.db.runAsync(`DELETE FROM local_gym_sets WHERE session_uuid = ?`, [sessionUuid]);
        await this.db.runAsync(`DELETE FROM local_gym_exercises WHERE session_uuid = ?`, [sessionUuid]);
      } else {
        await this.db.runAsync(`DELETE FROM local_swim_laps WHERE session_uuid = ?`, [sessionUuid]);
        await this.db.runAsync(`DELETE FROM local_swim_sessions WHERE session_uuid = ?`, [sessionUuid]);
      }
      await this.db.runAsync(`DELETE FROM local_indoor_drafts WHERE session_uuid = ?`, [sessionUuid]);
    });
  }

  async saveDraftPayload(
    sessionUuid: string,
    sportType: IndoorManualActivity,
    payload: Record<string, unknown>,
    nowUtc = new Date().toISOString(),
  ): Promise<void> {
    // Only write to local_indoor_drafts when the parent active session still exists (FK enforced).
    const exists = await this.db.getFirstAsync<{ ok: number }>(
      `SELECT 1 AS ok FROM local_active_session WHERE session_uuid = ?`,
      [sessionUuid],
    );
    if (!exists) return;

    await this.db.runAsync(
      `INSERT INTO local_indoor_drafts (session_uuid, sport_type, payload_json, updated_at_utc)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(session_uuid) DO UPDATE SET
         payload_json = excluded.payload_json,
         updated_at_utc = excluded.updated_at_utc`,
      [sessionUuid, sportType, JSON.stringify(payload), nowUtc],
    );
  }

  async loadDraftPayload<T extends object>(sessionUuid: string): Promise<T | null> {
    const row = await this.db.getFirstAsync<{ payload_json: string }>(
      `SELECT payload_json FROM local_indoor_drafts WHERE session_uuid = ?`,
      [sessionUuid],
    );
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as T;
    } catch {
      return null;
    }
  }
}
