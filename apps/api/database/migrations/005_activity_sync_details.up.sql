-- Migration 005: End-to-End Activity Sync Details (Milestone 09)
-- Additive migration only. Existing migrations 001-004 remain untouched.

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS payload_hash TEXT,
  ADD COLUMN IF NOT EXISTS gps_synced_point_count INTEGER NOT NULL DEFAULT 0
    CHECK (gps_synced_point_count >= 0);

-- Normalized accepted GPS observations with PostGIS PointZ geometry.
-- Guarantees idempotent resumable batch uploads via (activity_id, segment_index, seq_no).
CREATE TABLE IF NOT EXISTS activity_gps_points (
  id              BIGSERIAL PRIMARY KEY,
  activity_id     UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  point_id        TEXT NOT NULL,
  segment_index   INTEGER NOT NULL CHECK (segment_index >= 0),
  seq_no          INTEGER NOT NULL CHECK (seq_no >= 0),
  geom            geometry(PointZ, 4326) NOT NULL,
  altitude_m      DOUBLE PRECISION,
  h_acc_m         DOUBLE PRECISION CHECK (h_acc_m IS NULL OR h_acc_m >= 0),
  v_acc_m         DOUBLE PRECISION CHECK (v_acc_m IS NULL OR v_acc_m >= 0),
  speed_ms        DOUBLE PRECISION CHECK (speed_ms IS NULL OR speed_ms >= 0),
  heading_deg     DOUBLE PRECISION CHECK (heading_deg IS NULL OR (heading_deg >= 0 AND heading_deg <= 360)),
  recorded_at_utc TIMESTAMPTZ NOT NULL,
  is_mocked       BOOLEAN NOT NULL DEFAULT FALSE,
  gap_after       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_activity_gps_points_seq UNIQUE (activity_id, segment_index, seq_no),
  CONSTRAINT ux_activity_gps_points_point_id UNIQUE (activity_id, point_id)
);

CREATE INDEX IF NOT EXISTS ix_activity_gps_points_activity_order
  ON activity_gps_points (activity_id, segment_index, seq_no);

CREATE INDEX IF NOT EXISTS ix_activity_gps_points_geom_gist
  ON activity_routes USING GIST (raw_geom);

-- Preserve mobile catalog slug, display name, and category on synced gym exercises.
ALTER TABLE gym_session_exercises
  ADD COLUMN IF NOT EXISTS catalog_slug TEXT,
  ADD COLUMN IF NOT EXISTS exercise_name TEXT,
  ADD COLUMN IF NOT EXISTS muscle_group TEXT;

-- Preserve optional set notes and original recorded timestamp on synced gym sets.
ALTER TABLE gym_sets
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS recorded_at_utc TIMESTAMPTZ;

-- Allow completed swim sessions with 0 recorded laps to sync cleanly without rejecting.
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

ALTER TABLE swim_sessions
  ADD CONSTRAINT swim_sessions_lap_count_check CHECK (lap_count >= 0);

-- Individual ordered swimming laps linked permanently to the parent activity.
CREATE TABLE IF NOT EXISTS swim_laps (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id          UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  lap_number           INTEGER NOT NULL CHECK (lap_number >= 1),
  lap_duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (lap_duration_seconds >= 0),
  recorded_at_utc      TIMESTAMPTZ NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_swim_laps_activity_number UNIQUE (activity_id, lap_number)
);

CREATE INDEX IF NOT EXISTS ix_swim_laps_activity_order
  ON swim_laps (activity_id, lap_number);
