# LFT-STRAVA — Milestone 11, Phase 11.0
## Implementation Readiness & Dependency Verification

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Phase:** **11.0 — Implementation Readiness & Dependency Verification (READ-ONLY)**  
> **Date:** 2026-12-29  
> **Branch / HEAD:** `main` @ `902c1fb` (clean working tree)  
> **Source of Truth:** [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md) & [MILESTONE_11_V1_FEATURE_GAP_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/MILESTONE_11_V1_FEATURE_GAP_AUDIT.md)  
> **Hard Constraint:** **Live map visualization and map integration remain deferred to Version 2.** Zero application code, migrations, APIs, or UI screens modified in this phase.

---

## 1. Executive Summary

This Phase 11.0 verification confirms that the repository is **clean, architecturally sound, and 100% ready to start Phase 11.1 (Account Safety)**.

Crucially, deep code inspection uncovered **five concrete reusable foundations** and **four small gaps/audit clarifications** that prevent duplicated work before writing a single line of Milestone 11 code:

- **Reusable foundations already present:**
  1. `DELETE /api/v1/auth/account`, `executeAccountDeletion()` (`accountDeletion.ts`), `purgeUserLocalData()` (`localAccountCleanup.ts`), and `AuthContext.deleteAccount()` are already built and tested — **Phase 11.1 Delete Account is UI wiring only**.
  2. `UsersRepository` already implements `upsertProfile()`, `upsertPreferences()`, and `getOrCreateDefaultPrivacy()`; `AuthRepository.initializeUserProfileDefaults()` already creates default rows in `user_profiles`, `user_preferences`, and `privacy_settings` on signup.
  3. `AuthApiClient.authenticatedRequest()` already handles Firebase ID token injection, single-flight `401` refresh retry, timeout abort, and `ApiClientError` parsing — new `profilesApi.ts` / `privacyApi.ts` should compose it directly.
  4. `packages/shared/src/domain.ts` already defines `ACTIVITY_VISIBILITIES`, `ROUTE_MASKING_RADII_METERS` (`[200, 500, 1000]`), `DEFAULT_ROUTE_MASKING_RADIUS_METERS` (`500`), `EXPERIENCE_LEVELS`, and `IAM_ROLES`.
  5. `ActivityDataContext` already exposes `activities` (`ActivityDomainRecord[]`) and `syncSummary` — enabling immediate offline-capable `HomeScreen` weekly rollups & `ProfileScreen` lifetime totals without redundant local queries.
- **Small gaps & corrections caught before coding:**
  1. `firebaseAuthService.ts` does **not** yet import `EmailAuthProvider`, `reauthenticateWithCredential`, or `updatePassword` — must be added in Phase 11.1 (plus guard Google-only accounts without a password provider).
  2. `AuthContext.logoutAll()` does **not** invoke `resolvedGoogleAdapter.signOutNative()` (unlike `logout()`).
  3. `AuthRepository.isUsernameTaken()` has no `excludeUserId` parameter — saving an unchanged username would falsely collide unless excluded.
  4. SQLite `v7` has **no `local_preferences` table** — Phase 11.3 requires additive SQLite `v8` (and updating `purgeUserLocalData()` in `localAccountCleanup.ts` to purge it!).

---

## 2. Repository Baseline

| Item | Verified Value |
|---|---|
| Repository root | `D:/WORK/LFT-STRAVA` |
| Current branch | `main` |
| `HEAD` commit | `902c1fb refactor(planning): create v1.0 feature gap audit document for milestone 11` |
| Recent commits | `902c1fb`, `3dee857`, `c904a1a`, `588168f`, `dc3692e`, `fc02403` |
| Remote | `origin https://github.com/Hariprasath2611/LFT-STRAVA.git` (not pushed) |
| Stack verified | React Native + Expo CNG, NestJS modular monolith, PostgreSQL 17 + PostGIS 3.5, SQLite `v7`, Redis 7.4 + BullMQ, Firebase JS SDK + Admin SDK, `pnpm` workspace |

---

## 3. Git Status

```text
git status --short
(empty — clean working tree prior to creating this document)
```

No unexpected uncommitted changes, conflicts, or untracked application files were found.

---

## 4. Documentation Reviewed

- [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)
- [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md)
- [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md)
- [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md)
- [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md)
- [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md)
- [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md)
- [FIREBASE_AUTHENTICATION.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/FIREBASE_AUTHENTICATION.md)
- [PHASE_4_5_FINAL_VERIFICATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-10/PHASE_4_5_FINAL_VERIFICATION_REPORT.md)
- [MILESTONE_11_V1_FEATURE_GAP_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/MILESTONE_11_V1_FEATURE_GAP_AUDIT.md)

---

## 5. Audit Findings Revalidated & Corrected

| Area | M11 Audit Finding | Phase 11.0 Verification Result |
|---|---|---|
| **Account Deletion** | Backend + `accountDeletion.ts` + `AuthContext.deleteAccount()` exist; UI missing | **Confirmed.** Also verified `DELETE /api/v1/auth/account` marks `pending_deletion`, revokes Firebase refresh tokens, and calls `deleteFirebaseUser()`. |
| **Change Password** | Retired `/auth/change-password` returns `410`; no UI | **Confirmed + refined:** `firebaseAuthService.ts` lacks `EmailAuthProvider`, `reauthenticateWithCredential`, and `updatePassword` — add in Phase 11.1 and check `user.providerData` for password provider. |
| **Google `providers` flag** | `googleConfigured: false` hardcoded in `auth.controller.ts:57` | **Confirmed.** |
| **Profiles DB & repo** | `user_profiles` exists; `ProfilesModule` empty; `EditProfileScreen` shell | **Clarified/refined:** `UsersRepository` (`apps/api/src/database/repositories/users.repository.ts`) **already** implements `upsertProfile()`, `upsertPreferences()`, and `getOrCreateDefaultPrivacy()`, and `AuthRepository.isUsernameTaken()` already exists (needs `excludeUserId`). |
| **Preferences** | In-memory `useState` only; no `kg`/`lb` toggle | **Confirmed + refined:** SQLite `v7` has no `local_preferences` table (`sync_metadata` exists); recommend additive SQLite `v8` `local_preferences` + updating `purgeUserLocalData()`. |
| **Privacy & Route Masking** | `PrivacyModule` empty; `masked_geom` unpopulated; `showOnLeaderboards`/`publicProfile` lost on Back | **Confirmed.** `activity_routes.masked_geom` (`geometry(LineStringZ, 4326)`) and `mask_radius_applied_m` (`200/500/1000`) exist in migration `002`; `privacy_settings` exists in migration `001`. Zero masking SQL/service exists yet. |
| **Home & History** | `HomeScreen` hardcodes `0.0` / `—` and omits bell icon; History lacks search | **Confirmed.** `HomeScreen` receives `onOpenNotifications` prop (`HomeScreen.tsx:28`) but does not render the bell trigger! |
| **Out-of-scope check** | Live maps deferred to v2 | **Confirmed.** No map packages or live map work in Milestone 11. |

---

## 6. Existing Implementation Inventory (Reuse — Do Not Duplicate)

| Layer | File | Existing Reusable Capability |
|---|---|---|
| Shared | [domain.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/domain.ts) | `ACTIVITY_VISIBILITIES`, `ROUTE_MASKING_RADII_METERS`, `DEFAULT_ROUTE_MASKING_RADIUS_METERS` (`500`), `EXPERIENCE_LEVELS`, `IAM_ROLES`, `ALL_ACTIVITIES` |
| Shared | [units.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/units.ts) | Canonical SI conversion helpers (`km`/`mi`, `m`/`ft`, `kg`/`lb`) |
| Backend DB | [001_identity_profiles_privacy.up.sql](file:///d:/WORK/LFT-STRAVA/apps/api/database/migrations/001_identity_profiles_privacy.up.sql) | `users`, `user_profiles` (w/ `pg_trgm` indexes), `user_preferences`, `privacy_settings` |
| Backend DB | [002_activities_gps_indoor.up.sql](file:///d:/WORK/LFT-STRAVA/apps/api/database/migrations/002_activities_gps_indoor.up.sql) | `activities`, `activity_routes` (`raw_geom`, `masked_geom`, `mask_radius_applied_m`) |
| Backend Repo | [users.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/users.repository.ts) | `findById`, `upsertProfile`, `upsertPreferences`, `getOrCreateDefaultPrivacy` |
| Backend Repo | [auth.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/auth/repositories/auth.repository.ts) | `initializeUserProfileDefaults`, `isUsernameTaken`, `updateDisplayName`, `markAccountPendingDeletion` |
| Backend Repo | [activities.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/activities.repository.ts) | `findByUser`, `listPaginated`, `saveRouteGeometryWkt` |
| Backend Auth | [auth.controller.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/auth/auth.controller.ts) | `GET /auth/me`, `POST /auth/sync-profile`, `POST /auth/logout`, `POST /auth/logout-all`, `DELETE /auth/account` |
| Mobile Auth | [firebaseAuthService.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/auth/firebaseAuthService.ts) | Email/OAuth sign-in, password reset, email verification, `reloadCurrentUser`, `logout`, `deleteCurrentUser` |
| Mobile Auth | [accountDeletion.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/auth/accountDeletion.ts) | `executeAccountDeletion()` (server-first, local-second safety order) |
| Mobile Cleanup | [localAccountCleanup.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/storage/localAccountCleanup.ts) | `purgeUserLocalData()` transactional per-user SQLite purge |
| Mobile API | [authApi.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/api/authApi.ts) | `AuthApiClient.authenticatedRequest()` w/ single-flight `401` refresh + timeout |
| Mobile State | [AuthContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/auth/AuthContext.tsx) | `deleteAccount()`, `logout()`, `logoutAll()`, `getApiClient()`, `user`, `internalUserId` |
| Mobile State | [ActivityDataContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/ActivityDataContext.tsx) | `activities`, `syncSummary`, `openConflicts`, `listFiltered`, `refresh` |

---

## 7. Detailed Dependency Matrix

| Area | Existing Files (Reuse) | Files to Modify | New Files Required | Backend / DB Deps | Auth / Security | Tests Required |
|---|---|---|---|---|---|---|
| **11.1 Account Safety** | `accountDeletion.ts`, `authApi.ts`, `AuthContext.tsx`, `SettingsScreen.tsx`, `ConfirmDialog.tsx`, `auth.controller.ts` | `firebaseAuthService.ts` (add `changePassword`), `AuthContext.tsx` (expose `changePassword`, fix `logoutAll` native Google sign-out), `SettingsScreen.tsx` (Delete Account + Change Password + unsynced logout warning), `RootNavigator.tsx`, `navigation/types.ts`, `auth.controller.ts` (`googleConfigured`) | `ChangePasswordScreen.tsx`, `DeleteAccountScreen.tsx` (or multi-step modal component) | Zero DB migrations; existing `DELETE /api/v1/auth/account` + Firebase Auth SDK | Re-authenticate before `updatePassword()`; never log passwords; detect OAuth-only users; server-first delete order | Unit tests (`changePassword`, unsynced warning, `DeleteAccount` error preserves local state); A35 UI walkthrough *(disposable account only for live delete)* |
| **11.2 Profiles** | `users.repository.ts`, `auth.repository.ts`, `authApi.ts`, `ProfileScreen.tsx`, `EditProfileScreen.tsx` | `users.repository.ts` (add `getProfile`, `getLifetimeStats`, `isUsernameTaken` w/ `excludeUserId`), `auth.repository.ts` (delegate cleanly), `profiles.module.ts`, `ProfileScreen.tsx`, `EditProfileScreen.tsx`, `AuthContext.tsx` (refresh user summary on save) | `packages/shared/src/profile-contracts.ts` (or extend `api-contracts.ts`), `profiles.controller.ts`, `profiles.service.ts`, `profiles.dto.ts`, `apps/mobile/src/services/api/profilesApi.ts` | Zero PG migrations (`user_profiles`, `pg_trgm` exist); server computes lifetime stats from `activities WHERE deleted_at_utc IS NULL` | `JwtAuthGuard`; strictly own profile (`/profiles/me`); validate displayName/username/bio bounds | Unit + live PG integration tests (username collision vs self-save, lifetime stats exclude deleted rows, cross-user isolation) |
| **11.3 Preferences** | `users.repository.ts`, `units.ts`, `PreferencesContext.tsx`, `SettingsScreen.tsx`, `activityMigrations.ts`, `localAccountCleanup.ts` | `activityMigrations.ts` (additive **SQLite v8** `local_preferences`), `localAccountCleanup.ts` (delete `local_preferences` for `user_id`), `PreferencesContext.tsx` (SQLite read-on-boot + background API sync), `SettingsScreen.tsx` (`kg`/`lb` toggle + Terms/Privacy links), `profiles.controller.ts` (or `preferences` route in `ProfilesModule`) | `localPreferencesRepository.ts`, `LegalInfoScreen.tsx` (or external browser links w/ placeholder notice pending `Q-17` final legal text) | **SQLite v8 migration only** (zero PG migration; `user_preferences` exists!) | Scoped by `user_id`; SQLite is immediate local cache, PostgreSQL is canonical cross-device source (`updated_at` LWW on reconnect) | SQLite v8 migration + persistence across restart + `purgeUserLocalData` isolation + PG sync tests |
| **11.4 Privacy & Route Masking** | `users.repository.ts`, `activities.repository.ts`, `activity-sync.service.ts`, `domain.ts`, `PrivacyScreen.tsx` | `privacy.module.ts`, `activity-sync.service.ts` (recompute/invalidate `masked_geom` on GPS finalize & masking change), `PrivacyScreen.tsx` (visibility picker modal + persist `showOnLeaderboards` & `publicProfile` + `200/500/1000 m`), `PreferencesContext.tsx` (optional sync hook) | `packages/shared/src/privacy-contracts.ts`, `privacy.controller.ts`, `privacy.service.ts`, `privacy.dto.ts`, `privacy-access.policy.ts`, `route-masking.service.ts`, `apps/mobile/src/services/api/privacyApi.ts` | Zero PG migrations (`privacy_settings`, `activity_routes.masked_geom`, `mask_radius_applied_m` exist!) | **Strict server-side enforcement:** owner sees `raw_geom`; any viewer ≠ owner sees `masked_geom` only (`NULL` if full route lies inside radius); `only_me` returns `404` | **Live PostGIS tests** for `200 m`, `500 m`, `1 km`, short-route full suppression, start+end both trimmed, retroactive radius update, cross-user access policy |
| **11.5 Home & History** | `HomeScreen.tsx`, `ActivityHistoryScreen.tsx`, `ActivityDataContext.tsx`, `activityFormatters.ts`, `localActivityRepository.ts` | `HomeScreen.tsx` (real weekly distance & active time, latest workout card, visible **Notifications bell**, conflict indicator), `ActivityHistoryScreen.tsx` (title/notes search input), `localActivityRepository.ts` (add optional search query filter in `listFiltered`) | `homeRollups.ts` (pure helper computing Monday-start local-week totals across all 6 sports), unit tests | Zero PG or SQLite migrations! *(Reuse existing `activities` rows; optional server summary endpoint if cross-device archive > local cache)* | Scoped to active verified `user_id`; zero fabricated metrics | Unit tests (week rollover, mixed 6-sport aggregation, Gym `0 km` distance handling, `km`/`mi` conversion, search filter) |

---

## 8. Database Impact Analysis

### PostgreSQL (`apps/api/database/migrations/`)
- **Zero new PostgreSQL migrations required for Milestone 11.** Every table and column needed already exists in `001`–`007`:
  - `user_profiles` (`display_name`, `username` unique case-insensitive + `pg_trgm`, `experience_level`, `preferred_sports`, `bio`, `avatar_url`)
  - `user_preferences` (`distance_unit`, `elevation_unit`, `gym_mass_unit`, `reduce_motion`, `notifications_enabled`, `timezone`)
  - `privacy_settings` (`default_visibility`, `hide_route_start_end`, `mask_radius_m IN (200,500,1000)`, `show_on_leaderboards`, `public_profile`)
  - `activity_routes` (`raw_geom`, `masked_geom`, `mask_radius_applied_m IN (200,500,1000)`)

### SQLite (`apps/mobile/src/services/storage/migrations/activityMigrations.ts`)
- **One small additive migration (`v8`) in Phase 11.3:**
  - `local_preferences` keyed by `user_id` storing `distance_unit`, `elevation_unit`, `gym_mass_unit`, `reduce_motion`, `notifications_enabled`, `hide_route_start_end`, `mask_radius_m`, `default_visibility`, `show_on_leaderboards`, `public_profile`, `updated_at_utc`, `dirty` flag (for offline edits awaiting sync).
  - Never rebuilds `v1`–`v7` tables.
  - Must add `DELETE FROM local_preferences WHERE user_id = ?` inside `purgeUserLocalData()`.

---

## 9. API Impact Analysis (All New Endpoints Under `/api/v1`, `JwtAuthGuard`)

| Phase | Method & Path | Purpose | Notes |
|---|---|---|---|
| 11.1 | `GET /api/v1/auth/providers` | *(modify)* Report truthful `googleConfigured` status | Read from env config instead of hardcoded `false` |
| 11.2 | `GET /api/v1/profiles/me` | Own profile + lifetime stats (`activityCount`, `distanceMeters`, `totalMovingSeconds`) | Reuses `UsersRepository` + aggregate query on `activities` |
| 11.2 | `PATCH /api/v1/profiles/me` | Update `displayName`, `username`, `bio`, `experienceLevel`, `preferredSports` | Returns `409 USERNAME_TAKEN` if taken by another `user_id` |
| 11.2 | `GET /api/v1/profiles/username-availability?username=` | Live availability check (excluding own `user_id`) | Throttled via `ThrottlerGuard` |
| 11.3 | `GET /api/v1/profiles/me/preferences` | Fetch persisted `user_preferences` | Auto-creates default row if missing |
| 11.3 | `PATCH /api/v1/profiles/me/preferences` | Update `distanceUnit`, `elevationUnit`, `gymMassUnit`, `reduceMotion`, `notificationsEnabled`, `timezone` | Strict enum validation via `class-validator` |
| 11.4 | `GET /api/v1/privacy/settings` | Fetch persisted `privacy_settings` | Reuses `getOrCreateDefaultPrivacy()` |
| 11.4 | `PATCH /api/v1/privacy/settings` | Update `defaultVisibility`, `hideRouteStartEnd`, `maskRadiusM` (`200`/`500`/`1000`), `showOnLeaderboards`, `publicProfile` | Triggers server-side recompute of `activity_routes.masked_geom` for user's GPS activities |

*(All existing `/api/v1/auth/*` and `/api/v1/activities/*` contracts remain backward-compatible.)*

---

## 10. Frontend Impact Analysis

- **New screens:** `ChangePasswordScreen`, `DeleteAccountScreen` (or multi-step modal), `LegalInfoScreen` (Terms & Privacy Policy notice/links).
- **Updated screens:** `SettingsScreen`, `ProfileScreen`, `EditProfileScreen`, `PrivacyScreen`, `HomeScreen`, `ActivityHistoryScreen`.
- **Updated contexts/navigation:** `AuthContext`, `PreferencesContext`, `RootNavigator`, `navigation/types.ts`.
- **Design system adherence:** Reuse existing `ScreenContainer`, `ScreenHeader`, `Card`, `Button`, `TextField`, `ToggleRow`, `ConfirmDialog`, `Badge`, `Icon`, `Avatar`, and `#080B09` / `#39E66B` / `#151C17` tokens.
- **No live maps:** Route masking is verified via API/PostGIS payloads and owner-vs-viewer tests — zero map SDK installed.

---

## 11. Security Considerations

1. **Account deletion safety:** Always run `DELETE /api/v1/auth/account` FIRST; purge local SQLite (`local_activities`, `sync_queue`, `activity_conflicts`, `local_preferences`, etc.) strictly for the deleted `user_id` **only after `200 OK`**.
2. **Password change safety:** Require current-password reauthentication via Firebase `reauthenticateWithCredential()`; never transmit or log plaintext passwords to the NestJS API.
3. **Profile ownership & IDOR:** `/profiles/me` and `/privacy/settings` always derive `user_id` from verified Firebase ID token — never accept a client `userId` parameter.
4. **Route masking correctness (`PrivacyAccessPolicy`):**
   - Owner (`viewerId === ownerId`) receives full `raw_geom`.
   - Any other viewer receives **only** `masked_geom` when `hide_route_start_end = true` (trimming `mask_radius_m` from **both** start and end along geodesic length via PostGIS `ST_Length`/`ST_LineSubstring`).
   - **Short-route safety:** If `totalLengthMeters <= 2 * maskRadiusM`, store `masked_geom = NULL` so zero coordinates leak!
   - Non-owner requests to `only_me` or blocked/non-follower `followers_only` activities return `404` (never leak existence).
5. **Username enumeration/rate limits:** Rely on existing global `ThrottlerGuard` on `/profiles/username-availability`.
6. **Legal links:** Display transparent status if final legal URLs await `Q-17` sign-off rather than linking to broken URLs.

---

## 12. Phase-by-Phase Implementation Sequence

| Phase | Scope | Dependencies | Measurable Acceptance Criteria |
|---|---|---|---|
| **11.1 — Account Safety** | `ChangePasswordScreen`, `DeleteAccount` multi-step UI wired to `AuthContext.deleteAccount()`, unsynced-data logout warning, `logoutAll()` native Google sign-out fix, truthful `googleConfigured` | None (ready immediately) | Password change requires re-auth (OAuth-only accounts handled gracefully); logout warns when `totalUnsynced > 0`; failed server delete preserves local SQLite; all tests pass |
| **11.2 — Profiles** | `ProfilesModule` (`GET/PATCH /profiles/me`, username availability, lifetime stats), `profilesApi.ts`, real `ProfileScreen` totals, working `EditProfileScreen` w/ unsaved-changes guard | Phase 11.1 | Unchanged username saves without self-collision; duplicate username returns `409`; deleted workouts excluded from lifetime stats; changes persist across app restart |
| **11.3 — Preferences** | SQLite `v8` `local_preferences`, `localPreferencesRepository.ts`, `purgeUserLocalData()` update, persistent `PreferencesContext` synced w/ `GET/PATCH /profiles/me/preferences`, `kg`/`lb` toggle, Terms/Privacy links | Phase 11.2 | All units/toggles survive cold app restart offline; sync cleanly to PG when online without overwriting newer edits; purged strictly on account deletion |
| **11.4 — Privacy** | `PrivacyModule` (`GET/PATCH /privacy/settings`), `PrivacyAccessPolicy`, PostGIS `RouteMaskingService` (`200/500/1000 m`, default `500 m`, short-route full suppression), `PrivacyScreen` visibility picker modal & persisted toggles | Phase 11.3 | Live PostGIS tests confirm start+end coordinates trimmed at `200 m`, `500 m`, and `1 km`; short routes return `masked_geom = NULL`; changing radius recomputes existing routes |
| **11.5 — Home & History** | Pure `homeRollups.ts` (real weekly distance + active time across all 6 sports, Monday local week), `HomeScreen` latest workout card & visible **Notifications bell** w/ count, `ActivityHistoryScreen` title/notes search | Phase 11.3 (uses persisted units) | `HomeScreen` displays real distance & active time matching local workouts (Gym adds time/count, `0 km` distance); bell opens `Notifications`; search filters accurately |
| **11.6 — Verification** | Full `lint`/`build`/`typecheck`/`test`, live PG integration suite (incl. PostGIS masking), security checks, physical **Samsung Galaxy A35** walkthrough & screenshots, regression check | Phases 11.1–11.5 | Exit code `0` on all automated & live PG suites; UI verified on Galaxy A35; final Phase 11 report committed locally |

---

## 13. Testing Strategy

- **Unit tests:** `firebaseAuthService.changePassword`, `DeleteAccount` safety order, `homeRollups` (week boundary + Gym `0 km` + `km`/`mi`), `PreferencesContext` LWW merge, `PrivacyAccessPolicy`, `RouteMaskingService` math edge cases (empty/short/normal/gap routes).
- **SQLite integration (`node:sqlite`):** `v8` migration from `v7`, `local_preferences` CRUD & dirty flag, `purgeUserLocalData` removes strictly deleted user's preferences, History search filtering.
- **Live PostgreSQL + PostGIS integration (`test:integration`):** `Profiles` CRUD + `409` duplicate username + lifetime stats, `Preferences` persistence, `Privacy` settings + **actual PostGIS `ST_Length` / `ST_LineSubstring` verification for `200 m`, `500 m`, `1 km`, and short-route `NULL`**.
- **Physical Android QA (`Samsung Galaxy A35`):** Account safety screens (non-destructive check + disposable account if desired), profile edit + restart persistence, `km`/`mi` + `kg`/`lb` + `Reduce motion` restart persistence, privacy radius + visibility picker, Home live rollups + bell icon, History search.

---

## 14. Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `PreferencesContext` conflict between SQLite and PostgreSQL | Medium | Medium | Single source-of-truth rule: SQLite stores `dirty` + `updated_at_utc`; on launch/sync, push dirty local changes first, otherwise adopt server snapshot |
| PostGIS `ST_LineSubstring` fraction math on `LineStringZ` or degenerate short routes | Medium | High | Compute geodesic length via `ST_Length(raw_geom::geography)`; if `length <= 2 * radius` return `NULL` (never expose partial loop); guard `ST_LineInterpolatePoint` / `0 < startFrac < endFrac < 1` |
| OAuth-only (Google) user taps `Change password` | High | Low | Check Firebase `user.providerData` for `'password'`; show clear message (*"Your account uses Google Sign-In. Manage your password in your Google Account."*) |
| Accidental deletion of active developer test account during QA | Low | High | Multi-step confirmation UI requiring explicit confirmation; run destructive live test only on a disposable account |
| `Q-17` final legal copy (`Terms`/`Privacy Policy`) not yet finalized | Medium | Low | Ship clean in-app `LegalInfoScreen` summarizing current policy & pending legal review notice without broken external links |
| Avatar file upload/CDN vendor (`Q-13`) not selected | High | Low | Keep monogram avatar fallback (`Avatar` component) in M11; defer binary avatar upload + EXIF stripping until object-storage/CDN is configured |

---

## 15. Acceptance Criteria (Milestone 11 Exit Gate)

1. All Phases **11.1–11.5** meet their Section 12 criteria with zero duplicated modules/services.
2. Zero new PostgreSQL migrations required; SQLite `v8` migrates cleanly over existing `v7` device databases with zero data loss.
3. `pnpm lint`, `pnpm build`, `pnpm typecheck`, `pnpm test`, and live PostgreSQL `pnpm --filter @lft-strava/api test:integration` all exit `0`.
4. Live PostGIS route masking (`200 m / 500 m / 1 km`, default `500 m`, short-route `NULL`) passes automated integration verification.
5. Physical Samsung Galaxy A35 walkthrough verifies UI, safe areas, persistence across restart, Home rollups, bell icon, and History search.
6. Zero live map code or out-of-scope (`v1.1` / `Phase 2+`) features introduced.

---

## 16. Exact Phase 11.1 Starting Scope (Await Approval Before Coding)

1. Add `changePassword(currentPassword, newPassword)` + `hasPasswordProvider()` to `apps/mobile/src/services/auth/firebaseAuthService.ts` (using `EmailAuthProvider`, `reauthenticateWithCredential`, `updatePassword`).
2. Expose `changePassword` and fix missing `resolvedGoogleAdapter.signOutNative()` in `logoutAll()` inside `apps/mobile/src/features/auth/AuthContext.tsx`.
3. Add `ChangePasswordScreen` and `DeleteAccountScreen` (multi-step confirmation reusing existing `AuthContext.deleteAccount()`).
4. Wire both screens into `RootNavigator.tsx`, `navigation/types.ts`, and `SettingsScreen.tsx`.
5. Upgrade `SettingsScreen.tsx` `Log out` / `Log out everywhere` `ConfirmDialog` to warn when `useActivityData().syncSummary.totalUnsynced > 0` (`FR-AUTH-06`).
6. Fix hardcoded `googleConfigured: false` in `apps/api/src/modules/auth/auth.controller.ts` *(truthful env-based check)*.
7. Add unit tests for `changePassword`, OAuth-only guard, unsynced-data logout warning, and `DeleteAccount` safety flow; run `lint`, `build`, `typecheck`, and `test`.
