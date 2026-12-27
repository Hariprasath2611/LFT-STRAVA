# LFT-STRAVA — Activity Details & Performance Foundation (Milestone 08)

> **Status:** Implemented locally on `main` across all six Hybrid MVP activity types (`running`, `walking`, `cycling`, `hiking`, `gym`, `swimming`).  
> **Database Impact:** **No new SQLite or PostgreSQL migration required.** Existing SQLite migrations `v1`–`v4` already persist `local_activities`, `local_gps_points`, `local_gym_exercises`, `local_gym_sets`, `local_swim_sessions`, and `local_swim_laps` keyed permanently by `activity_id` (without cascade deletion from `local_active_session`).

---

## 1. Architecture Summary

- **Centralized Formatters:** [activityFormatters.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/activityFormatters.ts) — shared duration, distance (`km`/`mi`), speed (`km/h`/`mph`), elevation (`m`/`ft`), outdoor pace, visibility, sync status, and timezone-aware date/time formatting. Invalid, missing, or negative values render honestly as `—`.
- **Performance & PR Foundation:** [performanceFoundation.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/performanceFoundation.ts) — conservative elevation loss hysteresis (`computeElevationLossMeters`), contiguous-segment moving duration (`computeMovingDurationFromGpsPoints`), per-sport summary aggregation, and strictly isolated personal record candidates (`evaluatePersonalRecordCandidates`).
- **Detail View-Model Builder:** [activityDetailsDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/activityDetailsDomain.ts) — builds discriminated `OutdoorActivityDetailData`, `GymActivityDetailData`, and `SwimActivityDetailData` records strictly from persisted rows. Zero domain math lives in React components.
- **Ownership-Scoped SQLite Loader:** [localActivityDetailRepository.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/localActivityDetailRepository.ts) — `LocalActivityDetailRepository.loadActivityDetail(userId, activityId)` and `loadPersonalRecordCandidates(userId)` read directly from `LocalActivityRepository`, `LocalGpsPointRepository`, and `LocalIndoorRepository` (exposed via [ActivityDataContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/ActivityDataContext.tsx)).
- **Presentation & Navigation:**
  - [ActivityDetailSections.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/components/ActivityDetailSections.tsx) — `OutdoorDetailSection`, `GymDetailSection`, and `SwimmingDetailSection`.
  - [ActivityDetailScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityDetailScreen.tsx) — loads persisted details by `activityId` only (never transient route params), handling loading, error/retry, and missing/deleted empty states.
  - [ActivityHistoryScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityHistoryScreen.tsx) — tappable cards open `ActivityDetail` with honest sport summaries, chevron disclosure, and sync badges.
  - [RootNavigator.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/RootNavigator.tsx), [types.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/types.ts), [navigationGuards.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/navigationGuards.ts) — `ActivityDetail` registered as the 13th protected stack route.

---

## 2. Sport-Specific Detail Guarantees

| Category | Sports | Persisted Metrics Displayed | Explicit Safeguards |
|---|---|---|---|
| **Outdoor GPS** | Running, Walking, Cycling, Hiking | Distance, total time, moving time, avg speed, avg pace (run/walk/hike only), elevation gain/loss, GPS quality & accepted/rejected counts, avg horizontal accuracy, notes, visibility, sync status | No map SDK introduced (`ADR-009` pending). Never draws fabricated routes; displays honest unavailable state when `< 2` accepted points exist. Elevation loss requires `>= 2` valid altitude readings. |
| **Gym** | Gym | Duration, exercise count, completed sets, completed reps, total volume (`kg`), ordered exercises & sets with category, notes, bodyweight flag, completion badge | Preserves original `exerciseOrder`, `setOrder`, and user-selected `weightUnit` (`kg`/`lb`). Incomplete sets are visibly marked and excluded from volume totals. |
| **Swimming** | Swimming | Pool length & original unit (`m`/`yd`), completed laps, total distance, duration, avg lap duration, avg pace (`/100m` or `/100yd`), ordered lap breakdown | Preserves original `poolLengthValue` and `poolLengthUnit`. No automatic lap/stroke detection or open-water GPS. |

---

## 3. Basic v1.0 Personal Record Rules

- Derived strictly from **completed, non-deleted** activities (`status === 'completed' && deletedAtUtc === null`).
- Discarded, in-progress, paused, and soft-deleted activities are excluded.
- Returns an empty list when no eligible history exists — never fabricates baseline PRs.
- Sports are never compared against each other:
  - Outdoor GPS: `longest_distance` (`>= 100 m`), `longest_duration` (`>= 60 s`).
  - Hiking additionally tracks `highest_elevation_gain` (`> 0 m`).
  - Swimming: `longest_swim` (`> 0 m`), `longest_duration` (`>= 60 s`).
  - Gym: `highest_gym_completed_sets` (`> 0 sets`), `longest_duration` (`>= 60 s`).

---

## 4. Security, Ownership & Explicit Exclusions

- **Ownership isolation:** `loadActivityDetail(userId, activityId)` filters strictly by `user_id` and `deleted_at_utc IS NULL`, returning `null` for unauthorized, soft-deleted, or discarded rows.
- **No premature scope:** Excludes interactive charts, AI coaching, performance score, advanced leaderboards, HealthKit/Health Connect sync, wearable integrations, automatic swim lap detection, route navigation, social feed redesign, full HTTP sync worker, and mapping vendor selection.

---

## 5. Runtime Verification Status

- **Automated tests:** Real Node 24 `node:sqlite` repository tests (including disk close/reopen persistence), domain/formatter/PR unit tests, navigation guard checks, and UI contract checks.
- **Android / iOS physical-device testing:** Pending (verified via TypeScript, ESLint, Jest, and Expo config/export checks on Windows host).
