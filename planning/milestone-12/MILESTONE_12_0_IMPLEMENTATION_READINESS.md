# LFT-STRAVA — Milestone 12.0 Implementation Readiness & Gap Audit

**Organization:** LuminaryForge Tech  
**Project:** LFT-STRAVA  
**Milestone:** 12  
**Phase:** 12.0 — Repository Audit, Feature-Gap Analysis & Implementation Readiness  
**Audit Date:** 2027-01-01  
**Branch / HEAD:** `main` @ `cdc4cf3`  
**Readiness Decision:** **READY WITH DOCUMENTED RISKS**

> **Read-Only Audit Notice:** Zero application source code, database migrations, shared contracts, or tests were modified during Milestone 12.0. This document is the sole deliverable of Phase 12.0.

---

## 1. Executive Summary

Milestones 01–11 established a verified offline-first foundation across React Native (Expo SDK 58), NestJS, PostgreSQL `17.11` / PostGIS `3.5.7`, Redis `7.4` / BullMQ, SQLite (`v8`), and Firebase Authentication, closing cleanly at commit `cdc4cf3` (`43/43` unit suites / `223/223` tests, `8/8` live PG/PostGIS integration suites / `27/27` tests, Galaxy A35 QA PASS).

Auditing the six proposed Milestone 12 work areas against the actual codebase reveals **substantial reusable database schema and domain code already in place**, alongside targeted implementation gaps and two genuine schema constraints that must be handled before coding:

1. **Goals Management (`v1.0` P0):** PostgreSQL table `goals` (migration `003`) and partial `GoalsRepository` (`createGoal`, `listActiveByUser`) already exist, but `GoalsModule` is an empty `@Module({})` stub, there is no SQLite goals cache/queue, and `GoalsScreen.tsx` is a shell (`"Goal creation is coming soon."`).
2. **Basic Fitness Analytics (`v1.0` P0):** `AnalyticsModule` already serves `GET /api/v1/analytics/home-summary` (Monday-start IANA timezone week rollups), and PostgreSQL table `activity_period_rollups` exists (migration `003`, currently unused). Missing: `Month` summaries, trend/frequency/sport breakdown endpoints, `AnalyticsScreen`, and a charting library (no SVG/chart package is currently installed in `apps/mobile/package.json`).
3. **Personal Records (`v1.0` P0):** Mobile already has pure candidate evaluation logic (`evaluatePersonalRecordCandidates()` in `apps/mobile/src/features/activity/performanceFoundation.ts`), and PostgreSQL table `personal_records` exists (migration `003`). **Critical Schema Finding:** `ux_personal_records_user_sport_cat UNIQUE (user_id, sport_type, record_category)` cannot store per-exercise `gym_exercise_max` PRs (no `exercise_id`/`catalog_slug` column). Also no backend PR computation/recompute, API, or `PersonalRecordsScreen` exists.
4. **Activity Detail Improvements (`v1.0` P0):** `ActivityDetailScreen.tsx` and `ActivityDetailSections.tsx` already render rich sport-specific KPIs (distance, total/moving time, avg speed/pace, elevation gain/loss, GPS quality, Gym exercises/sets/volume, Swim pool/laps/pace). Missing: `km`/`mi` splits list (`activity_splits` table exists in migration `002`, currently unwritten), static labeled pace/elevation charts, PR badge, and `est.` calories display.
5. **Gym & Swimming Improvements (`v1.0` P0):** Live Gym (`GymWorkoutScreen.tsx` — add/edit/delete sets during session) and live Swimming (`SwimmingSessionScreen.tsx` — lap counter + undo) work offline and sync via `PUT /activities/:id/gym` and `PUT /activities/:id/swimming`. Missing: **custom exercises** (only 16 hardcoded items in `exerciseCatalog.ts`; PG `exercises_catalog` exists in migration `002`), **quick manual post-swim entry** (`SwimmingSetupScreen.tsx` is live-timer only), and **post-completion detail editing** (`ActivityEditModal.tsx` intentionally edits only `title`, `notes`, `visibility`).
6. **GPS Screen Lock (`v1.0` P0):** Background location task (`backgroundLocationTask.ts`), foreground service permissions (`app.config.ts`), `ConfirmDialog` finish/discard guards, and Android hardware `BackHandler` already exist in `LiveTrackingScreen.tsx`. Missing: an **in-app touch `Screen Lock` overlay/toggle** (unlock gesture/button) and live outdoor field verification with `Allow all the time` permission granted (`FR-GPS-02` still `NOT VERIFIED` in M11 audit).

**Recommended Decision:** **READY WITH DOCUMENTED RISKS** — Proceed to Milestone 12 implementation in dependency order after explicit approval of the chart library (`Q-13`), the `personal_records` schema extension (if Gym per-exercise PRs are included), and confirmation of Milestone 12 phase boundaries.

---

## 2. Repository Baseline

| Check | Result |
|---|---|
| Repository location | `D:\WORK\LFT-STRAVA` |
| Current branch | `main` |
| Current `HEAD` | `cdc4cf3` (`docs(m11): add Milestone 11 final verification and closure report`) |
| Expected previous HEAD | `cdc4cf3` (**exact match**) |
| `git status --short` | **Clean** (zero uncommitted changes at audit start) |
| Milestone 11 final report | Confirmed present: [MILESTONE_11_FINAL_VERIFICATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/MILESTONE_11_FINAL_VERIFICATION_REPORT.md) |
| Code modified during 12.0 | **None** (read-only audit + readiness document only) |
| Push policy | Local commits only; nothing pushed to `origin` |

Recent commits on `main`:
- `cdc4cf3` — `docs(m11): add Milestone 11 final verification and closure report`
- `2fc4022` — `docs(m11): record Phase 11.5 physical-device QA PASS on Galaxy A35`
- `aaedd38` — `docs(m11): add Phase 11.5 completion report`
- `8665d78` — `test(m11-5): add unit, SQLite, and live PostgreSQL analytics/history tests`
- `3163ce3` — `feat(mobile-home-history): wire weekly rollups, latest workout, bell badge, and history search`
- `021d281` — `feat(api-analytics): implement home-summary rollups and activity history search`

---

## 3. Existing Architecture Assessment

- **Monorepo:** `pnpm` workspace containing `@lft-strava/shared`, `@lft-strava/api`, `@lft-strava/worker`, and `@lft-strava/mobile`.
- **Backend (`apps/api/src/modules/`):** NestJS modular monolith.
  - **Implemented modules:** `HealthModule`, `AuthModule` (Firebase Admin SDK + PostgreSQL `firebase_uid` mapping), `ActivitiesModule` (including GPS batch, Gym, Swimming sync & 90-day retention), `ProfilesModule` (profile + preferences), `PrivacyModule` (PostGIS route masking + access policy), `AnalyticsModule` (`GET /analytics/home-summary`).
  - **Empty placeholder `@Module({})` stubs:** `GoalsModule`, `GpsModule`, `ExploreModule`, `ChallengesModule`, `NotificationsModule` (plus social/workouts/swimming stubs as originally scoped).
- **Database:** PostgreSQL `17.11` + PostGIS `3.5.7` via `apps/api/database/migrations/001`–`007` (clean, all applied, `pending: []`).
- **Mobile (`apps/mobile/src/`):** React Native `0.88.2`, React `19.3.0`, Expo SDK `58.1.5` CNG dev client (`app.config.ts`), `@react-navigation/native` `7.5.5`, `expo-sqlite` `~58.0.20` (migrations `v1`–`v8` with single-flight serialized adapter from `5782a87`), `expo-location` `~58.0.24`, `expo-task-manager` `~58.0.17`, `expo-secure-store` `~58.0.4`, `firebase` `^13.5.1`.
- **State management:** React Context providers (`AuthContext`, `PreferencesContext`, `ActivityDataContext`, `GpsTrackingContext`, `IndoorActivityContext`) — no Redux/Zustand needed.
- **Design tokens:** Obsidian Black `#080B09`, Athletic Green `#39E66B`, Roboto Condensed Italic display, IBM Plex Sans body/KPIs (`apps/mobile/src/theme/tokens.ts`).
- **Shared contracts:** `packages/shared/src/` (`activity-contracts.ts`, `activity-engines.ts`, `analytics-contracts.ts`, `conflict-contracts.ts`, `domain.ts`, `preferences-contracts.ts`, `privacy-contracts.ts`, `profile-contracts.ts`, `sync-contracts.ts`, `units.ts`).

---

## 4. Original Roadmap Alignment

Documents inspected: [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md), [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md), [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md), [MILESTONE_11_V1_FEATURE_GAP_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/MILESTONE_11_V1_FEATURE_GAP_AUDIT.md), and [MILESTONE_11_FINAL_VERIFICATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/MILESTONE_11_FINAL_VERIFICATION_REPORT.md).

> **Documentation Finding — "37-Step Roadmap" Not Present in Repository:** No file named `LFT-STRAVA_Roadmap.md`, `PROJECT_ROADMAP.md`, or `MASTER_IMPLEMENTATION_PLAN.md` exists inside `D:\WORK\LFT-STRAVA`. The authoritative in-repo product roadmap is `planning/FINAL_PRODUCT_BASELINE.md` together with `planning/MVP_SCOPE.md` and `planning/PRODUCT_DECISIONS.md`.

### Alignment Against Approved `v1.0` Baseline (`FINAL_PRODUCT_BASELINE.md`)

| Work Area | Baseline Classification | Notes / Boundary Check |
|---|---|---|
| **A. Goals Management** | **Approved `v1.0` (P0)** (`CONF-09`) | Exclude `daily_steps` goal until `v1.1` Health sync (`CONF-11`). Onboarding step remains separate if deferred. |
| **B. Basic Fitness Analytics** | **Approved `v1.0` (P0)** (`CONF-17`) | Static labeled charts w/ axes & units (`Week`/`Month`). **Interactive tap-tooltips, zoom, `Year` view, and `Performance score` remain `v1.1`/`Phase 2+` (`CONF-16`).** |
| **C. Personal Records (PRs)** | **Approved `v1.0` (P0)** (`CONF-17`, `Q-15`) | Core PRs (`1k`, `5k`, `10k`, longest run/walk/ride/hike/**swim**). **Gym per-exercise max/1RM PRs are `P1` (`v1.1`) in `MVP_SCOPE.md`.** |
| **D. Activity Detail Improvements** | **Approved `v1.0` (P0)** | All `km`/`mi` splits, static labeled pace/elevation charts, PR badge, `est.` calories. **Live interactive map visualization remains deferred to `v2`.** |
| **E. Gym & Swimming Improvements** | **Approved `v1.0` (P0)** | Custom exercises, quick manual post-swim entry, post-completion detail editing + recomputation. **Templates, stroke tags, supersets, BLE HR remain `v1.1`/`P2`.** |
| **F. GPS Screen Lock** | **Approved `v1.0` (P0)** (`REC-02`) | In-app touch `Screen Lock` toggle + existing confirm/discard guards. **Auto-pause & audio lap cues remain `v1.1`.** |

---

## 5. Goals Gap Analysis

- **Existing implementation:**
  - DB: `goals` table in `apps/api/database/migrations/003_goals_records_social_challenges.up.sql` (`id`, `user_id`, `goal_type IN ('weekly_distance','monthly_activities','custom_distance','custom_time','daily_steps')`, `target_value_si`, `eligible_sports TEXT[]`, `starts_at_utc`, `ends_at_utc`, `status IN ('active','achieved','archived')`, `created_at`, `updated_at`, index `ix_goals_user_status`).
  - Backend repo: `GoalsRepository` (`apps/api/src/database/repositories/goals.repository.ts`) — implements only `createGoal()` and `listActiveByUser()`.
  - Backend module: `GoalsModule` (`apps/api/src/modules/goals/goals.module.ts`) — empty `@Module({})`.
  - Mobile UI: `GoalsScreen.tsx` (`apps/mobile/src/features/goals/screens/GoalsScreen.tsx`) — empty-state shell with `"Goal creation is coming soon."` notice.
  - Navigation: `Goals` route registered in `apps/mobile/src/navigation/types.ts`.
- **Missing functionality:**
  - Shared contracts (`packages/shared/src/goals-contracts.ts` — none exist).
  - Backend CRUD (`GET /goals`, `POST /goals`, `PATCH /goals/:id`, `DELETE /goals/:id`), progress computation (strictly excluding deleted and `soft_flagged` rows, excluding `gym` from distance goals, respecting `local_timezone`), status transitions (`active`/`achieved`/`archived`), and rejecting `daily_steps` creation in `v1.0` (`CONF-11`).
  - Progress history view (past period completions / archived goals).
  - Mobile SQLite offline table (`local_goals`, migration `v9`) + sync/reconciliation strategy (pending offline create/edit/delete or server-authoritative pull with offline read cache — product decision needed!).
  - Full `GoalsScreen` UI: Create/Edit/Delete modal sheet, eligible-sport selector, unit-aware `km`/`mi` conversion, progress bars, validation (`target > 0`, `endsAt > startsAt`).
- **Existing Home link:** `HomeScreen.tsx` already links to `Goals`; it can display real active goal progress summary once implemented.

---

## 6. Analytics Gap Analysis

- **Existing implementation:**
  - Shared contracts: `packages/shared/src/analytics-contracts.ts` (`HomeSummaryResponse`, `HomeSportBreakdownItem`, `LatestWorkoutSummary`).
  - Backend: `AnalyticsModule`, `AnalyticsController` (`GET /api/v1/analytics/home-summary`), `AnalyticsService` (`normalizeIanaTimezone()`, `resolveUtcWeekBounds()`, Monday-start IANA week SQL query excluding `deleted_at_utc IS NOT NULL` and `processing_status = 'soft_flagged'`, excluding `gym` from distance).
  - DB table: `activity_period_rollups` exists in migration `003` (`user_id`, `period_type IN ('week','month')`, `period_start_local`, `sport_type`, `activity_count`, `total_distance_m`, `total_moving_s`, `total_elevation_m`, `total_gym_volume_kg`) — **zero code reads or writes it**.
  - Mobile: `apps/mobile/src/services/api/analyticsApi.ts`, `apps/mobile/src/features/home/homeRollups.ts` (`computeHomeDashboardRollups`, `getLocalWeekBounds`, formatting helpers), wired into `HomeScreen.tsx` with offline local fallback.
- **Missing functionality (distinguished from existing Home dashboard):**
  - `Month` summary aggregation and period history/trend series (e.g., last 6–12 weeks or months of distance, active time, workout frequency, sport-wise breakdown).
  - Backend decision: query `activities` directly with indexed range scans (matching `AnalyticsService.getHomeSummary` and avoiding rollup staleness on edit/delete/timezone change) vs. populating `activity_period_rollups` transactionally / via worker.
  - **Mobile charting dependency:** `apps/mobile/package.json` has **no** `react-native-svg` or charting library installed. Static labeled bar charts with axes, units, and date ticks (`CONF-17`) require selecting either `react-native-svg` (lightweight custom static SVG bars) or pure RN `View`-based static bar charts (zero new native deps — avoids Gradle/iOS rebuild risk!).
  - New `AnalyticsScreen` + navigation route + `HomeScreen` Analytics teaser entry (`navigation/types.ts` currently has no `Analytics` route).
  - **Known M11.5 discrepancy to keep aligned:** Local SQLite `local_activities` stores single `duration_seconds` whereas PostgreSQL stores both `elapsed_seconds` and `moving_seconds`.

---

## 7. Personal Records Gap Analysis

- **Existing implementation:**
  - DB: `personal_records` table in migration `003` (`id`, `user_id`, `sport_type`, `record_category IN ('best_1k','best_5k','best_10k','longest_distance','best_avg_pace','highest_elevation_gain','longest_swim','gym_exercise_max')`, `value_si`, `achieved_at_utc`, `source_activity_id REFERENCES activities(id) ON DELETE CASCADE`).
  - Mobile pure domain helper: `evaluatePersonalRecordCandidates()` in `apps/mobile/src/features/activity/performanceFoundation.ts` — already computes:
    - `longest_duration` (all 6 sports, `>= 60 s`)
    - `longest_swim` (swimming, `> 0 m`)
    - `highest_gym_completed_sets` (gym)
    - `longest_distance` (outdoor GPS, `>= 100 m`)
    - `highest_elevation_gain` (hiking, `> 0 m`)
- **Critical Data & Schema Findings:**
  1. **Schema limitation for `gym_exercise_max`:** `CONSTRAINT ux_personal_records_user_sport_cat UNIQUE (user_id, sport_type, record_category)` allows **only one** `gym_exercise_max` row per user across all exercises — no `exercise_id`/`catalog_slug` column exists. Since `MVP_SCOPE.md` classifies Gym per-exercise max/1RM PRs as **`v1.1` (P1)**, `v1.0` should defer `gym_exercise_max` (keeping `personal_records` migration-free) OR explicitly add a migration if Gym PRs are pulled into M12.
  2. **`best_1k` / `best_5k` / `best_10k` reliability:** Cannot be derived from activity-level `distance_meters`/`moving_seconds` alone for multi-distance runs without rolling GPS-segment effort scanning over `activity_gps_points` (`recorded_at_utc` + contiguous `segment_index`, excluding `is_mocked`, `gap_after`, and `soft_flagged` rows). If an activity has no stored GPS points or has gaps, distance-effort PRs must NOT be fabricated.
  3. **Category mismatch between mobile helper and DB constraint:** `performanceFoundation.ts` emits `longest_duration` and `highest_gym_completed_sets`, neither of which is in the PostgreSQL `personal_records.record_category` `CHECK` constraint!
- **Missing functionality:**
  - Backend PR calculation service (deterministic server-side evaluation on sync/edit/delete + anomaly exclusion `processing_status <> 'soft_flagged'`).
  - Recompute on activity deletion (note `ON DELETE CASCADE` deletes the PR row, so the *second-best* historical activity must be promoted — per `Q-08`!).
  - Shared contracts, `GET /api/v1/records` (or `/analytics/records`) endpoint, `PersonalRecordsScreen`, navigation route, and `ProfileScreen` / `ActivityDetailScreen` link/badge.

---

## 8. Activity Detail Gap Analysis

- **Existing implementation:**
  - Screen: `apps/mobile/src/features/activity/screens/ActivityDetailScreen.tsx` + `ActivityDetailSections.tsx` + `activityDetailsDomain.ts` + `activityFormatters.ts`.
  - Already displays:
    - **Outdoor:** Distance, Total time, Moving time (from contiguous accepted GPS points), Avg speed, Avg pace (for run/walk/hike), Elevation gain, Elevation loss (4 m hysteresis), GPS recording quality (`high`/`moderate`/`limited`/`none`, accepted/rejected counts, avg horizontal accuracy).
    - **Gym:** Duration, Exercises, Completed sets, Completed reps, Total volume (`kg`/`lb` via `PreferencesContext`), per-exercise set breakdown.
    - **Swimming:** Pool length (`m`/`yd`), Completed laps, Total distance, Duration, Avg lap, Avg pace (`/100m` or `/100yd`), lap breakdown.
    - **Metadata editing & deletion:** `ActivityEditModal.tsx` (`title`, `notes` w/ explicit `null` clear, `visibility`) and delete confirmation integrated with sync queue.
  - DB table: `activity_splits` exists in migration `002` (`activity_id`, `split_index`, `split_distance_m`, `duration_seconds`, `avg_pace_sec_per_km`, `elevation_delta_m`) — **currently unwritten and unread**.
- **Missing functionality:**
  - **`km`/`mi` splits computation & display** (including final partial split), derived strictly from contiguous accepted GPS points (zero fabrication when GPS points are missing/sparse).
  - **Static labeled pace & elevation charts** with axes, units, and tick labels (`CONF-17`) — gated on the same lightweight chart decision as Analytics (no charting dependency installed today).
  - **PR badge / tag** linking to `PersonalRecordsScreen` when the activity holds a current PR.
  - **Estimated calories** (`est. kcal`, labeled clearly as estimated — `activities.estimated_calories_kcal` column already exists in migration `002`, currently null; do not invent body-weight calories if user weight isn't collected!).
  - **Do NOT duplicate:** Existing `ActivityDetailSections` layout, sync status indicators, edit/delete metadata modal, or deferred `v2` live map placeholder.

---

## 9. Gym and Swimming Gap Analysis

- **Existing implementation:**
  - **Gym:** `GymSetupScreen.tsx`, `GymWorkoutScreen.tsx` (in-session add/edit/delete sets, bodyweight flag, rest timer, `kg`/`lb` conversion), `exerciseCatalog.ts` (16 hardcoded starter exercises across 7 categories), `localIndoorRepository.ts` (`local_gym_exercises`, `local_gym_sets` in SQLite `v4`), server `PUT /activities/:activityId/gym` (`activity-sync.service.ts`).
  - **Swimming:** `SwimmingSetupScreen.tsx` (pool length presets + custom `5–100 m/yd`), `SwimmingSessionScreen.tsx` (live timer, `+1` lap, undo last lap), `local_swim_sessions` / `local_swim_laps` (SQLite `v4`), server `PUT /activities/:activityId/swimming`.
  - **PostgreSQL:** `exercises_catalog` (migration `002`, supports `owner_user_id` for user-scoped custom exercises + unique index `ux_exercises_catalog_owner_name`), `gym_session_exercises` (plus `catalog_slug`, `exercise_name`, `muscle_group` from migration `005`), `gym_sets`, `swim_sessions` (`entry_mode IN ('live_timer','manual')` and `lap_count >= 0` from migration `005`!), `swim_laps`.
- **Missing functionality:**
  1. **Custom exercises (Gym):** No UI to create/manage custom exercises, no SQLite `local_custom_exercises` table, no `GET/POST /exercises` API backed by `exercises_catalog`.
  2. **Quick manual post-swim entry (Swimming):** Schema already supports `entry_mode = 'manual'` and `swim_sessions.lap_count >= 0`, but `SwimmingSetupScreen.tsx` only starts a live timer. Adding manual mode (pool length + unit + lap count or distance + total duration → computed pace) reuses existing `local_swim_sessions` and `PUT /activities/:id/swimming`!
  3. **Post-completion editing (Gym & Swimming):** `ActivityEditModal.tsx` intentionally edits metadata only (`title`, `notes`, `visibility`). Editing completed Gym exercises/sets/reps/weights or completed Swim pool length/laps/duration requires:
     - Explicit optimistic-concurrency / sync protocol (today `PATCH /activities/:id` only accepts metadata; `PUT /activities/:id/gym` and `PUT /activities/:id/swimming` replace child rows without bumping parent `version` or checking `If-Match` — **risk of silent overwrite on two devices!**).
     - Transactional local SQLite update + recomputing parent `distance_meters` (Swim), `duration_seconds` (if edited), `metadata_json` (`setCount`, `volumeKg`, `lapCount`), and enqueueing ordered detail re-upload.
     - Re-evaluating PRs & goal/analytics rollups after edit.
- **Data-integrity risks to existing records:**
  - Never alter existing completed `weight_kg` canonical SI storage or `pool_length_value`/`pool_length_unit` raw preservation (`REC-06`, `REC-07`).
  - Do not allow child-detail edits while the activity has an unresolved sync `conflict` (prompt conflict resolution first, preserving M10's invariant).

---

## 10. GPS Screen Lock Gap Analysis

- **Existing implementation:**
  - `apps/mobile/app.config.ts` already declares Android `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS` and iOS `UIBackgroundModes: ['location']`.
  - `apps/mobile/src/features/gps/backgroundLocationTask.ts` registers `LFT_STRAVA_BACKGROUND_GPS_TASK` with `expo-task-manager`.
  - `apps/mobile/src/features/gps/locationProvider.ts` manages foreground/background permission escalation (`ExpoLocationProviderAdapter`).
  - `apps/mobile/src/features/gps/GpsTrackingContext.tsx` keeps tracking alive in context outside the screen lifecycle, ticks elapsed UI timer via `setInterval` only while `in_progress`, and cleans up on unmount.
  - `apps/mobile/src/features/gps/screens/LiveTrackingScreen.tsx` already has `ConfirmDialog` for Finish/Discard and Android `BackHandler` interception.
- **Missing functionality:**
  - **In-app touch `Screen Lock` toggle (`REC-02`):** Pure React/UI overlay blocking accidental taps on `Pause` / `Finish` / `Discard` while keeping live timer/distance/pace/GPS badge visible. Unlock via deliberate press-and-hold (or slide) control; Android `BackHandler` should block navigation while locked and show a brief unlock hint rather than opening the Finish dialog.
  - **Optional OS screen-awake toggle:** No `expo-keep-awake` installed today — optional, not required for in-app touch lock; installing it adds a native dependency rebuild.
  - **No disruption to GPS tracking:** Because `OutdoorGpsEngine` and `backgroundLocationTask.ts` live in `GpsTrackingContext`, an in-app touch lock requires **zero changes** to location permissions, foreground service config, or SQLite tracking logic!
  - **Pre-existing physical QA debt:** `FR-GPS-02` (real outdoor walk with OS screen locked & `Allow all the time` granted) was `NOT VERIFIED` in M11 and should be executed alongside Screen Lock device QA.

---

## 11. Database and API Assessment

### Existing PostgreSQL Schema Coverage (`001`–`007`)

| Table (Migration) | Used Today? | Supports M12 As-Is? | Required Changes (if any) |
|---|---|---|---|
| `activities` (`002`, `005`) | Yes | Yes | Existing indexes `ix_activities_user_started`, `ix_activities_user_sport_started` support analytics & PR queries. |
| `activity_gps_points` (`005`) | Yes | Yes | Supports server-side split & `1k/5k/10k` effort calculations. |
| `activity_splits` (`002`) | **No** | Yes | Needs writer on GPS sync completion (or compute on demand + cache). |
| `goals` (`003`) | **Partial** (`GoalsRepository` stub) | Yes | Sufficient for `v1.0` goals (`weekly_distance`, `monthly_activities`, `custom_distance`, `custom_time`). No migration needed. |
| `personal_records` (`003`) | **No** | **Partial** | Constraint `ux_personal_records_user_sport_cat` blocks per-exercise `gym_exercise_max`, and `CHECK` lacks `longest_duration` / `highest_gym_completed_sets`. Keep `v1.0` core categories (`best_1k`, `best_5k`, `best_10k`, `longest_distance`, `best_avg_pace`, `highest_elevation_gain`, `longest_swim`) for **zero migration**, OR add migration `008` if extending categories. |
| `activity_period_rollups` (`003`) | **No** | Yes | Can stay unused initially (direct indexed SQL) or be populated later if perf requires. |
| `exercises_catalog` (`002`) | **No** | Yes | Already supports user-scoped custom exercises (`owner_user_id` + `ux_exercises_catalog_owner_name`). |
| `gym_session_exercises` / `gym_sets` (`002`, `005`) | Yes | Yes | Already store `catalog_slug`, `exercise_name`, `muscle_group`, `notes`, `recorded_at_utc`. |
| `swim_sessions` / `swim_laps` (`002`, `005`) | Yes | Yes | Already support `entry_mode = 'manual'` and `lap_count >= 0`. |

### Missing API Endpoints

| Area | Proposed Endpoints | Auth / Ownership |
|---|---|---|
| **Goals** | `GET /api/v1/goals`, `POST /api/v1/goals`, `PATCH /api/v1/goals/:id`, `DELETE /api/v1/goals/:id` | `@UseGuards(JwtAuthGuard)`, `@CurrentUser()` |
| **Analytics** | `GET /api/v1/analytics/summary?period=week|month&sportType=...`, `GET /api/v1/analytics/trends?period=week|month&count=...` *(keep `/home-summary` unchanged)* | `@UseGuards(JwtAuthGuard)`, `@CurrentUser()` |
| **Personal Records** | `GET /api/v1/records` (optional `?sportType=`) | `@UseGuards(JwtAuthGuard)`, `@CurrentUser()` |
| **Activity Splits** | Extend `GET /api/v1/activities/:id/details` (include `splits[]` & `isPersonalRecord` / `prCategories[]`) | Existing ownership check |
| **Custom Exercises** | `GET /api/v1/exercises`, `POST /api/v1/exercises`, `DELETE /api/v1/exercises/:id` | `@UseGuards(JwtAuthGuard)`, owner-scoped |
| **Completed Indoor Edits** | Enhance `PUT /api/v1/activities/:id/gym` and `PUT /api/v1/activities/:id/swimming` with `If-Match`/version bump and parent summary recompute | Existing ownership check + version conflict `409` |

*(No new PostgreSQL migration is strictly required for core `v1.0` Milestone 12 unless `personal_records` adds `longest_duration` / `highest_gym_completed_sets` / per-exercise `exercise_id` or `goals` requires client-idempotency columns like `client_goal_id`.)*

---

## 12. Mobile Architecture Assessment

- **Reuse directly:** `ScreenContainer`, `ScreenHeader`, `Card`, `Badge`, `Button`, `EmptyState`, `ErrorState`, `LoadingState`, `ConfirmDialog`, `TextField`, `Icon` (`MaterialCommunityIcons`), `tokens.ts`, `ActivityDataContext`, `PreferencesContext`, `AuthContext`, `GpsTrackingContext`, `IndoorActivityContext`.
- **New routes needed in `AppStackParamList` (`apps/mobile/src/navigation/types.ts`):** `Analytics`, `PersonalRecords` (existing: `Goals`, `ActivityDetail`, `LiveTracking`, `GymWorkout`, `SwimmingSetup`, `SwimmingSession`).
- **State management:** No new state library required — existing Context + repository pattern scales cleanly to Goals, Analytics, and PRs.
- **SQLite (`activityMigrations.ts`):** Currently at `v8`. Potential additive `v9` only for `local_goals` (if offline goal CRUD is enabled) and `local_custom_exercises` (if custom exercises are created offline). No changes to existing `v1`–`v8` migrations.
- **Charting gap:** Zero chart/SVG packages installed. Recommendation: **pure React Native `View`-based static bar/spark charts** with axis ticks, labels, and tabular numerals (`zero new native dependencies`, zero Gradle/iOS rebuild risk, instant Expo Go / dev client compatibility, 100% consistent with `#080B09`/`#39E66B` design tokens). Alternatively, add `react-native-svg` if smooth elevation/pace line paths are desired (requires native rebuild).

---

## 13. Offline-First Assessment

| Feature | Offline Read | Offline Write | Sync Strategy |
|---|---|---|---|
| **GPS Screen Lock** | N/A | N/A | Pure local UI overlay; zero network or DB impact. |
| **Quick Manual Swim** | Yes (SQLite) | Yes (SQLite) | Reuses existing `local_swim_sessions` + `sync_queue` (`create`). |
| **Custom Exercises** | Yes (SQLite) | Recommended (`local_custom_exercises`) | Sync to `exercises_catalog` before referencing in Gym upload, or continue passing `exercise_name` + `catalog_slug` (migration `005` already preserves them!). |
| **Post-Completion Gym/Swim Edit** | Yes (SQLite) | Yes (SQLite) | Requires bumping local version, queueing ordered detail re-upload, and blocking edit when `sync_status === 'conflict'`. |
| **Goals Management** | Yes (`local_goals` cache) | Decision required | Server-authoritative online CRUD + cached offline reads is simplest; offline CRUD needs `client_goal_id` + `sync_queue` extension. |
| **Analytics & PRs** | Yes (computed locally from SQLite) | N/A (read-only derived) | Server-authoritative when synced; local fallback banner when offline/pending (same proven pattern as Phase 11.5 `HomeScreen`). |
| **Splits & Detail Charts** | Yes (derived from `local_gps_points`) | N/A (read-only derived) | Local derivation matches server formula for identical results. |

---

## 14. Security Assessment

- **Authentication & Authorization:** Every new endpoint (`goals`, `analytics`, `records`, `exercises`) must apply `@UseGuards(JwtAuthGuard)` and derive ownership strictly from `@CurrentUser()`. Never accept client-supplied `userId`.
- **Cross-user isolation:** `GET /analytics/*`, `GET /goals`, `GET /records`, and `GET /exercises` must scope strictly to `user_id = $1` (plus `owner_user_id IS NULL` for starter exercises).
- **Input validation:** All DTOs must use `class-validator` with strict bounds (`target_value_si > 0`, valid `goal_type`, valid `eligible_sports`, max string lengths, valid IANA timezone via `normalizeIanaTimezone()`).
- **Anti-cheat / data integrity:** PR calculations must exclude `deleted_at_utc IS NOT NULL`, `processing_status = 'soft_flagged'`, and `is_mocked = TRUE` GPS points — **never** banning or penalizing a user on a single GPS anomaly (`CONF-07`).
- **Privacy:** Route splits/charts on non-owner views (future social work) must respect `PrivacyAccessPolicy` and never expose `raw_geom`. In M12, all endpoints are owner-only.

---

## 15. Testing Gap Analysis

| Feature | Unit Tests | API / DTO Tests | PostgreSQL Integration | SQLite Tests | Offline Tests | Physical Device (A35) |
|---|---|---|---|---|---|---|
| **GPS Screen Lock** | Lock/unlock state & back guard | N/A | N/A | N/A | Airplane mode tracking | Live outdoor walk w/ OS screen locked + touch lock (`FR-GPS-02`) |
| **Quick Manual Swim** | Validation, pace calc, `m`/`yd` conversion | Existing `syncSwimDetails` DTO | `entry_mode='manual'` & `lap_count` persistence | Create/read manual session | Save offline → reconnect sync | Manual entry + sync verification |
| **Custom Exercises** | Name normalization, duplicate check | `POST/GET/DELETE /exercises` DTO | `ux_exercises_catalog_owner_name` concurrency + isolation | `local_custom_exercises` CRUD | Create offline + log Gym set | Create custom exercise → log → sync |
| **Post-Completion Indoor Edits** | Volume/distance/pace recompute | Version check `If-Match` / `409` | Atomic replace + parent version bump | Transactional edit + queue enqueue | Block edit on conflict; offline edit → sync | Edit saved Gym & Swim → verify PG |
| **Activity Detail (Splits & Charts)** | Split math (incl. partial), empty/gap handling | `details` payload shape | `activity_splits` persistence & cascade | Derive splits from `local_gps_points` | Offline detail load | Visual check on real GPS run |
| **Goals Management** | Target/date validation, unit conversion, progress math | CRUD + `daily_steps` rejection + auth | `goals` CRUD, cross-user `404`, progress SQL | `local_goals` cache/CRUD | Offline read fallback | Create/edit/delete + progress update |
| **Basic Analytics** | Week/month bounds, DST/IANA timezone, sport breakdown | Query validation + auth | Real multi-month/sport aggregation, `soft_flagged` exclusion | Local fallback rollups | Offline banner + local data | Visual check of Week/Month charts |
| **Personal Records** | `1k/5k/10k` rolling effort, gap/mock exclusion, delete promotion | `GET /records` + auth | Recompute on edit/delete (`Q-08`), cascade safety | Local PR fallback | Offline view | Verify PR badge & list against real run |

---

## 16. Dependency Analysis

- **Fully independent (zero backend/DB deps):**
  - **GPS Screen Lock** (pure UI overlay in `LiveTrackingScreen.tsx`).
- **Reuses existing backend/sync pipeline (minimal changes):**
  - **Quick Manual Post-Swim Entry** (PG `swim_sessions.entry_mode='manual'` already exists).
  - **Activity Detail Splits** (pure GPS math + optional `activity_splits` persistence).
- **Requires shared UI/charting decision first:**
  - **Basic Analytics charts** & **Activity Detail static pace/elevation charts** (decide pure RN `View` bars vs. `react-native-svg`).
- **Requires shared contracts + new NestJS module:**
  - **Goals Management** (`goals-contracts.ts` → `GoalsModule` → `GoalsScreen`).
  - **Personal Records** (`records-contracts.ts` → PR evaluator integrated into `ActivitiesModule` sync/edit/delete hooks → `PersonalRecordsScreen` + `ActivityDetail` PR badge).
  - **Custom Exercises** (`exercises_catalog` API → SQLite `v9` → `GymWorkoutScreen`).
- **Requires sync concurrency hardening before UI:**
  - **Post-completion Gym/Swim editing** (must add optimistic version check + parent version bump to `PUT /activities/:id/gym` & `/swimming` first).

---

## 17. Recommended Implementation Sequence

Based on technical dependencies, risk, and fastest user value:

1. **Phase 12.1 — GPS Screen Lock & Outdoor Field Verification** *(lowest risk, independent, resolves M11 `FR-GPS-02` debt)*
2. **Phase 12.2 — Quick Manual Swim & Custom Gym Exercises** *(reuses existing indoor schema; unlocks complete indoor logging)*
3. **Phase 12.3 — Post-Completion Gym & Swimming Editing** *(adds version-safe detail replace on API + transactional mobile editor; depends on 12.2 exercise catalog)*
4. **Phase 12.4 — Activity Splits, PR Engine & Activity Detail Charts** *(pure GPS calculation + server PR evaluator w/ delete recompute + static labeled charts + `ActivityDetail` PR badge)*
5. **Phase 12.5 — Goals Management (CRUD + Progress Rollups)** *(new `GoalsModule` + shared contracts + `GoalsScreen` + `HomeScreen` summary hook; excludes `daily_steps`)*
6. **Phase 12.6 — Basic Fitness Analytics (`Week`/`Month` Trends & Screen)** *(extends `AnalyticsModule` + `AnalyticsScreen` + static labeled charts + `HomeScreen` teaser)*
7. **Phase 12.7 — Final Verification, Regression Audit & Galaxy A35 QA** *(mirrors M11 Phase 11.6 closure discipline)*

---

## 18. Acceptance Criteria (Summary by Feature)

### Existing vs. Required vs. New vs. Deferred

| Feature | Existing | Required Improvement | New Functionality | Deferred |
|---|---|---|---|---|
| **Goals** | PG `goals`, partial `GoalsRepository`, shell `GoalsScreen` | Expand `GoalsRepository` | `GoalsModule` CRUD/progress API, `goals-contracts.ts`, SQLite cache, modal UI | `daily_steps` (`v1.1`), onboarding step (if scoped out) |
| **Analytics** | `GET /analytics/home-summary`, `homeRollups.ts` | Align `moving_seconds` vs `duration_seconds` note | `Month`/trend/sport breakdown API, `AnalyticsScreen`, static labeled charts | Interactive tooltips, `Year` view, `Performance score` (`v1.1`/`P2`) |
| **PRs** | PG `personal_records`, `performanceFoundation.ts` | Align categories with DB `CHECK` constraint | Server PR calculator (`1k/5k/10k`/longest/swim), delete recompute, `GET /records`, `PersonalRecordsScreen` | Gym per-exercise max/1RM (`v1.1`), segment PRs (`P2`) |
| **Activity Detail** | Rich sport KPIs, GPS quality, Gym/Swim breakdowns | Add PR badge + `est.` calories label (only when valid) | `km`/`mi` splits list (incl. partial), static labeled pace/elevation charts | Live interactive map (`v2`), GPX export (`v1.1`) |
| **Gym & Swim** | Live Gym sets, live Swim laps, offline sync | Version-check `PUT /gym` & `/swimming` | Custom exercises (`exercises_catalog`), quick manual swim entry, post-completion detail editors | Templates, stroke tags (`v1.1`), BLE HR (`P2`) |
| **GPS Screen Lock** | Background task, permissions, ConfirmDialog, BackHandler | Respect lock state in `BackHandler` | In-app touch `Screen Lock` overlay + hold-to-unlock | Auto-pause, audio lap cues (`v1.1`) |

Every feature's **measurable completion criteria** require:
- Passing unit, DTO/API, PostgreSQL integration, SQLite, and offline tests.
- Strict `@UseGuards(JwtAuthGuard)` + `@CurrentUser()` ownership enforcement (cross-user `404`).
- Zero fabrication of missing GPS splits, PRs, or calories.
- Clean `pnpm lint`, `pnpm build`, `pnpm typecheck`, `pnpm test`, and `test:integration`.
- Samsung Galaxy A35 (`RZCXA031K1X`) verification for UI and GPS Screen Lock flows.

---

## 19. Known Risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Chart library native rebuild risk** (`react-native-svg` vs RN `View` bars) | Medium | Prefer pure RN `View`-based static bar/profile charts (zero native deps, matches `CONF-17` static charts) unless curved lines are explicitly required. |
| **`personal_records` schema mismatch** (`gym_exercise_max`, `longest_duration`, `highest_gym_completed_sets`) | Medium | Lock `v1.0` PR categories to existing DB `CHECK` values (zero migration) or approve a single additive migration `008` up front. |
| **Silent overwrite on completed Gym/Swim edits** | High | Enforce `If-Match`/parent `version` check and atomic parent version increment inside `PUT /activities/:id/gym` and `/swimming`; block edit while activity has unresolved sync conflict. |
| **Inaccurate `1k/5k/10k` PRs from noisy GPS points** | Medium | Require contiguous `segment_index`, `!gap_after`, `!is_mocked`, `processing_status <> 'soft_flagged'`, and monotonic timestamps; never compute PRs from summary averages alone. |
| **Offline Goals conflict complexity** | Medium | Recommend server-authoritative online CRUD with cached offline reads first (avoid premature dual-write conflict engine for goals). |
| **Missing `37-step roadmap` file in repo** | Low | Reference `FINAL_PRODUCT_BASELINE.md` and `MVP_SCOPE.md` as authoritative baseline; ask owner if an external roadmap file adds constraints. |
| **Unverified background GPS field walk (`FR-GPS-02`)** | Medium | Verify live outdoor walk with screen locked during Phase 12.1 on Galaxy A35. |

---

## 20. Deferred Requirements (Out of Scope for Milestone 12)

- Social feed, comments, reactions, friends/following, Report/Block moderation.
- Challenges & leaderboards.
- Persistent server-side `notifications` table & FCM/APNs push.
- `Q-17` legal URLs publication & `Q-13` avatar CDN selection.
- `Apple Health` / `Health Connect` step sync & `daily_steps` goals (`v1.1`).
- Interactive tooltip/zoom charts, `Year` analytics, `Performance score · Experimental` (`v1.1`).
- Gym workout templates, Swim stroke tags, auto-pause, audio lap cues (`v1.1`).
- Live route maps & route navigation (`v2`).
- AI coaching & wearable/BLE integrations (`Phase 2+`).

---

## 21. Implementation Readiness Decision

**Decision:** **READY WITH DOCUMENTED RISKS**

All six proposed Milestone 12 areas are well-supported by the existing architecture, migrations `001`–`007`, and SQLite `v8` foundation. **Zero code blockers exist**, and implementation should begin at **Phase 12.1** only after explicit approval of three lightweight decisions:

1. **Chart rendering approach:** Pure RN `View`-based static charts (zero native deps, recommended) vs. installing `react-native-svg` (native rebuild).
2. **`personal_records` scope:** Stick strictly to existing DB `CHECK` categories (`best_1k`, `best_5k`, `best_10k`, `longest_distance`, `best_avg_pace`, `highest_elevation_gain`, `longest_swim` — zero migration) vs. additive migration `008` for `longest_duration` / per-exercise Gym PRs.
3. **Goals offline write mode:** Online CRUD + SQLite read cache (recommended, minimal complexity) vs. full offline mutation queue (`client_goal_id` + `sync_queue` extension).

*Milestone 12.0 is complete. Stopping before Phase 12.1 pending explicit approval.*
