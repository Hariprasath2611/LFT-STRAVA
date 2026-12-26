-- Migration 002: Unified Activities, Outdoor GPS (PostGIS), Indoor Gym/Swimming & Curated Routes

CREATE TABLE activities (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_activity_id      UUID NOT NULL,
  sport_type              TEXT NOT NULL
                          CHECK (sport_type IN ('running', 'walking', 'cycling', 'hiking', 'gym', 'swimming')),
  engine_type             TEXT NOT NULL
                          CHECK (engine_type IN ('outdoor_gps', 'indoor_manual')),
  title                   TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  notes                   TEXT CHECK (notes IS NULL OR char_length(notes) <= 2000),
  started_at_utc          TIMESTAMPTZ NOT NULL,
  ended_at_utc            TIMESTAMPTZ NOT NULL,
  local_timezone          TEXT NOT NULL DEFAULT 'UTC',
  elapsed_seconds         INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  moving_seconds          INTEGER NOT NULL DEFAULT 0 CHECK (moving_seconds >= 0),
  distance_meters         DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (distance_meters >= 0),
  elevation_gain_meters   DOUBLE PRECISION CHECK (elevation_gain_meters IS NULL OR elevation_gain_meters >= 0),
  avg_speed_mps           DOUBLE PRECISION CHECK (avg_speed_mps IS NULL OR avg_speed_mps >= 0),
  estimated_calories_kcal INTEGER CHECK (estimated_calories_kcal IS NULL OR estimated_calories_kcal >= 0),
  visibility              TEXT NOT NULL DEFAULT 'followers_only'
                          CHECK (visibility IN ('only_me', 'followers_only', 'everyone')),
  processing_status       TEXT NOT NULL DEFAULT 'processing'
                          CHECK (processing_status IN ('uploading', 'processing', 'ready', 'soft_flagged')),
  source_type             TEXT NOT NULL DEFAULT 'native'
                          CHECK (source_type IN ('native', 'apple_health', 'health_connect')),
  external_source_id      TEXT,
  version                 INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  deleted_at_utc          TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_activities_user_client_id UNIQUE (user_id, client_activity_id),
  CONSTRAINT chk_activities_time_order CHECK (ended_at_utc >= started_at_utc),
  CONSTRAINT chk_activities_sport_engine CHECK (
    (sport_type IN ('running', 'walking', 'cycling', 'hiking') AND engine_type = 'outdoor_gps')
    OR
    (sport_type IN ('gym', 'swimming') AND engine_type = 'indoor_manual')
  )
);

CREATE INDEX ix_activities_user_started
  ON activities (user_id, started_at_utc DESC)
  WHERE deleted_at_utc IS NULL;

CREATE INDEX ix_activities_user_sport_started
  ON activities (user_id, sport_type, started_at_utc DESC)
  WHERE deleted_at_utc IS NULL;

CREATE INDEX ix_activities_external_source
  ON activities (user_id, source_type, external_source_id)
  WHERE external_source_id IS NOT NULL;

CREATE TRIGGER trg_activities_updated_at
  BEFORE UPDATE ON activities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE activity_routes (
  activity_id             UUID PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  raw_geom                geometry(LineStringZ, 4326),
  raw_encoded_polyline    TEXT,
  masked_geom             geometry(LineStringZ, 4326),
  masked_encoded_polyline TEXT,
  mask_radius_applied_m   INTEGER CHECK (mask_radius_applied_m IS NULL OR mask_radius_applied_m IN (200, 500, 1000)),
  bounding_box            geometry(Polygon, 4326),
  avg_horizontal_accuracy_m DOUBLE PRECISION CHECK (avg_horizontal_accuracy_m IS NULL OR avg_horizontal_accuracy_m >= 0),
  gps_gap_count           INTEGER NOT NULL DEFAULT 0 CHECK (gps_gap_count >= 0),
  anomaly_flags           JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_activity_routes_bbox_gist ON activity_routes USING GIST (bounding_box);
CREATE INDEX ix_activity_routes_masked_geom_gist ON activity_routes USING GIST (masked_geom);

CREATE TRIGGER trg_activity_routes_updated_at
  BEFORE UPDATE ON activity_routes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE gps_track_chunks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id       UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  chunk_index       INTEGER NOT NULL CHECK (chunk_index >= 0),
  point_count       INTEGER NOT NULL CHECK (point_count >= 0),
  points_compressed BYTEA NOT NULL,
  started_at_utc    TIMESTAMPTZ NOT NULL,
  ended_at_utc      TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_gps_track_chunks_activity_idx UNIQUE (activity_id, chunk_index),
  CONSTRAINT chk_gps_track_chunks_time_order CHECK (ended_at_utc >= started_at_utc)
);

CREATE TABLE activity_splits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id         UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  split_index         INTEGER NOT NULL CHECK (split_index >= 1),
  split_distance_m    DOUBLE PRECISION NOT NULL CHECK (split_distance_m > 0),
  duration_seconds    DOUBLE PRECISION NOT NULL CHECK (duration_seconds > 0),
  avg_pace_sec_per_km DOUBLE PRECISION CHECK (avg_pace_sec_per_km IS NULL OR avg_pace_sec_per_km > 0),
  elevation_delta_m   DOUBLE PRECISION,
  CONSTRAINT ux_activity_splits_activity_idx UNIQUE (activity_id, split_index)
);

CREATE TABLE exercises_catalog (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  muscle_group   TEXT NOT NULL,
  equipment_type TEXT NOT NULL
                 CHECK (equipment_type IN ('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX ux_exercises_catalog_owner_name
  ON exercises_catalog (COALESCE(owner_user_id, '00000000-0000-0000-0000-000000000000'::UUID), lower(name));

CREATE TABLE gym_session_exercises (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id    UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  exercise_id    UUID NOT NULL REFERENCES exercises_catalog(id) ON DELETE RESTRICT,
  exercise_order INTEGER NOT NULL CHECK (exercise_order >= 1),
  rest_seconds   INTEGER CHECK (rest_seconds IS NULL OR rest_seconds >= 0),
  notes          TEXT,
  CONSTRAINT ux_gym_session_exercises_order UNIQUE (activity_id, exercise_order)
);

CREATE INDEX ix_gym_session_exercises_activity ON gym_session_exercises (activity_id);

CREATE TABLE gym_sets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_exercise_id UUID NOT NULL REFERENCES gym_session_exercises(id) ON DELETE CASCADE,
  set_order           INTEGER NOT NULL CHECK (set_order >= 1),
  reps                INTEGER NOT NULL CHECK (reps >= 0),
  weight_kg           DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (weight_kg >= 0),
  is_bodyweight       BOOLEAN NOT NULL DEFAULT FALSE,
  completed           BOOLEAN NOT NULL DEFAULT TRUE,
  display_unit_hint   TEXT NOT NULL DEFAULT 'kg' CHECK (display_unit_hint IN ('kg', 'lb')),
  CONSTRAINT ux_gym_sets_order UNIQUE (session_exercise_id, set_order)
);

CREATE TABLE swim_sessions (
  activity_id           UUID PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  pool_length_value     DOUBLE PRECISION NOT NULL CHECK (pool_length_value > 0),
  pool_length_unit      TEXT NOT NULL CHECK (pool_length_unit IN ('m', 'yd')),
  pool_length_meters    DOUBLE PRECISION NOT NULL CHECK (pool_length_meters > 0),
  lap_count             INTEGER NOT NULL CHECK (lap_count >= 1),
  entry_mode            TEXT NOT NULL CHECK (entry_mode IN ('live_timer', 'manual')),
  avg_pace_sec_per_100m DOUBLE PRECISION CHECK (avg_pace_sec_per_100m IS NULL OR avg_pace_sec_per_100m > 0)
);

CREATE TABLE curated_routes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title            TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  description      TEXT,
  sport_suitability TEXT[] NOT NULL DEFAULT ARRAY['running']::TEXT[],
  distance_m       DOUBLE PRECISION NOT NULL CHECK (distance_m > 0),
  elevation_gain_m DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (elevation_gain_m >= 0),
  difficulty       TEXT NOT NULL DEFAULT 'moderate'
                   CHECK (difficulty IN ('easy', 'moderate', 'hard')),
  geom             geometry(LineString, 4326) NOT NULL,
  encoded_polyline TEXT,
  region_label     TEXT,
  is_published     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_curated_routes_sports
    CHECK (sport_suitability <@ ARRAY['running', 'walking', 'cycling', 'hiking']::TEXT[])
);

CREATE INDEX ix_curated_routes_geom_gist ON curated_routes USING GIST (geom);
CREATE INDEX ix_curated_routes_published ON curated_routes (is_published) WHERE is_published = TRUE;

CREATE TRIGGER trg_curated_routes_updated_at
  BEFORE UPDATE ON curated_routes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
