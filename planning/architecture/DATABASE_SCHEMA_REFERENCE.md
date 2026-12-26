# LFT-STRAVA — Database Schema Reference & Migration Guide

> **Milestone:** Phase 4, Milestone 02 — Database Foundation, Schema & Migration Infrastructure  
> **Engine:** **PostgreSQL 17 + PostGIS 3.5** (+ `pgcrypto`, `pg_trgm`)  
> **Access Layer:** Direct parameterized SQL via `pg` `Pool` inside NestJS `DatabaseModule` + typed repositories (`apps/api/src/database/`) — **no heavy ORM introduced**, preserving 100% native PostGIS capability and zero lock-in (per [TECHNOLOGY_EVALUATION.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/TECHNOLOGY_EVALUATION.md)).  
> **Scope Notice:** Foundation schema only. No authentication flows, GPS tracking, activity recording, or social feed APIs implemented in Milestone 02.

---

## 1. Entity-Relationship Diagram (24 Core Tables)

```mermaid
erDiagram
  USERS ||--o{ AUTH_IDENTITIES : links
  USERS ||--|| USER_PROFILES : has
  USERS ||--|| USER_PREFERENCES : has
  USERS ||--|| PRIVACY_SETTINGS : has
  USERS ||--o{ ACTIVITIES : owns
  USERS ||--o{ GOALS : sets
  USERS ||--o{ PERSONAL_RECORDS : earns
  USERS ||--o{ ACTIVITY_PERIOD_ROLLUPS : aggregates
  USERS ||--o{ FOLLOWS : follows
  USERS ||--o{ USER_BLOCKS : blocks
  USERS ||--o{ REACTIONS : gives
  USERS ||--o{ COMMENTS : authors
  USERS ||--o{ CHALLENGE_PARTICIPANTS : joins
  USERS ||--o{ EXERCISES_CATALOG : customizes

  ACTIVITIES ||--o| ACTIVITY_ROUTES : "has (outdoor_gps)"
  ACTIVITIES ||--o{ GPS_TRACK_CHUNKS : "stores (outdoor_gps)"
  ACTIVITIES ||--o{ ACTIVITY_SPLITS : "splits (outdoor_gps)"
  ACTIVITIES ||--o{ GYM_SESSION_EXERCISES : "logs (gym)"
  GYM_SESSION_EXERCISES ||--o{ GYM_SETS : contains
  EXERCISES_CATALOG ||--o{ GYM_SESSION_EXERCISES : referenced_by
  ACTIVITIES ||--o| SWIM_SESSIONS : "logs (swimming)"
  ACTIVITIES ||--o{ REACTIONS : receives
  ACTIVITIES ||--o{ COMMENTS : has
  ACTIVITIES ||--o{ PERSONAL_RECORDS : sources
  CHALLENGES ||--o{ CHALLENGE_PARTICIPANTS : enrolls

  CURATED_ROUTES {
    uuid id PK
    geometry geom "LineString SRID 4326"
  }
  OUTBOX_EVENTS {
    uuid id PK
    text event_type
    text status
  }
```

---

## 2. Schema Reference by Migration

### Migration `001_identity_profiles_privacy` (5 Tables)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `users` | Canonical account identity & IAM role (`user`, `moderator`, `admin`; `guest` is unauthenticated) | `UNIQUE (lower(email))`; `CHECK role`, `CHECK status` (`active`/`pending_deletion`/`suspended`); `updated_at` trigger |
| `auth_identities` | Structural Google/Apple OAuth linkage (`CONF-10`, no OAuth flow yet) | `UNIQUE (provider, provider_subject)`; `FK users ON DELETE CASCADE` |
| `user_profiles` | Display name, `@username`, non-privileged `experience_level` (`new`/`mid`/`pro`), preferred sports | `UNIQUE (lower(username))`; `GIN pg_trgm` indexes on `username` & `display_name` (`Explore` people search); sports allow-list `CHECK` |
| `user_preferences` | Canonical display units (`km`/`mi`, `m`/`ft`, independent `kg`/`lb`), `reduce_motion`, notifications, IANA timezone | `PK/FK users ON DELETE CASCADE` |
| `privacy_settings` | Visibility default (`followers_only`), `hide_route_start_end` (`true`), **`mask_radius_m`** (`200`/`500`/`1000`, default **`500`**, `CONF-13`), `show_on_leaderboards`, `public_profile` | `CHECK mask_radius_m IN (200, 500, 1000)` |

### Migration `002_activities_gps_indoor` (9 Tables)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `activities` | Unified envelope across all **6 Hybrid MVP activities** (SI units: `m`, `s`, `m/s`) | **`UNIQUE (user_id, client_activity_id)`** (offline-sync idempotency); cross-column **`CHECK chk_activities_sport_engine`** enforcing `run/walk/cycle/hike → outdoor_gps` & `gym/swim → indoor_manual`; `version` (optimistic concurrency); `deleted_at_utc` (tombstone); partial indexes on active user history |
| `activity_routes` | Outdoor GPS 1:1 spatial record keeping `raw_geom` **owner-only** and `masked_geom` for non-owners | `geometry(LineStringZ, 4326)`, `bounding_box geometry(Polygon, 4326)`; **`GiST`** indexes on `bounding_box` & `masked_geom`; `CHECK mask_radius_applied_m IN (200,500,1000)` |
| `gps_track_chunks` | Compressed batched raw GPS fixes (`BYTEA`) instead of 1 row/second | `UNIQUE (activity_id, chunk_index)`; `CHECK ended_at_utc >= started_at_utc` |
| `activity_splits` | Per-activity split breakdown (`1 km`/`5 km`/final partial split) | `UNIQUE (activity_id, split_index)`; positive distance & duration `CHECK` |
| `exercises_catalog` | System + user-owned Gym exercise definitions | Partial/coalesced unique index `(COALESCE(owner_user_id, nil UUID), lower(name))` |
| `gym_session_exercises` | Ordered exercises inside a Gym activity | `UNIQUE (activity_id, exercise_order)`; `FK exercises_catalog ON DELETE RESTRICT` |
| `gym_sets` | Ordered sets (`reps`, canonical `weight_kg`, `is_bodyweight`, `display_unit_hint`) | `UNIQUE (session_exercise_id, set_order)` |
| `swim_sessions` | Swimming pool details preserving **original `pool_length_value` & `pool_length_unit` (`m`/`yd`)** alongside `pool_length_meters` & `lap_count` (`REC-06`) | `PK/FK activities ON DELETE CASCADE`; positive length/lap `CHECK` |
| `curated_routes` | Public admin-managed routes for `Explore` (`CONF-14`, zero personal home traces) | `geometry(LineString, 4326)` w/ **`GiST`** index; partial index `WHERE is_published = TRUE` |

### Migration `003_goals_records_social_challenges` (10 Tables)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `goals` | Onboarding & dashboard fitness goals (`weekly_distance`, `monthly_activities`, `custom_distance`, `custom_time`, `v1.1: daily_steps`) | `CHECK target_value_si > 0`; `CHECK ends_at_utc > starts_at_utc`; `(user_id, status)` index |
| `personal_records` | Core PRs across sports (incl. `longest_swim`, `CONF-17`) | `UNIQUE (user_id, sport_type, record_category)`; `FK activities ON DELETE CASCADE` |
| `activity_period_rollups` | Pre-aggregated `week`/`month` KPIs per `(user, period_start_local, sport)` | Composite PK; non-negative counters |
| `follows` | Social graph w/ `accepted` / `requested` private-profile states | `PK (follower_id, followee_id)`; `CHECK follower_id <> followee_id` |
| `user_blocks` | Mutual invisibility blocklist | `PK (blocker_id, blocked_id)`; `CHECK blocker_id <> blocked_id` |
| `reactions` | Multi-type activity reactions (`like`, `fire`, `clap`) | `PK (activity_id, user_id, reaction_type)` |
| `comments` | Activity comments w/ soft-delete tombstone (`deleted_at_utc`) | `CHECK char_length(body) BETWEEN 1 AND 2000`; partial index on non-deleted |
| `challenges` | Basic `v1.0` & expandable challenge catalog | `CHECK ends_at_utc > starts_at_utc`; sports allow-list `CHECK` |
| `challenge_participants` | Enrollment, `joined_at_utc` (post-join credit `Q-07`), progress, `is_hidden_from_leaderboard` | `PK (challenge_id, user_id)`; partial ranking index `WHERE is_hidden_from_leaderboard = FALSE` |
| `outbox_events` | Transactional outbox for reliable `Redis/BullMQ` worker dispatch | Partial index `WHERE status = 'pending'` |

---

## 3. PostGIS & Timestamp Conventions

- **Spatial Reference:** All geometries use **`SRID 4326` (WGS 84)**; distance calculations cast to **`geography`** (e.g., `ST_Length(raw_geom::geography)`) so results are accurate meters — never planar degrees.
- **Masking Separation:** `activity_routes.raw_geom` is strictly owner-only; `masked_geom` is indexed and safe for non-owner queries (`NULL` when short routes fall wholly inside the privacy radius).
- **Timestamps & Timezones:** All instant timestamps are stored in **`TIMESTAMPTZ` (UTC)**. Activities preserve IANA **`local_timezone`**, and rollups bucket on local **`DATE` (`period_start_local`)**.

---

## 4. Migration Workflow (`apps/api/src/database/migrator.ts`)

Every migration lives in `apps/api/database/migrations/` as a paired `<NNN>_<name>.up.sql` and `<NNN>_<name>.down.sql`:
- Tracked in **`schema_migrations`** (`version`, `name`, `checksum_sha256`, `applied_at_utc`).
- Each migration runs inside its own **PostgreSQL transaction (`BEGIN`/`COMMIT`/`ROLLBACK`)**.
- **Checksum guard:** throws an error if an already-applied `.up.sql` file is modified retroactively (always add a new migration instead of editing applied ones!).

### Commands

```bash
pnpm db:status       # List applied and pending migrations
pnpm db:migrate      # Build API and apply pending .up.sql migrations
pnpm db:rollback     # Roll back the latest applied migration (.down.sql)
```

---

## 5. Local Development & Testing

```bash
# 1. Ensure Docker Desktop is running and local .env files exist:
#    infrastructure/local/.env  (POSTGRES_PORT=5433 if Windows Postgres uses 5432)
#    apps/api/.env              (DATABASE_URL matching POSTGRES_PORT)
pnpm infra:up

# 2. Apply migrations & inspect status
pnpm db:migrate
pnpm db:status

# 3. Run unit tests (no DB required)
pnpm test

# 4. Run LIVE PostgreSQL + PostGIS integration tests
pnpm test:db
```

---

## 6. Deferred Tables & Unresolved Decisions (Not Created in Milestone 02)

Intentionally **deferred** until their respective implementation milestones (per `DATABASE_ARCHITECTURE.md`, avoiding speculative tables):
- **`refresh_sessions`** — Milestone 03 (Authentication & Identity)
- **`notifications` & `push_tokens`** — Notifications / `v1.1` Push milestones
- **`badge_definitions` & `user_badges`** — Achievements milestone
- **`media_assets`** — Avatar/media upload milestone
- **`moderation_reports`, `deletion_requests`, `audit_logs`** — Moderation & account-deletion milestones
- **Open decisions preserved:** `Q-10` (account-deletion grace window legal confirmation), `Q-18` (minimum iOS deployment target), `Q-13` (production cloud DB host & region).
