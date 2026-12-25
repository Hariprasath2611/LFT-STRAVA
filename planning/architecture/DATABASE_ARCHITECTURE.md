# LFT-STRAVA — Database & Geospatial Data Architecture

> **Status:** **Proposed Logical Architecture — Awaiting Owner Approval.**  
> **Strict Notice:** **NO SQL schemas, DDL, or migration scripts are included here** — this is a logical model, entity-relationship plan, indexing/geospatial strategy, and consistency guide.  
> **Recommended Engine:** **PostgreSQL (LTS) + PostGIS** (managed, portable SQL, zero proprietary BaaS lock-in).

---

## 1. Why PostgreSQL + PostGIS

- **Strong ACID transactions** for account deletion, idempotent workout commits, privacy changes, and multi-table PR/Goal/Challenge recomputations.
- **First-class geospatial support (`PostGIS`):** Native `geography`/`geometry` types (`SRID 4326`), `ST_Distance`, `ST_LineSubstring` / geodesic trimming for **exact server-side `200 m / 500 m / 1 km` route masking**, `ST_SimplifyPreserveTopology` for lightweight feed/card polylines, and `GiST` bounding-box indexes for curated/future nearby route discovery.
- **Clean Hybrid Support:** Relational envelope (`activities`) paired with specialized child structures for **GPS telemetry**, **Gym exercises/sets**, and **Swimming pool sessions** — avoiding sparse nullable mega-tables (`DR-05`).
- **Portability:** Standard Postgres runs identically on RDS, Cloud SQL, Supabase (Postgres-only), Fly Postgres, Railway, or self-hosted Docker.

---

## 2. Logical Data Model (Entity Groups)

### 2.1 Identity, Profile & Preferences
- **`users`**: canonical account ID (UUID), email (unique, normalized lowercase), password hash (nullable for OAuth-only), email verification timestamp, IAM role (`guest` not persisted; persisted values: `user`, `moderator`, `admin`), account status (`active`, `pending_deletion`, `suspended`).
- **`auth_identities`**: provider (`google`, `apple`), provider subject ID (unique per provider), linked `user_id`. Supports linking Email + OAuth safely.
- **`refresh_sessions`**: hashed refresh token ID, `user_id`, device label, expires/revoked timestamps (supports rotation & remote logout).
- **`user_profiles`**: `user_id` (1:1), display name, unique normalized `@username`, bio, `experience_level` (`new` | `mid` | `pro` — **non-privileged personalization only!**), preferred sports array, avatar `media_id`.
- **`user_preferences`**: `user_id` (1:1), `distance_unit` (`km` | `mi`), `elevation_unit` (`m` | `ft`), `gym_mass_unit` (`kg` | `lb`), `reduce_motion` flag, `notifications_enabled` flag, timezone.
- **`privacy_settings`**: `user_id` (1:1), `default_visibility` (`only_me` | `followers_only` | `everyone`), `hide_route_start_end` (`bool`, default `true`), **`mask_radius_m`** (`200` | `500` | `1000`, default **`500`**), `show_on_leaderboards` (`bool`), `public_profile` (`bool`).

### 2.2 Unified Activity Core + Sport-Specific Details *(Dual-Engine Model)*
- **`activities`** *(Shared Envelope)*: `id` (UUID), `user_id`, **`client_activity_id`** (unique per user — idempotency!), `sport_type` (`running`, `walking`, `cycling`, `hiking`, `gym`, `swimming`), `engine_type` (`outdoor_gps` | `indoor_manual`), `title`, `notes`, `started_at_utc`, `ended_at_utc`, `local_timezone`, `elapsed_seconds`, `moving_seconds`, `distance_meters` (SI, nullable/0 for Gym), `elevation_gain_meters` (SI, nullable), `avg_speed_mps`, `estimated_calories_kcal`, `visibility` (per-activity override), `processing_status` (`uploading` | `processing` | `ready` | `soft_flagged`), `source_type` (`native` | `v1.1: apple_health` | `health_connect`), `version` (optimistic concurrency), `deleted_at_utc` (soft-delete tombstone for multi-device sync).
- **`activity_routes`** *(Outdoor GPS 1:1 with GPS activities)*: `activity_id`, `raw_geom` (PostGIS `LineStringZ` — **owner-only!**), `raw_encoded_polyline` (full owner preview), `display_encoded_polyline` (simplified owner preview), **`masked_geom` & `masked_encoded_polyline`** (trimmed at owner's `mask_radius_m`, `NULL` if entire route inside zone!), `mask_radius_applied_m`, `bounding_box` (`GiST` indexed), `avg_horizontal_accuracy_m`, `gps_gap_count`, `anomaly_flags` (JSON summary).
- **`gps_track_chunks`** *(Outdoor GPS raw uploads)*: `activity_id`, `chunk_index`, compressed point array (or partitioned `gps_track_points` rows — see Section 4) preserving exact timestamps, segment boundaries, accuracy, speed, `is_mocked` flag for server re-verification & splits.
- **`activity_splits`** *(Outdoor GPS 1:N)*: `activity_id`, `split_index`, `split_distance_m` (`1000` / `5000` / partial final!), `duration_seconds`, `avg_pace_sec_per_km`, `elevation_delta_m`.
- **`exercises_catalog`** *(Gym)*: system library + user-created custom exercises (`owner_user_id` nullable), name, muscle group, equipment type (`barbell`, `dumbbell`, `machine`, `cable`, `bodyweight`).
- **`gym_session_exercises` & `gym_sets`** *(Indoor Gym 1:N)*: exercise order, rest-timer config, sets (`set_order`, `reps`, `weight_kg` canonical SI, `is_bodyweight`, `completed`, optional `display_unit_hint`). Aggregated `total_sets`, `total_reps`, `total_volume_kg` stored on parent summary.
- **`swim_sessions`** *(Indoor Swim 1:1)*: `activity_id`, **`pool_length_value`** (e.g., `25`), **`pool_length_unit`** (`m` | `yd` — *original preserved per `REC-06` addendum!*), `pool_length_meters` (SI), `lap_count` (`1 lap = 1 pool length`), `entry_mode` (`live_timer` | `manual`), `avg_pace_sec_per_100m`.

### 2.3 Curated Routes, Goals, Records & Rollups
- **`curated_routes`** (`Explore`, `v1.0`): admin-managed non-personal routes (`id`, `title`, `description`, `sport_suitability`, `distance_m`, `elevation_gain_m`, `difficulty`, `geom` PostGIS `LineString`, `encoded_polyline`, `bbox`, `region_label`, `is_published`).
- **`goals`**: `id`, `user_id`, `goal_type` (`weekly_distance`, `monthly_activities`, `custom_distance`, `custom_time`, `v1.1: daily_steps`), `target_value_si`, `eligible_sports`, `timeframe_start/end` or recurrence, `status`.
- **`personal_records`**: `id`, `user_id`, `sport_type`, `record_category` (`best_1k`, `best_5k`, `best_10k`, `longest_distance`, `best_avg_pace`, `highest_elevation_gain`, `longest_swim`, `v1.1: gym_exercise_max`), `value_si`, `achieved_at_utc`, `source_activity_id`.
- **`activity_period_rollups`**: pre-aggregated per `(user_id, period_type [week|month], period_start_local, sport_type)` storing `activity_count`, `total_distance_m`, `total_moving_s`, `total_elevation_m`, `total_gym_volume_kg`. Keeps `Home` & `Analytics` instant!

### 2.4 Social, Challenges, Achievements, Notifications & Governance
- **`follows`**: `follower_id`, `followee_id`, `status` (`accepted` | `requested`), `created_at_utc`.
- **`user_blocks`**: `blocker_id`, `blocked_id`, `created_at_utc`. (Consulted everywhere by `PrivacyAccessPolicy`!)
- **`reactions`**: `activity_id`, `user_id`, `reaction_type` (`like` | `fire` | `clap`), unique per `(activity_id, user_id, reaction_type)`.
- **`comments`**: `id`, `activity_id`, `author_id`, `body`, `created_at_utc`, `deleted_at_utc` (soft delete for moderation audit).
- **`challenges`**: `id`, `title`, `description`, `eligible_sports`, `metric_type` (`distance` | `active_time` | `workout_count` | `streak`), `target_value_si`, `starts_at_utc`, `ends_at_utc`, `reward_badge_id`, `rules_summary`, `status`.
- **`challenge_participants`**: `challenge_id`, `user_id`, `joined_at_utc` *(post-join credit per `Q-07`)*, `progress_value_si`, `completed_at_utc`, `is_hidden_from_leaderboard` (synced from `privacy_settings.show_on_leaderboards`).
- **`badge_definitions` & `user_badges`**: deterministic unique `(user_id, badge_id)` awards w/ `awarded_at_utc` & optional `source_activity_id`.
- **`notifications`** & (`v1.1`) **`push_tokens`**: user inbox rows (`type`, `actor_id`, `target_type`, `target_id`, `payload_json`, `read_at_utc`, `created_at_utc`).
- **`media_assets`**: object-storage key, owner, kind (`avatar` | future), MIME, dimensions, status (`pending` | `ready` | `rejected`), `exif_stripped` flag.
- **`moderation_reports`**: reporter, target (`activity`/`comment`/`profile`), reason, status (`open`/`dismissed`/`actioned`/`escalated`), assigned moderator *(cannot match target owner!)*, resolution note.
- **`outbox_events`**: transactional outbox guaranteeing at-least-once relay to `Redis/BullMQ`.
- **`deletion_requests` & `audit_logs`**: append-only governance trail for admin/mod actions and account deletion purge lifecycle (`Q-10`).

---

## 3. Geospatial Strategy & Spatial Indexing

- Store coordinates in **WGS 84 (`SRID 4326`)** using PostGIS `LineStringZ` (`lon, lat, alt`).
- Compute distances/masking radii using **`geography` casts or geodesic helpers** (never flat planar Euclidean degrees!).
- Use **`GiST` spatial indexes** on `curated_routes.geom` / `bbox` and `activity_routes.bounding_box` (ready for `v1.1+` nearby route search without schema overhaul!).
- **Dual-representation pattern:** Keep `raw_geom` strictly isolated from public/follower query projections (API read models only ever select `masked_encoded_polyline` when `viewer_id !== owner_id`).

---

## 4. Indexing & Raw GPS Storage Strategy

- **Hot-path B-tree indexes:**
  - `activities (user_id, started_at_utc DESC)` WHERE `deleted_at_utc IS NULL` — powers `Activity History` & `Home`.
  - `activities (user_id, client_activity_id)` UNIQUE — guarantees idempotent sync!
  - `activities (user_id, sport_type, started_at_utc DESC)` — sport filter chips.
  - `follows (followee_id, status)` & `(follower_id, status)` — follower lists & feed fan-in.
  - `comments (activity_id, created_at_utc ASC)` & `reactions (activity_id)`.
  - `challenge_participants (challenge_id, progress_value_si DESC)` WHERE `is_hidden_from_leaderboard = false` — fast rankings.
  - `notifications (user_id, read_at_utc, created_at_utc DESC)` — unread inbox.
  - `user_profiles (lower(username))` UNIQUE & trigram (`pg_trgm`) index on `username`/`display_name` for fast `Explore` people search!
- **GPS Point Scaling (`gps_track_chunks` vs. partitioned table):**
  - For **`v1.0`**, storing **compressed ordered trackpoint chunks** (`gps_track_chunks`) inside Postgres + keeping simplified `activity_routes` drastically reduces row count and index bloat (1,000× fewer rows than 1 row per GPS second!).
  - When high-volume point-level analytics arrive (`Phase 2+`), migrate raw immutable chunks to **S3-compatible object storage** (keeping `activity_routes` + `activity_splits` hot in Postgres).

---

## 5. Data Consistency, Migrations, Retention & Backups

| Concern | Strategy |
|---|---|
| **Data Consistency** | Canonical SI storage (`m`, `s`, `kg`); optimistic concurrency (`version`); `outbox_events` transactional relay; idempotency keys on all create/sync ops; server recomputation on delete/edit. |
| **Migrations Workflow** | Versioned, forward-only automated SQL/ORM migrations (expand-and-contract pattern for zero-downtime column changes); reviewed in PRs; tested on staging against anonymized data before prod. |
| **Retention** | Active accounts: retain indefinitely while account exists. Soft-deleted activities: tombstones kept `30–90 days` for multi-device sync, then purged. Deleted accounts: deactivate immediately, purge personal records + raw GPS + object storage per approved legal window (`Q-10`). Logs: `30–90 days` (no raw home GPS/PII!). |
| **Backups & DR** | Automated daily encrypted snapshots + **Point-in-Time Recovery (PITR)** WAL archiving (`7–14 days` MVP; `30 days` scale); quarterly **actual restore drill** to verify backups aren't silently broken! |
