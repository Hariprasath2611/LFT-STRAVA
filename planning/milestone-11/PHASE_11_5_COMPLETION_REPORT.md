# LFT-STRAVA — Milestone 11, Phase 11.5
## Home Dashboard Rollups & Activity History Search — Completion Report

> **Status:** **COMPLETE (Automated & Live PostgreSQL/PostGIS Gates PASS — Physical-Device QA Pending)**  
> **Branch:** `main` (local commits only; **not pushed**)  
> **Scope Basis:** [PHASE_11_0_IMPLEMENTATION_READINESS.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/PHASE_11_0_IMPLEMENTATION_READINESS.md) — **zero Phase 11.6+ features started**.

---

## 1. Executive Summary

Phase 11.5 replaces hardcoded Home Dashboard values (`0.0` weekly distance, `—` active time, all-time workout count) with real Monday-start weekly rollups across all six approved sports (`running`, `walking`, `cycling`, `hiking`, `gym`, `swimming`), adds a **Latest workout** card opening `ActivityDetailScreen`, renders the **Notifications bell** with truthful actionable badge counts, and adds **Activity History search, date-range filtering, and sorting** across both the backend API (`GET /api/v1/activities`) and offline-first SQLite repository (`LocalActivityRepository`). **Zero new PostgreSQL or SQLite migrations were required.**

---

## 2. Initial Repository State

- Branch: `main`
- Starting HEAD: `69132e3` (`feat: add PrivacyScreen component for managing user privacy settings`, following `5782a87` single-flight SQLite transaction fix and `c3445dd` Phase 11.4 live PostGIS report).
- Working tree: clean prior to Phase 11.5 changes.

---

## 3. Existing Architecture Reused

- **PostgreSQL `activities` table (`002`)** with existing indexes `ix_activities_user_started` and `ix_activities_user_sport_started` and uniqueness constraint `ux_activities_user_client_id`.
- **`ActivitiesRepository`**, **`UsersRepository`**, **`AuthApiClient`**, **`ActivityDataContext`**, **`PreferencesContext`**, and **`LocalActivityRepository`**.
- **Existing `NotificationsScreen.tsx`** (truthful local sync/conflict inbox — no backend `notifications` table exists yet; see Section 7 & 18).
- **Existing `#080B09` / `#39E66B` design tokens** and bundled hero runner silhouette on `HomeScreen.tsx`.

---

## 4. Weekly Distance Implementation

- **Shared contract:** [analytics-contracts.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/analytics-contracts.ts) (`HomeSummaryResponse`, `HomeSportBreakdownItem`).
- **Server-side aggregation (`GET /api/v1/analytics/home-summary`):** single parameterized PostgreSQL `GROUP BY sport_type` query over `activities WHERE user_id = $1 AND deleted_at_utc IS NULL AND processing_status <> 'soft_flagged' AND started_at_utc >= $2 AND started_at_utc < $3`.
  - Excludes **`gym`** sessions from `weeklyDistanceMeters` (`CASE WHEN sport_type <> 'gym' THEN distance_meters ELSE 0 END`).
  - Unique `(user_id, client_activity_id)` + PK `id` guarantees zero duplicate counting.
  - Supports Monday-start IANA timezone week bounds via PostgreSQL `date_trunc('week', NOW() AT TIME ZONE $1)` or validated explicit `weekStartUtc`/`weekEndUtc` (max 8-day window).
- **Mobile offline-first helper:** `computeHomeDashboardRollups()` in [homeRollups.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/home/homeRollups.ts) mirrors the exact same Monday-start local-week rules, deduplicating by `clientActivityId`, excluding deleted/in-progress rows, excluding `gym` from distance, and converting cleanly via `km`/`mi` preference.

---

## 5. Weekly Active-Time Implementation

- **Canonical source field:** PostgreSQL **`moving_seconds`** (never substitutes `elapsed_seconds`) and mobile SQLite **`duration_seconds`** (stored workout active duration).
- Zero-activity weeks return `0` on the API and display `'—'` via `formatActiveTimeCompact(0)`.
- Formatting: `'45s'`, `'45m'`, `'1h 25m'`, `'2h'` (tabular numerals).
- Excludes deleted and `soft_flagged` rows; strictly scoped to `user_id`.

---

## 6. Latest Workout Implementation

- Backend `ActivitiesRepository.findLatestForUser(userId)` fetches the single most recent active, non-deleted, non-soft-flagged activity (`ORDER BY started_at_utc DESC, id DESC LIMIT 1`).
- Mobile `HomeScreen.tsx` renders a compact **Latest workout** card between `Start activity` and `Overview` showing sport icon, sport label, title (or sport fallback), local timestamp, duration, and distance (omitted for `gym`).
- Hidden cleanly when the user has no completed workout history.
- Tapping opens `ActivityDetailScreen` directly when present locally (wired via `onOpenActivityDetail` in [RootNavigator.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/RootNavigator.tsx)), otherwise falls back to `ActivityHistoryScreen`.

---

## 7. Notifications Integration

- Added a compact **Notifications bell button** (`home-notifications-btn`) next to the Settings gear in [HomeScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/home/screens/HomeScreen.tsx), connected to the existing `onOpenNotifications` prop.
- Displays a truthful actionable badge count computed by `getNotificationBadgeCount()`: `unresolvedConflictCount + (ordinaryPendingCount > 0 ? 1 : 0)` — matching the cards rendered on `NotificationsScreen.tsx`.
- Zero aggressive polling added; no unrelated push notification system built.
- **Note on backend inbox:** No `notifications` database table or server inbox API exists in the current schema (`NotificationsModule` remains a placeholder); documented honestly in Section 18.

---

## 8. Activity History Search & Filtering

- **Backend `GET /api/v1/activities`:**
  - Extended [activity-mutation.dto.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/activities/dto/activity-mutation.dto.ts) with `search` (max 100 chars), `fromDateUtc`, `toDateUtc`, and `sortOrder` (`'asc' | 'desc'`).
  - Extended [activities.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/activities.repository.ts) with escaped parameterized `ILIKE` matching on `title` OR `notes` (wildcards `\`, `%`, `_` escaped), date bounds, and deterministic keyset cursor pagination supporting both `asc` and `desc`.
  - Validated date range order (`toDateUtc >= fromDateUtc`) in [activity-sync.service.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/activities/services/activity-sync.service.ts).
- **Mobile [ActivityHistoryScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityHistoryScreen.tsx) & [localActivityRepository.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/localActivityRepository.ts):**
  - Added search bar (`title` / `notes`, clear button, `testID="history-search-input"`).
  - Preserved all 6 sport filter chips (`All`, `Conflicts`, `Running`, `Walking`, `Cycling`, `Hiking`, `Gym`, `Swimming`).
  - Added date-range filter chips (`All time`, `This week`, `30 days`) and sort toggle (`Newest` / `Oldest`).
  - Escaped parameterized `LIKE` matching in SQLite with `ORDER BY started_at_utc ASC|DESC, id ASC|DESC`.
  - Empty filtered results show `"No matching workouts"` with a `"Clear filters"` action.

---

## 9. API & Database Changes

- **New endpoint:** `GET /api/v1/analytics/home-summary` (`JwtAuthGuard`, `Cache-Control: no-store`).
- **Extended endpoint:** `GET /api/v1/activities` (`search`, `fromDateUtc`, `toDateUtc`, `sortOrder`).
- **Database migrations:** **Zero** new PostgreSQL or SQLite migrations. All queries reuse existing indexes and tables.

---

## 10. Offline Behaviour

- `HomeScreen` renders instant local weekly rollups from SQLite `activities` whenever offline or when pending local uploads / open conflicts exist (`useServerRollups` only activates when online with zero pending/conflicted items).
- When `GET /api/v1/analytics/home-summary` fails online, a subtle hint (`Showing local workout totals.`) appears without hiding workouts or faking server sync.
- `ActivityHistoryScreen` queries local SQLite offline-first and retains its truthful offline sync status badge (`Saved on this device until you reconnect.`).

---

## 11. Security & Ownership Checks

- `GET /api/v1/analytics/home-summary` and `GET /api/v1/activities` strictly derive `user_id` from verified Firebase Auth mapping (`@CurrentUser()`). Client-supplied user IDs are never accepted.
- Search strings escape SQL wildcard characters (`\`, `%`, `_`) and bind strictly as parameters in both PostgreSQL and SQLite.
- `limit` remains strictly bounded (`MAX_PAGE_SIZE` on server, `200` on SQLite).
- Deleted and `soft_flagged` rows are excluded from dashboard rollups and latest workout lookups.
- `Cache-Control: no-store` set on `/analytics/home-summary`.

---

## 12. Files Created & Modified

**Created:**
- `packages/shared/src/analytics-contracts.ts`
- `apps/api/src/modules/analytics/dto/analytics.dto.ts`
- `apps/api/src/modules/analytics/analytics.service.ts`
- `apps/api/src/modules/analytics/analytics.controller.ts`
- `apps/api/test/analytics.unit.spec.ts`
- `apps/api/test/analytics.integration.spec.ts`
- `apps/mobile/src/services/api/analyticsApi.ts`
- `apps/mobile/src/features/home/homeRollups.ts`
- `apps/mobile/test/homeAndHistory.spec.ts`
- `planning/milestone-11/PHASE_11_5_COMPLETION_REPORT.md`

**Modified:**
- `packages/shared/src/index.ts`
- `packages/shared/src/activity-contracts.ts`
- `apps/api/src/modules/analytics/analytics.module.ts`
- `apps/api/src/database/repositories/activities.repository.ts`
- `apps/api/src/modules/activities/dto/activity-mutation.dto.ts`
- `apps/api/src/modules/activities/services/activity-sync.service.ts`
- `apps/mobile/src/services/storage/localActivityRepository.ts`
- `apps/mobile/src/features/home/screens/HomeScreen.tsx`
- `apps/mobile/src/features/activity/screens/ActivityHistoryScreen.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`

---

## 13. Automated Unit Test Results

| Command | Suites | Passed | Failed | Exit Code |
|---|---:|---:|---:|---:|
| `pnpm --filter @lft-strava/shared test` | 3 | 17 | 0 | `0` |
| `pnpm --filter @lft-strava/api test` *(incl. `analytics.unit.spec.ts` 5/5)* | 10 | 64 | 0 | `0` |
| `pnpm --filter @lft-strava/worker test` | 1 | 3 | 0 | `0` |
| `pnpm --filter @lft-strava/mobile` Jest *(incl. `homeAndHistory.spec.ts` 4/4)* | 29 | 139 | 0 | `0` |
| **Total `pnpm test`** | **43** | **223** | **0** | **`0`** |

---

## 14. Build, Typecheck & Lint Results

- `pnpm build` (`shared`, `api`, `worker`): **PASS** (exit code `0`) *(fixed 3 relative import paths in `analytics.service.ts` on first pass)*
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`): **PASS** (exit code `0`)
- `pnpm lint`: **PASS** (exit code `0`)

---

## 15. Live PostgreSQL Integration Results

- **Command:** `pnpm --filter @lft-strava/api test:integration`
- **Exit Code:** `0` (`12.63 s`)
- **Suites:** `8 passed, 8 total` *(incl. `analytics.integration.spec.ts`)*
- **Tests:** `27 passed, 27 total` (`0 failed, 0 skipped`)
- Verified live: empty week, mixed 6-sport totals, `gym` `0 m` distance exclusion, strict `moving_seconds` vs `elapsed_seconds`, Monday/Sunday boundary precision, deleted & `soft_flagged` exclusions, cross-user isolation, literal `%` wildcard escaping, title/notes `ILIKE`, date range filtering, and ascending cursor pagination.

---

## 16. Git Commits (`main`, Not Pushed)

- `5dcee4b` — `feat(shared): add analytics home-summary and history search contracts`
- `021d281` — `feat(api-analytics): implement home-summary rollups and activity history search`
- `3163ce3` — `feat(mobile-home-history): wire weekly rollups, latest workout, bell badge, and history search`
- `8665d78` — `test(m11-5): add unit, SQLite, and live PostgreSQL analytics/history tests`
- *(Followed by the commit adding this report.)*

---

## 17. Physical-Device QA Checklist (Pending)

- [ ] Verify Home hero card shows real Monday-start weekly distance (`km`/`mi`) and workout count.
- [ ] Verify `Active time` shows real compact duration (and `'—'` on an empty week).
- [ ] Verify `Gym` workout increases `Workouts` and `Active time` without inflating weekly distance.
- [ ] Tap the **Latest workout** card and confirm navigation to `ActivityDetailScreen`.
- [ ] Verify **Notifications bell** appears beside Settings gear, displays truthful badge count when conflicts/pending uploads exist, and opens `NotificationsScreen`.
- [ ] Test **Activity History** search (`title` and `notes`), sport chips, `This week` / `30 days` / `All time`, `Newest` / `Oldest`, clear button, and empty-search `"Clear filters"`.
- [ ] Test offline Home & History behaviour and pull-to-refresh after reconnecting.

---

## 18. Remaining Limitations

- **Server-side Notifications Inbox:** No persistent `notifications` DB table or server unread-count API exists yet; the Home bell truthfully surfaces local actionable sync/conflict counts matching `NotificationsScreen`.
- **SQLite History Limit:** `ActivityHistoryScreen` loads up to 50 local matching items per query (bounded safely); full infinite-scroll cursor pagination in mobile UI can be added when local archives grow beyond 50 items.
- **Physical-device QA** for Phase 11.5 remains pending.

**Stopping after Phase 11.5 as instructed. Awaiting explicit approval before starting Phase 11.6.**
