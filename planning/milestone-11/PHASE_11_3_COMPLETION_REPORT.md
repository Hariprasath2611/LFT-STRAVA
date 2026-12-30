# LFT-STRAVA — Milestone 11, Phase 11.3
## Persistent Preferences & Offline Synchronization — Completion Report

> **Status:** **COMPLETE (Automated & Live PostgreSQL Gates PASS — Physical-Device Walkthrough Pending)**  
> **Branch:** `main` (local commits only; **not pushed**)  
> **Scope Basis:** [PHASE_11_0_IMPLEMENTATION_READINESS.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/PHASE_11_0_IMPLEMENTATION_READINESS.md) — **zero Phase 11.4+ features started**.

---

## 1. Executive Summary

Phase 11.3 converts `PreferencesContext` from ephemeral in-memory state into a durable, user-scoped, offline-first preference system backed by **SQLite migration v8 (`local_preferences`)** and **PostgreSQL `user_preferences`** (reusing existing table `001_identity_profiles_privacy.up.sql` with **zero new PostgreSQL migrations**). It also wires the `kg`/`lb` Gym mass unit toggle across `SettingsScreen`, `GymWorkoutScreen`, and `ActivityDetailSections`, fixes the existing `lb` set-editor drift bug, refines `LBS_PER_KG`, and adds an honest in-app `LegalInfoScreen` fallback for pending `Q-17` Terms/Privacy URLs.

---

## 2. Shared Contracts & Unit Precision

- Updated `LBS_PER_KG` in [units.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/units.ts) from `2.2046226218` to `2.20462262185`.
- Created [preferences-contracts.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/preferences-contracts.ts) (exported from [index.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/index.ts)):
  - `DISTANCE_UNITS`, `ELEVATION_UNITS`, `MASS_UNITS`, `PREFERENCES_LIMITS`
  - `UserPreferencesValues`, `PreferencesResponse`, `UpdatePreferencesRequest`
  - `DEFAULT_USER_PREFERENCES` (`km`, `m`, `kg`, `reduceMotion: false`, `notificationsEnabled: true`, `timezone: 'UTC'`)
- Intentionally excludes privacy fields (`hideRouteStartEnd`, `maskRadiusM`), which belong to **Phase 11.4 (Privacy API)**.

---

## 3. Backend Preferences API (`zero` New PostgreSQL Migration)

Reused existing PostgreSQL table `user_preferences` (`001_identity_profiles_privacy.up.sql`) and existing `ProfilesModule`:
- **`GET /api/v1/profiles/me/preferences`** (`JwtAuthGuard`, `Cache-Control: no-store`): derives `user_id` strictly from verified Firebase Auth identity mapping, safely creates default row if absent, returns canonical camelCase `PreferencesResponse` with `updatedAtUtc`.
- **`PATCH /api/v1/profiles/me/preferences`** (`JwtAuthGuard`, `Cache-Control: no-store`): validates `UpdatePreferencesDto` ([preferences.dto.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/profiles/dto/preferences.dto.ts)), rejects empty patches or blank timezones (`400`), performs atomic partial upsert via `COALESCE` so omitted fields preserve existing values or default cleanly on insert, and returns canonical server row with updated `updated_at`.
- Extended `UsersRepository` ([users.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/users.repository.ts)) with `UserPreferencesRecord`, `getPreferences()`, `getOrCreateDefaultPreferences()`, and extended `upsertPreferences()` to persist `reduce_motion` and `notifications_enabled`.

---

## 4. SQLite v8 Migration & Local Repository

- Appended additive **version 8 (`008_local_preferences`)** to [activityMigrations.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/migrations/activityMigrations.ts) without modifying migrations `v1`–`v7`.
  - Columns: `user_id` (PK), `distance_unit`, `elevation_unit`, `gym_mass_unit`, `reduce_motion`, `notifications_enabled`, `timezone`, `hide_route_start_end`, `mask_radius_m`, `dirty`, `updated_at_utc`, `last_synced_at_utc`, with `CHECK` constraints and partial index `ix_local_preferences_dirty`.
- Updated `purgeUserLocalData()` in [localAccountCleanup.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/localAccountCleanup.ts) to delete strictly `local_preferences WHERE user_id = ?` and report `preferencesDeleted`.
- Created [localPreferencesRepository.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/localPreferencesRepository.ts):
  - `get(userId)`
  - `saveLocalUpdate(userId, patch, nowUtc)` — transactionally skips writes when unchanged; marks `dirty = 1` and bumps `updated_at_utc` only when a backend-synced field changes.
  - `applyRemoteSnapshot(userId, remote, syncedAtUtc)` — stores authoritative server row while preserving local-only privacy fields (`hideRouteStartEnd`, `maskRadiusM`).
  - `markSyncedIfUnchanged(userId, pushedUpdatedAtUtc, serverUpdatedAtUtc, syncedAtUtc)` — conditional update preventing mid-flight local edits from being clobbered.

---

## 5. Offline-First Synchronization & Conflict Handling

- Created [preferencesApi.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/api/preferencesApi.ts) composing shared `AuthApiClient.authenticatedRequest()`.
- Created [preferencesSync.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/preferencesSync.ts) (`syncUserPreferences()`), completely independent of the activity sync queue and without any extra background framework:
  - **Missing or clean local row:** pulls remote snapshot (`pulled`), or skips write when identical (`in_sync`).
  - **Offline / API failure (`GET` or `PATCH`):** leaves local row intact and `dirty` unchanged (`offline_error`).
  - **Dirty local row + `local.updatedAtUtc >= remote.updatedAtUtc` (or unparseable timestamp):** never overwrites dirty local preference with an older server response; pushes local `PATCH` to backend.
  - **Dirty local row + strictly newer `remote.updatedAtUtc > local.updatedAtUtc`:** resolves deterministically to server snapshot (`resolved_server_newer`).
  - **Mid-flight edit during `PATCH`:** conditional `markSyncedIfUnchanged()` returns `false`, leaving `dirty = 1` and preserving the newer local value (`kept_midflight_edit`).

---

## 6. Persistent `PreferencesContext` & Provider Order

- Moved `<PreferencesProvider>` **inside** `<AuthProvider>` in [App.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/app/App.tsx) so preferences access verified `internalUserId`, `identityStatus`, and `getApiClient`.
- Rewrote [PreferencesContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/preferences/PreferencesContext.tsx) to:
  - Fall back cleanly to defaults when signed out (never reading/writing another user's SQLite row).
  - Load persisted user-scoped preferences on verified sign-in and trigger a single-flight sync pass (with `pendingResyncRef` follow-up for rapid consecutive toggles).
  - Guard stale async completions via `activeUserIdRef`.
  - Retry dirty preferences on `AppState` transition back to `'active'`.
  - Persist edits immediately to SQLite while keeping UI responsive.
  - Preserve all existing public props and add `elevationUnit`, `gymMassUnit`, `setElevationUnit`, `setGymMassUnit`, `isLoading`, `isSyncing`, `isDirty`, `error`, and `syncNow`.

---

## 7. Gym `kg`/`lb` Toggle & Cumulative-Drift Fix

- Added `Gym weights in kg` `ToggleRow` in [SettingsScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/SettingsScreen.tsx) wired to `gymMassUnit` / `setGymMassUnit`.
- Added `formatWeightInputValue()` in [gymDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/gymDomain.ts) to convert canonical stored `weightKg` to the editor's active unit.
- Updated [GymWorkoutScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/indoor/screens/GymWorkoutScreen.tsx):
  - Displays total volume and set weights in `gymMassUnit` without mutating stored `weightKg`.
  - Defaults new-set editor unit to `gymMassUnit`.
  - **Fixed edit-mode unit mismatch bug:** previously `openEditSet()` put raw `set.weightKg` into `weightInput` alongside `set.weightUnit` (corrupting `lb` sets on re-save); it now converts `set.weightKg` to `gymMassUnit` via `formatWeightInputValue()`.
- Updated [ActivityDetailSections.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/components/ActivityDetailSections.tsx) and [ActivityDetailScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityDetailScreen.tsx) to format Gym total volume and set weights with `gymMassUnit`.

---

## 8. Terms of Service & Privacy Policy Links (`Q-17`)

- Verified via repository-wide search that **no approved Terms of Service or Privacy Policy URLs exist** in the repository (`Q-17` pending legal sign-off).
- Added **Terms of Service** and **Privacy Policy** rows under a `Legal` section in [SettingsScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/SettingsScreen.tsx), routing to [LegalInfoScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/LegalInfoScreen.tsx) (wired in [types.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/types.ts) and [RootNavigator.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/RootNavigator.tsx)).
- No external URLs or legal policy text were invented; the screen honestly states both links await final legal publication (`Q-17`).

---

## 9. Scope & Out-of-Scope Boundaries

Explicitly **not** modified or started:
- Privacy API (`GET/PATCH /privacy/settings`, `privacy_settings`, PostGIS route masking) — reserved for **Phase 11.4**.
- Home dashboard rollups, History search/filtering, Community feed, Friends, Challenges, Achievements, Notifications inbox, Explore, live maps, or v1.1/v2 features.
- Existing PostgreSQL migrations `001`–`007` and SQLite migrations `v1`–`v7` were **never modified**.

---

## 10. Files Created & Modified

**Created:**
- `packages/shared/src/preferences-contracts.ts`
- `apps/api/src/modules/profiles/dto/preferences.dto.ts`
- `apps/api/test/preferences.unit.spec.ts`
- `apps/api/test/preferences.integration.spec.ts`
- `apps/mobile/src/services/storage/localPreferencesRepository.ts`
- `apps/mobile/src/services/api/preferencesApi.ts`
- `apps/mobile/src/services/sync/preferencesSync.ts`
- `apps/mobile/src/features/settings/screens/LegalInfoScreen.tsx`
- `apps/mobile/test/preferences.spec.ts`
- `planning/milestone-11/PHASE_11_3_COMPLETION_REPORT.md`

**Modified:**
- `packages/shared/src/units.ts`
- `packages/shared/src/index.ts`
- `apps/api/src/database/repositories/users.repository.ts`
- `apps/api/src/modules/profiles/profiles.controller.ts`
- `apps/api/src/modules/profiles/profiles.service.ts`
- `apps/mobile/src/app/App.tsx`
- `apps/mobile/src/features/preferences/PreferencesContext.tsx`
- `apps/mobile/src/features/indoor/gymDomain.ts`
- `apps/mobile/src/features/indoor/screens/GymWorkoutScreen.tsx`
- `apps/mobile/src/features/activity/components/ActivityDetailSections.tsx`
- `apps/mobile/src/features/activity/screens/ActivityDetailScreen.tsx`
- `apps/mobile/src/features/settings/screens/SettingsScreen.tsx`
- `apps/mobile/src/navigation/types.ts`
- `apps/mobile/src/navigation/RootNavigator.tsx`
- `apps/mobile/src/services/storage/migrations/activityMigrations.ts`
- `apps/mobile/src/services/storage/localAccountCleanup.ts`
- `apps/mobile/test/activityDetailsUi.spec.ts`
- `apps/mobile/test/conflictStorageFoundation.spec.ts`
- `apps/mobile/test/localActivityRepository.spec.ts`
- `apps/mobile/test/syncStorageFoundation.spec.ts`

---

## 11. Automated Test Results

| Command | Suites | Passed | Failed | Exit Code |
|---|---:|---:|---:|---:|
| `pnpm --filter @lft-strava/shared test` | 3 | 17 | 0 | `0` |
| `pnpm --filter @lft-strava/api test` *(incl. `preferences.unit.spec.ts` 5/5)* | 8 | 49 | 0 | `0` |
| `pnpm --filter @lft-strava/worker test` | 1 | 3 | 0 | `0` |
| `pnpm --filter @lft-strava/mobile` Jest *(incl. `preferences.spec.ts` 3/3)* | 27 | 130 | 0 | `0` |
| **Total `pnpm test`** | **39** | **199** | **0** | **`0`** |
| `pnpm --filter @lft-strava/api test:integration` *(live PG 17 + PostGIS 3.5, incl. `preferences.integration.spec.ts` 2/2)* | 6 | 21 | 0 | `0` |

Note: On initial run, `preferences.spec.ts` required `jest.mock('expo-sqlite', () => ({}))` (matching existing SQLite tests), and `activityDetailsUi.spec.ts` checked for the old hardcoded `s.weightUnit` string (updated to `gymMassUnit`). Both were fixed and re-verified cleanly.

---

## 12. Build, Lint & Typecheck Results

- `pnpm build` (`shared`, `api`, `worker`): **PASS** (exit code `0`)
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`): **PASS** (exit code `0`)
- `pnpm lint`: **PASS** (exit code `0`)

---

## 13. Known Limitations & Pending Configuration

- **Missing legal URLs (`Q-17`):** Terms of Service and Privacy Policy external URLs are not yet published or configured in app env/config; `LegalInfoScreen` provides an honest non-broken fallback until legal sign-off completes.
- **Local-only privacy fields:** `hideRouteStartEnd` and `maskRadiusM` persist locally in `local_preferences` to avoid regressions across app restarts, but backend privacy synchronization is deferred to **Phase 11.4**.
- **Physical-device walkthrough pending:** On-device verification of preference persistence across force-restart, offline toggles, and `kg`/`lb` display switching on Samsung Galaxy A35 (`RZCXA031K1X`) has **not yet** been executed.

---

## 14. Security & Data-Integrity Verification

- Verified identity strictly derived from Firebase Auth JWT mapping (`@CurrentUser()`); client-supplied `user_id` is never accepted.
- SQLite `local_preferences` rows are strictly keyed and queried by `user_id`, purged on confirmed account deletion via `purgeUserLocalData()`, and isolated across signed-out / switched accounts.
- `markSyncedIfUnchanged()` prevents lost updates during concurrent in-flight edits.
- Stored `weight_kg` values in SQLite are never overwritten when toggling display unit between `kg` and `lb`.

---

## 15. Git Branch, Working Tree & Genuine Commits (`main`, Not Pushed)

- `1a42d73` — `feat(shared): add preference contracts and refine LBS_PER_KG constant`
- `e21b647` — `feat(api-preferences): add authenticated GET/PATCH /profiles/me/preferences endpoints`
- `47901a0` — `feat(mobile-preferences): persist preferences in SQLite v8 with offline sync and gym kg/lb toggle`
- *(Followed by the commit adding this report.)*

**Stopping after Phase 11.3 as instructed. Awaiting approval before starting Phase 11.4 (Privacy API & Route Masking).**
