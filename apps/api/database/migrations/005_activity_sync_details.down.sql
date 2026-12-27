-- Rollback Migration 005: End-to-End Activity Sync Details

DROP TABLE IF EXISTS swim_laps;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'swim_sessions'::regclass
      AND conname = 'swim_sessions_lap_count_check'
  ) THEN
    ALTER TABLE swim_sessions DROP CONSTRAINT swim_sessions_lap_count_check;
  END IF;
END $$;

DELETE FROM swim_sessions WHERE lap_count < 1;

ALTER TABLE swim_sessions
  ADD CONSTRAINT swim_sessions_lap_count_check CHECK (lap_count >= 1);

ALTER TABLE gym_sets
  DROP COLUMN IF EXISTS recorded_at_utc,
  DROP COLUMN IF EXISTS notes;

ALTER TABLE gym_session_exercises
  DROP COLUMN IF EXISTS muscle_group,
  DROP COLUMN IF EXISTS exercise_name,
  DROP COLUMN IF EXISTS catalog_slug;

DROP INDEX IF EXISTS ix_activity_gps_points_geom_gist;
DROP TABLE IF EXISTS activity_gps_points;

ALTER TABLE activities
  DROP COLUMN IF EXISTS gps_synced_point_count,
  DROP COLUMN IF EXISTS payload_hash;
