import type { SqliteMigration } from '../sqlite';

/**
 * Versioned local SQLite migrations implementing planning/architecture/OFFLINE_SYNC_ARCHITECTURE.md.
 * Never edit an already-shipped migration; append a new version instead.
 */
export const ACTIVITY_SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: '001_activity_offline_foundation',
    upSql: `
      CREATE TABLE IF NOT EXISTS local_activities (
        id                 TEXT PRIMARY KEY NOT NULL,
        user_id            TEXT NOT NULL,
        client_activity_id TEXT NOT NULL,
        sport_type         TEXT NOT NULL
                           CHECK (sport_type IN ('running', 'walking', 'cycling', 'hiking', 'gym', 'swimming')),
        engine_type        TEXT NOT NULL
                           CHECK (engine_type IN ('outdoor_gps', 'indoor_manual')),
        status             TEXT NOT NULL
                           CHECK (status IN ('created', 'in_progress', 'paused', 'completed', 'discarded')),
        title              TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
        notes              TEXT,
        started_at_utc     TEXT NOT NULL,
        ended_at_utc       TEXT,
        local_date         TEXT NOT NULL,
        local_timezone     TEXT NOT NULL DEFAULT 'UTC',
        duration_seconds   INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
        distance_meters    REAL NOT NULL DEFAULT 0 CHECK (distance_meters >= 0),
        distance_unit      TEXT NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km', 'mi')),
        metadata_json      TEXT NOT NULL DEFAULT '{}',
        visibility         TEXT NOT NULL DEFAULT 'followers_only'
                           CHECK (visibility IN ('only_me', 'followers_only', 'everyone')),
        sync_status        TEXT NOT NULL DEFAULT 'local_only'
                           CHECK (sync_status IN ('local_only', 'pending', 'uploading', 'synced', 'failed', 'conflict')),
        version            INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        server_id          TEXT,
        server_version     INTEGER,
        deleted_at_utc     TEXT,
        created_at_utc     TEXT NOT NULL,
        updated_at_utc     TEXT NOT NULL,
        CONSTRAINT ux_local_activities_user_client_id UNIQUE (user_id, client_activity_id),
        CONSTRAINT chk_local_activities_sport_engine CHECK (
          (sport_type IN ('running', 'walking', 'cycling', 'hiking') AND engine_type = 'outdoor_gps')
          OR
          (sport_type IN ('gym', 'swimming') AND engine_type = 'indoor_manual')
        )
      );

      CREATE INDEX IF NOT EXISTS ix_local_activities_user_started
        ON local_activities (user_id, started_at_utc DESC)
        WHERE deleted_at_utc IS NULL;

      CREATE INDEX IF NOT EXISTS ix_local_activities_user_sport_started
        ON local_activities (user_id, sport_type, started_at_utc DESC)
        WHERE deleted_at_utc IS NULL;

      CREATE INDEX IF NOT EXISTS ix_local_activities_user_local_date
        ON local_activities (user_id, local_date DESC)
        WHERE deleted_at_utc IS NULL;

      CREATE INDEX IF NOT EXISTS ix_local_activities_user_sync
        ON local_activities (user_id, sync_status);

      CREATE TABLE IF NOT EXISTS local_active_session (
        session_uuid       TEXT PRIMARY KEY NOT NULL,
        user_id            TEXT NOT NULL,
        client_activity_id TEXT NOT NULL UNIQUE,
        activity_id        TEXT REFERENCES local_activities(id) ON DELETE SET NULL,
        sport_type         TEXT NOT NULL
                           CHECK (sport_type IN ('running', 'walking', 'cycling', 'hiking', 'gym', 'swimming')),
        engine_type        TEXT NOT NULL
                           CHECK (engine_type IN ('outdoor_gps', 'indoor_manual')),
        status             TEXT NOT NULL
                           CHECK (status IN ('created', 'in_progress', 'paused')),
        started_at_utc     TEXT NOT NULL,
        local_timezone     TEXT NOT NULL DEFAULT 'UTC',
        elapsed_seconds    INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
        paused_seconds     INTEGER NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0),
        last_heartbeat_utc TEXT NOT NULL,
        draft_json         TEXT NOT NULL DEFAULT '{}',
        CONSTRAINT chk_local_active_session_sport_engine CHECK (
          (sport_type IN ('running', 'walking', 'cycling', 'hiking') AND engine_type = 'outdoor_gps')
          OR
          (sport_type IN ('gym', 'swimming') AND engine_type = 'indoor_manual')
        )
      );

      CREATE UNIQUE INDEX IF NOT EXISTS ux_local_active_session_user
        ON local_active_session (user_id);

      CREATE TABLE IF NOT EXISTS sync_queue (
        op_uuid            TEXT PRIMARY KEY NOT NULL,
        user_id            TEXT NOT NULL,
        entity_type        TEXT NOT NULL CHECK (entity_type IN ('activity')),
        entity_id          TEXT NOT NULL,
        client_activity_id TEXT NOT NULL,
        op_type            TEXT NOT NULL CHECK (op_type IN ('create', 'update', 'delete')),
        payload_json       TEXT NOT NULL DEFAULT '{}',
        state              TEXT NOT NULL DEFAULT 'pending'
                           CHECK (state IN ('pending', 'uploading', 'synced', 'failed', 'conflict')),
        attempt_count      INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
        next_retry_at_utc  TEXT,
        last_error_code    TEXT,
        last_error_message TEXT,
        created_at_utc     TEXT NOT NULL,
        updated_at_utc     TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS ix_sync_queue_user_state_retry
        ON sync_queue (user_id, state, next_retry_at_utc);

      CREATE INDEX IF NOT EXISTS ix_sync_queue_entity
        ON sync_queue (entity_type, entity_id);
    `,
  },
  {
    version: 2,
    name: '002_activity_gps_indoor_staging',
    upSql: `
      CREATE TABLE IF NOT EXISTS local_gps_points (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        session_uuid     TEXT NOT NULL REFERENCES local_active_session(session_uuid) ON DELETE CASCADE,
        segment_index    INTEGER NOT NULL DEFAULT 0 CHECK (segment_index >= 0),
        seq_no           INTEGER NOT NULL CHECK (seq_no >= 0),
        lat              REAL NOT NULL,
        lng              REAL NOT NULL,
        alt_m            REAL,
        h_acc_m          REAL,
        v_acc_m          REAL,
        speed_ms         REAL,
        recorded_at_utc  TEXT NOT NULL,
        is_mocked        INTEGER NOT NULL DEFAULT 0 CHECK (is_mocked IN (0, 1)),
        gap_after        INTEGER NOT NULL DEFAULT 0 CHECK (gap_after IN (0, 1)),
        CONSTRAINT ux_local_gps_points_session_seq UNIQUE (session_uuid, segment_index, seq_no)
      );

      CREATE TABLE IF NOT EXISTS local_indoor_drafts (
        session_uuid   TEXT PRIMARY KEY NOT NULL REFERENCES local_active_session(session_uuid) ON DELETE CASCADE,
        sport_type     TEXT NOT NULL CHECK (sport_type IN ('gym', 'swimming')),
        payload_json   TEXT NOT NULL DEFAULT '{}',
        updated_at_utc TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    name: '003_gps_point_diagnostics',
    // Rebuild local_gps_points without ON DELETE CASCADE from local_active_session so
    // GPS points survive completeActivity() deleting the transient active-session row.
    upSql: `
      CREATE TABLE local_gps_points_v3 (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        point_id         TEXT UNIQUE,
        session_uuid     TEXT NOT NULL,
        activity_id      TEXT REFERENCES local_activities(id) ON DELETE CASCADE,
        segment_index    INTEGER NOT NULL DEFAULT 0 CHECK (segment_index >= 0),
        seq_no           INTEGER NOT NULL CHECK (seq_no >= 0),
        lat              REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
        lng              REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
        alt_m            REAL,
        h_acc_m          REAL CHECK (h_acc_m IS NULL OR h_acc_m >= 0),
        v_acc_m          REAL CHECK (v_acc_m IS NULL OR v_acc_m >= 0),
        speed_ms         REAL CHECK (speed_ms IS NULL OR speed_ms >= 0),
        heading_deg      REAL CHECK (heading_deg IS NULL OR (heading_deg >= 0 AND heading_deg <= 360)),
        recorded_at_utc  TEXT NOT NULL,
        is_mocked        INTEGER NOT NULL DEFAULT 0 CHECK (is_mocked IN (0, 1)),
        gap_after        INTEGER NOT NULL DEFAULT 0 CHECK (gap_after IN (0, 1)),
        accepted         INTEGER NOT NULL DEFAULT 1 CHECK (accepted IN (0, 1)),
        rejection_reason TEXT,
        CONSTRAINT ux_local_gps_points_v3_session_seq UNIQUE (session_uuid, segment_index, seq_no)
      );

      INSERT INTO local_gps_points_v3 (
        id, session_uuid, segment_index, seq_no, lat, lng, alt_m,
        h_acc_m, v_acc_m, speed_ms, recorded_at_utc, is_mocked, gap_after, accepted
      )
      SELECT
        id, session_uuid, segment_index, seq_no, lat, lng, alt_m,
        h_acc_m, v_acc_m, speed_ms, recorded_at_utc, is_mocked, gap_after, 1
      FROM local_gps_points;

      DROP TABLE local_gps_points;
      ALTER TABLE local_gps_points_v3 RENAME TO local_gps_points;

      CREATE INDEX IF NOT EXISTS ix_local_gps_points_session_order
        ON local_gps_points (session_uuid, accepted, segment_index, seq_no);

      CREATE INDEX IF NOT EXISTS ix_local_gps_points_activity_order
        ON local_gps_points (activity_id, accepted, segment_index, seq_no)
        WHERE activity_id IS NOT NULL;
    `,
  },
  {
    version: 4,
    name: '004_indoor_workout_tables',
    // No ON DELETE CASCADE from local_active_session so completed gym exercises/sets
    // and swimming pool/laps persist permanently after completeActivity() clears active session.
    upSql: `
      CREATE TABLE IF NOT EXISTS local_gym_exercises (
        id                  TEXT PRIMARY KEY NOT NULL,
        session_uuid        TEXT NOT NULL,
        activity_id         TEXT REFERENCES local_activities(id) ON DELETE CASCADE,
        exercise_catalog_id TEXT NOT NULL,
        exercise_name       TEXT NOT NULL CHECK (length(trim(exercise_name)) BETWEEN 1 AND 120),
        category            TEXT NOT NULL,
        exercise_order      INTEGER NOT NULL CHECK (exercise_order >= 1),
        rest_seconds        INTEGER CHECK (rest_seconds IS NULL OR rest_seconds >= 0),
        notes               TEXT,
        created_at_utc      TEXT NOT NULL,
        CONSTRAINT ux_local_gym_exercises_order UNIQUE (session_uuid, exercise_order)
      );

      CREATE INDEX IF NOT EXISTS ix_local_gym_exercises_session
        ON local_gym_exercises (session_uuid, exercise_order);

      CREATE INDEX IF NOT EXISTS ix_local_gym_exercises_activity
        ON local_gym_exercises (activity_id, exercise_order)
        WHERE activity_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS local_gym_sets (
        id              TEXT PRIMARY KEY NOT NULL,
        exercise_row_id TEXT NOT NULL REFERENCES local_gym_exercises(id) ON DELETE CASCADE,
        session_uuid    TEXT NOT NULL,
        activity_id     TEXT REFERENCES local_activities(id) ON DELETE CASCADE,
        set_order       INTEGER NOT NULL CHECK (set_order >= 1),
        reps            INTEGER NOT NULL CHECK (reps >= 0),
        weight_kg       REAL NOT NULL DEFAULT 0 CHECK (weight_kg >= 0),
        weight_unit     TEXT NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
        is_bodyweight   INTEGER NOT NULL DEFAULT 0 CHECK (is_bodyweight IN (0, 1)),
        completed       INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
        notes           TEXT,
        recorded_at_utc TEXT NOT NULL,
        CONSTRAINT ux_local_gym_sets_order UNIQUE (exercise_row_id, set_order)
      );

      CREATE INDEX IF NOT EXISTS ix_local_gym_sets_session
        ON local_gym_sets (session_uuid, exercise_row_id, set_order);

      CREATE INDEX IF NOT EXISTS ix_local_gym_sets_activity
        ON local_gym_sets (activity_id, exercise_row_id, set_order)
        WHERE activity_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS local_swim_sessions (
        session_uuid       TEXT PRIMARY KEY NOT NULL,
        activity_id        TEXT REFERENCES local_activities(id) ON DELETE CASCADE,
        pool_length_value  REAL NOT NULL CHECK (pool_length_value > 0),
        pool_length_unit   TEXT NOT NULL CHECK (pool_length_unit IN ('m', 'yd')),
        pool_length_meters REAL NOT NULL CHECK (pool_length_meters > 0),
        entry_mode         TEXT NOT NULL DEFAULT 'live_timer' CHECK (entry_mode IN ('live_timer', 'manual')),
        updated_at_utc     TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS ix_local_swim_sessions_activity
        ON local_swim_sessions (activity_id)
        WHERE activity_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS local_swim_laps (
        id                   TEXT PRIMARY KEY NOT NULL,
        session_uuid         TEXT NOT NULL,
        activity_id          TEXT REFERENCES local_activities(id) ON DELETE CASCADE,
        lap_number           INTEGER NOT NULL CHECK (lap_number >= 1),
        lap_duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (lap_duration_seconds >= 0),
        recorded_at_utc      TEXT NOT NULL,
        CONSTRAINT ux_local_swim_laps_number UNIQUE (session_uuid, lap_number)
      );

      CREATE INDEX IF NOT EXISTS ix_local_swim_laps_session
        ON local_swim_laps (session_uuid, lap_number);

      CREATE INDEX IF NOT EXISTS ix_local_swim_laps_activity
        ON local_swim_laps (activity_id, lap_number)
        WHERE activity_id IS NOT NULL;
    `,
  },
  {
    version: 5,
    name: '005_sync_outbox_extensions',
    // Additive rebuild of sync_queue only (v1-v4 untouched; no second queue table).
    // Adds explicit 'retry_wait' state, multi-phase cursor tracking, and HTTP diagnostics.
    upSql: `
      CREATE TABLE sync_queue_v5 (
        op_uuid            TEXT PRIMARY KEY NOT NULL,
        user_id            TEXT NOT NULL,
        entity_type        TEXT NOT NULL CHECK (entity_type IN ('activity')),
        entity_id          TEXT NOT NULL,
        client_activity_id TEXT NOT NULL,
        op_type            TEXT NOT NULL CHECK (op_type IN ('create', 'update', 'delete')),
        payload_json       TEXT NOT NULL DEFAULT '{}',
        state              TEXT NOT NULL DEFAULT 'pending'
                           CHECK (state IN ('pending', 'uploading', 'retry_wait', 'synced', 'failed', 'conflict')),
        sync_phase         TEXT NOT NULL DEFAULT 'envelope'
                           CHECK (sync_phase IN ('envelope', 'details', 'done')),
        gps_cursor_seq     INTEGER NOT NULL DEFAULT 0 CHECK (gps_cursor_seq >= 0),
        attempt_count      INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
        max_attempts       INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts >= 1),
        next_retry_at_utc  TEXT,
        last_http_status   INTEGER,
        error_category     TEXT,
        last_error_code    TEXT,
        last_error_message TEXT,
        completed_at_utc   TEXT,
        created_at_utc     TEXT NOT NULL,
        updated_at_utc     TEXT NOT NULL
      );

      INSERT INTO sync_queue_v5 (
        op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
        payload_json, state, attempt_count, next_retry_at_utc,
        last_error_code, last_error_message, created_at_utc, updated_at_utc
      )
      SELECT
        op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
        payload_json, state, attempt_count, next_retry_at_utc,
        last_error_code, last_error_message, created_at_utc, updated_at_utc
      FROM sync_queue;

      DROP TABLE sync_queue;
      ALTER TABLE sync_queue_v5 RENAME TO sync_queue;

      CREATE INDEX IF NOT EXISTS ix_sync_queue_user_eligible
        ON sync_queue (user_id, state, next_retry_at_utc, created_at_utc);

      CREATE INDEX IF NOT EXISTS ix_sync_queue_entity
        ON sync_queue (entity_type, entity_id);
    `,
  },
  {
    version: 6,
    name: '006_sync_queue_phase3b',
    // Additive rebuild of sync_queue required because SQLite cannot alter CHECK constraints in place.
    // Preserves all existing v5 rows, op_uuids, payloads, cursors, and activity records.
    upSql: `
      CREATE TABLE sync_queue_v6 (
        op_uuid                 TEXT PRIMARY KEY NOT NULL,
        user_id                 TEXT NOT NULL,
        entity_type             TEXT NOT NULL CHECK (entity_type IN ('activity')),
        entity_id               TEXT NOT NULL,
        client_activity_id      TEXT NOT NULL,
        op_type                 TEXT NOT NULL CHECK (op_type IN ('create', 'update', 'delete')),
        payload_json            TEXT NOT NULL DEFAULT '{}',
        state                   TEXT NOT NULL DEFAULT 'pending'
                                CHECK (state IN ('pending', 'uploading', 'retry_wait', 'synced', 'failed', 'conflict', 'cancelled')),
        sync_phase              TEXT NOT NULL DEFAULT 'envelope'
                                CHECK (sync_phase IN ('envelope', 'details', 'done')),
        gps_cursor_seq          INTEGER NOT NULL DEFAULT 0 CHECK (gps_cursor_seq >= 0),
        expected_server_version INTEGER CHECK (expected_server_version IS NULL OR expected_server_version >= 1),
        server_snapshot_json    TEXT,
        attempt_count           INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
        max_attempts            INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts >= 1),
        next_retry_at_utc       TEXT,
        last_http_status        INTEGER,
        error_category          TEXT,
        last_error_code         TEXT,
        last_error_message      TEXT,
        completed_at_utc        TEXT,
        created_at_utc          TEXT NOT NULL,
        updated_at_utc          TEXT NOT NULL
      );

      INSERT INTO sync_queue_v6 (
        op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
        payload_json, state, sync_phase, gps_cursor_seq, attempt_count, max_attempts,
        next_retry_at_utc, last_http_status, error_category, last_error_code,
        last_error_message, completed_at_utc, created_at_utc, updated_at_utc
      )
      SELECT
        op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
        payload_json, state, sync_phase, gps_cursor_seq, attempt_count, max_attempts,
        next_retry_at_utc, last_http_status, error_category, last_error_code,
        last_error_message, completed_at_utc, created_at_utc, updated_at_utc
      FROM sync_queue;

      DROP TABLE sync_queue;
      ALTER TABLE sync_queue_v6 RENAME TO sync_queue;

      CREATE INDEX IF NOT EXISTS ix_sync_queue_user_eligible
        ON sync_queue (user_id, state, next_retry_at_utc, created_at_utc);

      CREATE INDEX IF NOT EXISTS ix_sync_queue_entity
        ON sync_queue (entity_type, entity_id);

      CREATE INDEX IF NOT EXISTS ix_sync_queue_user_entity_created
        ON sync_queue (user_id, entity_id, created_at_utc);
    `,
  },
  {
    version: 7,
    name: '007_conflict_resolution_storage',
    // Purely additive migration (v1-v6 untouched; zero table rebuilds).
    // Adds base server snapshot/sync timestamp/deletion source on local_activities,
    // per-user sync_metadata for future delta cursors, and durable activity_conflicts.
    upSql: `
      ALTER TABLE local_activities
        ADD COLUMN base_server_snapshot_json TEXT;

      ALTER TABLE local_activities
        ADD COLUMN last_synced_at_utc TEXT;

      ALTER TABLE local_activities
        ADD COLUMN deleted_source TEXT
        CHECK (deleted_source IS NULL OR deleted_source IN ('local', 'remote'));

      CREATE TABLE IF NOT EXISTS sync_metadata (
        user_id        TEXT NOT NULL,
        meta_key       TEXT NOT NULL CHECK (length(trim(meta_key)) BETWEEN 1 AND 120),
        meta_value     TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        PRIMARY KEY (user_id, meta_key)
      );

      CREATE TABLE IF NOT EXISTS activity_conflicts (
        id                      TEXT PRIMARY KEY NOT NULL,
        user_id                 TEXT NOT NULL,
        activity_id             TEXT NOT NULL REFERENCES local_activities(id) ON DELETE RESTRICT,
        op_uuid                 TEXT,
        conflict_type           TEXT NOT NULL CHECK (conflict_type IN (
                                  'version_conflict',
                                  'activity_deleted',
                                  'idempotency_conflict',
                                  'concurrent_update',
                                  'remote_deletion_with_local_changes'
                                )),
        status                  TEXT NOT NULL DEFAULT 'open'
                                CHECK (status IN ('open', 'resolving', 'resolved', 'dismissed')),
        base_snapshot_json      TEXT,
        local_snapshot_json     TEXT NOT NULL,
        server_snapshot_json    TEXT,
        conflicting_fields_json TEXT NOT NULL DEFAULT '[]',
        proposed_merge_json     TEXT,
        resolution_action       TEXT CHECK (
                                  resolution_action IS NULL OR resolution_action IN (
                                    'keep_local',
                                    'use_server',
                                    'merge_fields',
                                    'delete_anyway',
                                    'remove_local',
                                    'save_as_new'
                                  )
                                ),
        created_at_utc          TEXT NOT NULL,
        updated_at_utc          TEXT NOT NULL,
        resolved_at_utc         TEXT,
        expires_at_utc          TEXT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS ux_activity_conflicts_open_activity
        ON activity_conflicts (user_id, activity_id)
        WHERE status IN ('open', 'resolving');

      CREATE INDEX IF NOT EXISTS ix_activity_conflicts_user_status
        ON activity_conflicts (user_id, status, created_at_utc DESC);

      CREATE INDEX IF NOT EXISTS ix_activity_conflicts_user_activity
        ON activity_conflicts (user_id, activity_id, status);

      CREATE INDEX IF NOT EXISTS ix_activity_conflicts_expiry
        ON activity_conflicts (status, expires_at_utc)
        WHERE expires_at_utc IS NOT NULL;
    `,
  },
  {
    version: 8,
    name: '008_local_preferences',
    // Purely additive migration (v1-v7 untouched).
    // Stores per-user preferences offline with dirty tracking and UTC timestamp
    // for deterministic offline-first sync without touching the activity sync queue.
    upSql: `
      CREATE TABLE IF NOT EXISTS local_preferences (
        user_id               TEXT PRIMARY KEY NOT NULL,
        distance_unit         TEXT NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km', 'mi')),
        elevation_unit        TEXT NOT NULL DEFAULT 'm' CHECK (elevation_unit IN ('m', 'ft')),
        gym_mass_unit         TEXT NOT NULL DEFAULT 'kg' CHECK (gym_mass_unit IN ('kg', 'lb')),
        reduce_motion         INTEGER NOT NULL DEFAULT 0 CHECK (reduce_motion IN (0, 1)),
        notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (notifications_enabled IN (0, 1)),
        timezone              TEXT NOT NULL DEFAULT 'UTC',
        hide_route_start_end  INTEGER NOT NULL DEFAULT 1 CHECK (hide_route_start_end IN (0, 1)),
        mask_radius_m         INTEGER NOT NULL DEFAULT 500 CHECK (mask_radius_m IN (200, 500, 1000)),
        dirty                 INTEGER NOT NULL DEFAULT 0 CHECK (dirty IN (0, 1)),
        updated_at_utc        TEXT NOT NULL,
        last_synced_at_utc    TEXT
      );

      CREATE INDEX IF NOT EXISTS ix_local_preferences_dirty
        ON local_preferences (dirty)
        WHERE dirty = 1;
    `,
  },
  {
    version: 9,
    name: '009_local_custom_exercises',
    // Purely additive migration (v1-v8 untouched).
    // Stores user-created custom gym exercises offline with stable RFC 4122 UUID v4 IDs,
    // dirty tracking, and explicit sync status for idempotent background synchronization.
    upSql: `
      CREATE TABLE IF NOT EXISTS local_custom_exercises (
        id                 TEXT PRIMARY KEY NOT NULL,
        user_id            TEXT NOT NULL,
        name               TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
        muscle_group       TEXT NOT NULL CHECK (length(trim(muscle_group)) BETWEEN 1 AND 64),
        equipment_type     TEXT NOT NULL DEFAULT 'other'
                           CHECK (equipment_type IN ('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other')),
        is_bodyweight      INTEGER NOT NULL DEFAULT 0 CHECK (is_bodyweight IN (0, 1)),
        sync_status        TEXT NOT NULL DEFAULT 'pending'
                           CHECK (sync_status IN ('pending', 'synced', 'failed')),
        dirty              INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
        last_error         TEXT,
        created_at_utc     TEXT NOT NULL,
        updated_at_utc     TEXT NOT NULL,
        last_synced_at_utc TEXT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS ux_local_custom_exercises_user_name
        ON local_custom_exercises (user_id, lower(trim(name)));

      CREATE INDEX IF NOT EXISTS ix_local_custom_exercises_user_dirty
        ON local_custom_exercises (user_id, dirty)
        WHERE dirty = 1;
    `,
  },
];
