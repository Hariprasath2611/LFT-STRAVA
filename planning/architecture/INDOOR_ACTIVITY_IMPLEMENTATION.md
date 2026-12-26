# LFT-STRAVA — Indoor Activity Engines Reference (Milestone 07)

> **Status:** Implemented locally on `main` (Gym + Swimming manual recording, SQLite migration `v4`, recovery, and UI integrated; physical-device verification pending).  
> **Zero GPS Guarantee:** `IndoorManualEngine` has **zero** imports from `expo-location`, `expo-task-manager`, or location adapters.

---

## 1. Architecture Summary

- **Starter Exercise Catalog:** [exerciseCatalog.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/exerciseCatalog.ts) — extensible local catalog grouped across all 7 categories (`Chest`, `Back`, `Shoulders`, `Arms`, `Legs`, `Core`, `Full body`).
- **Gym Domain & Timestamp Rest Timer:** [gymDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/gymDomain.ts) — set validation (positive integer reps on completed sets, finite non-negative weights, explicit `kg`/`lb`, bodyweight support), exercise reordering, completed-only summary totals, and UTC `endsAtUtcMs` rest timer surviving app suspension/restart.
- **Swimming Domain:** [swimmingDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/swimmingDomain.ts) — explicit pool length selection (`25 m`, `50 m`, `25 yd`, `50 yd`, or custom `5–100`), accurate yard→meter conversion (`0.9144`), lap count × pool length distance, average lap duration, and average pace per `100 m` / `100 yd`.
- **Engine:** [indoorManualEngine.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/indoorManualEngine.ts) — implements `IndoorManualActivityEngine` reusing `LocalActivityRepository`, `LocalIndoorRepository`, `ElapsedSessionClock`, and `sync_queue`.
- **UI & Context:** [IndoorActivityContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/IndoorActivityContext.tsx), `GymSetupScreen`, `GymWorkoutScreen`, `SwimmingSetupScreen`, `SwimmingSessionScreen`.

---

## 2. SQLite Migration `v4` (`004_indoor_workout_tables`)

Migrations `v1`–`v3` remain untouched. Migration `v4` adds:
- `local_gym_exercises` (`session_uuid`, `activity_id FK`, `exercise_catalog_id`, `exercise_name`, `category`, `exercise_order`, `rest_seconds`, `notes`).
- `local_gym_sets` (`exercise_row_id FK CASCADE`, `session_uuid`, `activity_id FK`, `set_order`, `reps`, `weight_kg`, `weight_unit`, `is_bodyweight`, `completed`, `notes`, `recorded_at_utc`).
- `local_swim_sessions` (`session_uuid PK`, `activity_id FK`, `pool_length_value`, `pool_length_unit`, `pool_length_meters`, `entry_mode`).
- `local_swim_laps` (`id PK`, `session_uuid`, `activity_id FK`, `lap_number`, `lap_duration_seconds`, `recorded_at_utc`).

None of these tables cascade-delete from `local_active_session`, ensuring completed workouts survive active-session cleanup. Existing `local_indoor_drafts` persists timestamp-based rest-timer state across restarts.

---

## 3. Runtime Verification Status

- **Automated tests:** Real Node 24 `node:sqlite` (including disk close/reopen restart recovery) and deterministic unit tests.
- **Android / iOS physical-device testing:** Outstanding (no device attached / Windows host).
