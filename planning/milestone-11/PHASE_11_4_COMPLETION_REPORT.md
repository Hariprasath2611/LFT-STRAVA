# LFT-STRAVA — Milestone 11, Phase 11.4
## Privacy API & Server-Side Route Masking — Completion Report

> **Status:** **PASS — Automated & Live PostgreSQL/PostGIS Integration Verified (Physical-Device QA Pending)**  
> **Branch:** `main` (local commits only; **not pushed**)  
> **Scope Basis:** [PHASE_11_0_IMPLEMENTATION_READINESS.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/PHASE_11_0_IMPLEMENTATION_READINESS.md), `CONF-13`, `FR-PRIV-02`, `FR-PRIV-03`, `FR-DET-03` — **zero Phase 11.5+ features started**.

---

## 1. Executive Summary

Phase 11.4 implements the authenticated Privacy API (`GET/PATCH /api/v1/privacy/me`), centralized PostGIS geodesic route masking (`200 m / 500 m / 1 km`, default `500 m`, short-route full suppression), centralized fail-closed route access enforcement (`GET /api/v1/activities/:activityId/route`), automatic masking on GPS batch ingestion, and live backend integration in `PrivacyScreen.tsx` — reusing existing PostgreSQL tables (`privacy_settings`, `activity_routes`, `follows`, `user_blocks`) with **zero new database migrations**.

Live PostgreSQL + PostGIS integration tests (`apps/api/test/privacy.integration.spec.ts` and the full `test:integration` suite) are implemented and ready, but could **not** execute in this run because the Docker Desktop Linux engine (`npipe:////./pipe/dockerDesktopLinuxEngine`) was not running after the session restart (`ECONNREFUSED 127.0.0.1:5433`). No spatial verification is claimed until those live tests run.

---

## 2. Initial Repository State

- Branch: `main`
- Starting HEAD: `a57187e` (`docs(m11): add Phase 11.3 completion report`)
- Working tree: clean (zero uncommitted changes)
- Phase 11.3 physical-device QA remains **pending** (not modified or closed).

---

## 3. Existing Privacy Architecture Discovered

- **PostgreSQL `privacy_settings` (`001_identity_profiles_privacy.up.sql`):**
  - `user_id` (PK), `default_visibility` (`'only_me' | 'followers_only' | 'everyone'`, default `'followers_only'`), `hide_route_start_end` (`TRUE`), `mask_radius_m` (`200 | 500 | 1000`, default `500`), `show_on_leaderboards` (`TRUE`), `public_profile` (`FALSE`), `updated_at`.
- **PostgreSQL `activity_routes` (`002_activities_gps_indoor.up.sql`):**
  - `raw_geom` (`geometry(LineStringZ, 4326)`), `masked_geom` (`geometry(LineStringZ, 4326)`, GiST-indexed), `mask_radius_applied_m` (`200 | 500 | 1000`), `bounding_box` (`geometry(Polygon, 4326)`), `avg_horizontal_accuracy_m`, `gps_gap_count`.
- **Social ACL tables (`003_goals_records_social_challenges.up.sql`):**
  - `follows` (`follower_id`, `followee_id`, `status IN ('accepted', 'requested')`)
  - `user_blocks` (`blocker_id`, `blocked_id`)
- **Existing API routes audited:**
  - `GET /api/v1/activities`, `GET /api/v1/activities/:id`, `GET /api/v1/activities/:id/details`, `GET /api/v1/activities/:id/sync-status` — all already strictly ownership-scoped by `user.id` (non-owners receive `404`).
  - `GET /api/v1/profiles/me` — returns only authenticated user's own profile (`publicProfile` read-only from `privacy_settings`).
  - Zero other controllers returned GPS coordinates or route geometry.

---

## 4. Privacy Settings API Implementation

- **`GET /api/v1/privacy/me`** (`JwtAuthGuard`, `Cache-Control: no-store`): derives `user_id` strictly from verified Firebase Auth mapping; safely initializes defaults via `UsersRepository.getOrCreateDefaultPrivacy()` if absent.
- **`PATCH /api/v1/privacy/me`** (`JwtAuthGuard`, `Cache-Control: no-store`):
  - Validates `UpdatePrivacySettingsDto` ([privacy.dto.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/privacy/dto/privacy.dto.ts)) via `class-validator` (`ACTIVITY_VISIBILITIES`, `ROUTE_MASKING_RADII_METERS`, booleans).
  - Rejects empty PATCH payloads (`400`).
  - Runs atomic partial `COALESCE` upsert via `UsersRepository.upsertPrivacySettings()` inside a PostgreSQL transaction so omitted fields are never reset.
  - Retroactively recomputes `activity_routes.masked_geom` for all active routes owned by the user in the **same transaction** whenever `hideRouteStartEnd` or `maskRadiusM` changes.
- Endpoint note: implemented at `/api/v1/privacy/me` per the Phase 11.4 specification (matching `/api/v1/profiles/me` from Phase 11.2), superseding the earlier Phase 11.0 sketch path `/privacy/settings`.

---

## 5. Database Changes

- **Zero new PostgreSQL migrations.** Reused `privacy_settings`, `activity_routes`, `follows`, and `user_blocks` from existing migrations `001`–`003`.
- **Zero new SQLite migrations.** Retained existing SQLite `v8` schema untouched.
- Extended [users.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/users.repository.ts) with `UpsertPrivacySettingsInput`, `getPrivacySettings()`, and `upsertPrivacySettings()`.

---

## 6. PostGIS Route Masking Implementation

Implemented in [route-masking.service.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/privacy/route-masking.service.ts):
- Preserves `activity_routes.raw_geom` and `activity_routes.bounding_box` **completely untouched**.
- Uses parameterized PostGIS SQL in **SRID 4326**:
  - Validates `raw_geom IS NOT NULL`, `NOT ST_IsEmpty(raw_geom)`, `ST_IsValid(raw_geom)`, `ST_NPoints(raw_geom) >= 2`, and `ST_SRID(raw_geom) = 4326`.
  - Computes geodesic length via `ST_Length(raw_geom::geography)`.
  - **Short-route suppression:** if `total_length <= 2 * maskRadiusM` (or invalid/degenerate), sets `masked_geom = NULL`, `masked_encoded_polyline = NULL`, `mask_radius_applied_m = maskRadiusM` so zero coordinates leak.
  - Otherwise computes `ST_SetSRID(ST_LineSubstring(raw_geom, radius / len, 1 - radius / len), 4326)` and re-checks geometry type (`ST_LineString`), non-emptiness, point count (`>= 2`), and SRID (`4326`).
- **Caching:** stores computed `masked_geom` in the existing GiST-indexed `activity_routes.masked_geom` column so reads do not recompute spatial trims on every request.
- **Ingestion hook:** [activity-sync.service.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/activities/services/activity-sync.service.ts) now requires `UsersRepository` and `RouteMaskingService` (no optional DI bypass!) and recomputes `masked_geom` inside the same transaction during `uploadGpsBatch()`.
- **No coordinate logging:** only user/activity IDs, radius, and counts are logged.

---

## 7. Route Authorization Enforcement

Implemented in [privacy-access.policy.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/privacy/privacy-access.policy.ts) and exposed via **`GET /api/v1/activities/:activityId/route`** (`JwtAuthGuard`, `Cache-Control: no-store`) in [activities.controller.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/activities/activities.controller.ts):
- **Owner (`viewerId === ownerId`):** full unmasked `raw_geom` (GeoJSON `LineString`, SRID `4326`), `isOwner: true`, `isMasked: false`, bounding box derived from `raw_geom`.
- **Blocked (either direction in `user_blocks`), `only_me`, deleted, missing, or non-accepted follower on `followers_only`:** uniform `404 NotFoundException('Activity not found.')` (never leaks existence).
- **Authorized non-owner with `hideRouteStartEnd = true` (or missing `privacy_settings` row → fail-closed default `true`, `500 m`):**
  - SQL query **never selects `raw_geom`, `raw_encoded_polyline`, `bounding_box`, or `avg_horizontal_accuracy_m`**.
  - Bounding box is derived strictly via `ST_XMin/YMin/XMax/YMax(masked_geom)`.
  - If `masked_geom IS NULL` while `raw_geom IS NOT NULL`, returns `geometry: null, boundingBox: null, isMasked: true, routeSuppressed: true` (fail-closed — even if a mask was not yet computed).
- **Authorized non-owner with `hideRouteStartEnd = false`:** returns route geometry with `isOwner: false`, `isMasked: false`, `maskRadiusAppliedM: null`, and no raw GPS diagnostics.

---

## 8. Mobile Integration

- Created [privacyApi.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/api/privacyApi.ts) composing shared `AuthApiClient` (`getMe`, `updateMe`, `getActivityRoute`).
- Created [privacyDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/privacyDomain.ts) (pure formatting, minimal partial PATCH diff builder, dirty check, public-exposure warning check, honest error mapper).
- Updated [PrivacyScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/PrivacyScreen.tsx):
  - Loads live privacy settings from `GET /api/v1/privacy/me` (guarded against user switches and stale completions).
  - Shows `LoadingState`, `ErrorState` + retry, and honest failure banners — **never shows false success when offline or when `PATCH` fails**.
  - Interactive **Default visibility** selector (`Only me`, `Followers only`, `Everyone`).
  - Persists `hideRouteStartEnd`, `maskRadiusM` (`200 m / 500 m / 1 km`), `showOnLeaderboards`, and `publicProfile`.
  - Shows public-exposure warning (`FR-PRIV-03`) when `defaultVisibility === 'everyone'` or `publicProfile === true`.
  - Duplicate-submit guard via `savingRef` + `isSaving`.
  - Mirrors confirmed `hideRouteStartEnd`/`maskRadiusM` into `PreferencesContext` **only after** server response succeeds; Phase 11.3 preference sync engine was not rewritten.

---

## 9. Security Review

- Authentication strictly via `JwtAuthGuard` and verified Firebase UID mapping; client-supplied `userId` is never accepted.
- Uniform `404` across missing, deleted, blocked, `only_me`, and unauthorized `followers_only` route lookups.
- Strict fail-closed masking when `privacy_settings` is missing or `masked_geom` is `NULL`.
- `raw_geom` and raw `bounding_box` columns are never queried in the masked non-owner SQL branch.
- All PostgreSQL/PostGIS queries are strictly parameterized (zero SQL concatenation of user input).
- `Cache-Control: no-store` set on `/privacy/me` and `/activities/:activityId/route`.
- Zero GPS coordinate sequences, tokens, or credentials logged.

---

## 10. Files Created & Modified

**Created:**
- `packages/shared/src/privacy-contracts.ts`
- `apps/api/src/modules/privacy/dto/privacy.dto.ts`
- `apps/api/src/modules/privacy/route-masking.service.ts`
- `apps/api/src/modules/privacy/privacy-access.policy.ts`
- `apps/api/src/modules/privacy/privacy.service.ts`
- `apps/api/src/modules/privacy/privacy.controller.ts`
- `apps/api/test/privacy.unit.spec.ts`
- `apps/api/test/privacy.integration.spec.ts`
- `apps/mobile/src/services/api/privacyApi.ts`
- `apps/mobile/src/features/settings/privacyDomain.ts`
- `apps/mobile/test/privacy.spec.ts`
- `planning/milestone-11/PHASE_11_4_COMPLETION_REPORT.md`

**Modified:**
- `packages/shared/src/index.ts`
- `apps/api/src/database/repositories/users.repository.ts`
- `apps/api/src/modules/privacy/privacy.module.ts`
- `apps/api/src/modules/activities/activities.module.ts`
- `apps/api/src/modules/activities/activities.controller.ts`
- `apps/api/src/modules/activities/services/activity-sync.service.ts`
- `apps/api/test/activitySync.unit.spec.ts`
- `apps/api/test/activitySync.integration.spec.ts`
- `apps/mobile/src/features/settings/screens/PrivacyScreen.tsx`

---

## 11. Automated Unit Test Results

| Command | Suites | Passed | Failed | Exit Code |
|---|---:|---:|---:|---:|
| `pnpm --filter @lft-strava/shared test` | 3 | 17 | 0 | `0` |
| `pnpm --filter @lft-strava/api test` *(incl. `privacy.unit.spec.ts` 10/10)* | 9 | 59 | 0 | `0` |
| `pnpm --filter @lft-strava/worker test` | 1 | 3 | 0 | `0` |
| `pnpm --filter @lft-strava/mobile` Jest *(incl. `privacy.spec.ts` 4/4)* | 28 | 134 | 0 | `0` |
| **Total `pnpm test`** | **41** | **213** | **0** | **`0`** |

---

## 12. Build, Typecheck & Lint Results

- `pnpm build` (`shared`, `api`, `worker`): **PASS** (exit code `0`)
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`): **PASS** (exit code `0`) *(fixed `LoadingState` prop `label` → `message` in `PrivacyScreen.tsx` on first pass)*
- `pnpm lint`: **PASS** (exit code `0`)

---

## 13. Live PostgreSQL + PostGIS Integration Test Results

See the dedicated **`LIVE POSTGRESQL / POSTGIS INTEGRATION VERIFICATION`** section below for the verified live run (`7/7` suites, `25/25` tests, exit code `0`).

---

## LIVE POSTGRESQL / POSTGIS INTEGRATION VERIFICATION

> **Integration Status:** **PASS** *(Physical-device QA for Phases 11.3 & 11.4 remains pending; Phase 11.4 is therefore not yet marked fully closed.)*  
> **Verification Date:** `2026-12-30`

### Environment & Service Status
- **Docker Engine:** `29.10.2` (Docker Desktop installed at `%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe`; note: non-interactive subshells terminate child processes on exit, so Docker Desktop + `docker compose up -d` + `test:integration` were executed within a single session).
- **Containers (`docker compose --env-file infrastructure/local/.env -f infrastructure/local/docker-compose.yml ps`):**
  - `lft-strava-postgres` (`postgis/postgis:17-3.5-alpine`): **healthy** (`5433->5432/tcp`)
  - `lft-strava-redis` (`redis:7.4-alpine`): **healthy** (`6379->6379/tcp`)
- **PostgreSQL Version:** `PostgreSQL 17.11 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit`
- **PostGIS Version:** `POSTGIS="3.5.7 0" [EXTENSION] PGSQL="170" GEOS="3.14.1-CAPI-1.20.5" PROJ="9.8.1"`
- **Migration State (`pnpm db:status`):** `001`–`007` applied, `pending: []` (zero new PostgreSQL migrations required).

### Integration Command & Totals
- **Command:** `pnpm --filter @lft-strava/api test:integration`
- **Exit Code:** `0`
- **Duration:** `6.169 s`
- **Suites:** `7 passed, 7 total`
- **Tests:** `25 passed, 25 total`
- **Failed / Skipped:** `0 failed, 0 skipped`

| Suite | Status |
|---|---|
| `test/privacy.integration.spec.ts` | **PASS** |
| `test/activitySync.integration.spec.ts` | **PASS** |
| `test/firebaseAuth.integration.spec.ts` | **PASS** |
| `test/auth.integration.spec.ts` | **PASS** |
| `test/preferences.integration.spec.ts` | **PASS** |
| `test/profiles.integration.spec.ts` | **PASS** |
| `test/database.integration.spec.ts` | **PASS** |

### Specific Phase 11.4 Verification Confirmed Against Live PostgreSQL 17.11 + PostGIS 3.5.7
- **Privacy API (`privacy_settings`):** Default initialization (`followers_only`, `hideRouteStartEnd: true`, `maskRadiusM: 500`, `showOnLeaderboards: true`, `publicProfile: false`), partial updates preserving omitted fields, concurrent partial updates, and strict cross-user isolation.
- **PostGIS Route Masking (`activity_routes`):** Geodesic `ST_Length(raw_geom::geography)` + `ST_LineSubstring` trimming at `200 m`, `500 m`, and `1 km` (`3000 m` route → `2600 m`, `2000 m`, `1000 m` masked), SRID `4326` preserved, `raw_geom` untouched at `3000 m`, short-route suppression (`800 m <= 2 * 500 m` → `masked_geom = NULL`), degenerate zero-length route suppression, and retroactive recomputation on `PATCH`.
- **Route Authorization & Non-Leakage (`PrivacyAccessPolicy`):** Owner receives unmasked route; `only_me`, pending `followers_only` (`status = 'requested'`), stranger, and blocked (`user_blocks`) receive uniform `404`; accepted follower receives masked route with bounding box strictly inside owner's raw bbox; missing `privacy_settings` row and uncomputed `masked_geom` both fail closed (`geometry: null`, `boundingBox: null`, `routeSuppressed: true`); disabling `hideRouteStartEnd` clears `masked_geom` and allows authorized viewer unmasked route.
- **GPS Ingestion Regression:** `activitySync.integration.spec.ts` passed with required `UsersRepository` + `RouteMaskingService` wired into `ActivitySyncService`.
- **Note on earlier `psql` role check:** Initial `psql -U postgres` failed with `role "postgres" does not exist` because the local container uses `POSTGRES_USER=lft_strava` / `POSTGRES_DB=lft_strava_dev` (confirmed via `infrastructure/local/.env.example`); re-running with the configured role succeeded cleanly. No credentials are recorded here.

### Remaining Blockers / Open Items
- **Automated / Live DB Blockers:** **None.**
- **Manual / Pending Items:** Physical-device QA on Samsung Galaxy A35 (`RZCXA031K1X`) for Phase 11.3 and Phase 11.4, plus loop/near-home re-entry masking product decision (Section 17).
- **HTTP-level E2E note:** Integration tests exercise `PrivacyService`, `RouteMaskingService`, `PrivacyAccessPolicy`, and `ActivitySyncService` directly against live PostgreSQL/PostGIS; `JwtAuthGuard` enforcement is covered by existing auth/unit tests rather than a separate live HTTP supertest harness.

---

## 14. Git Commit Hashes (`main`, Not Pushed)

- `750c590` — `feat(shared): add privacy settings and masked route contracts`
- `d0796ae` — `feat(api-privacy): implement PrivacyModule API, PostGIS route masking, and access enforcement`
- `33c0d3c` — `feat(mobile-privacy): connect PrivacyScreen to GET/PATCH /privacy/me`
- `9deb80b` — `test(privacy): add unit, mobile, and PostGIS integration tests`
- *(Followed by the commit adding this report.)*

---

## 15. Remaining Limitations

- Live PostgreSQL + PostGIS integration verification: **PASS** (`7/7` suites, `25/25` tests, exit `0`).
- Loop/out-and-back spatial-radius trimming beyond geodesic path trimming (`ST_LineSubstring`): current implementation matches `PHASE_11_0_IMPLEMENTATION_READINESS.md` (`ST_Length`/`ST_LineSubstring` along geodesic path length). See Section 17.
- Physical-device QA pending for both Phase 11.3 and Phase 11.4.
- `ActivityDetailScreen` on mobile currently uses local SQLite data for the owner's own activities (no live map SDK in v1.0). Non-owner route viewing via `GET /api/v1/activities/:activityId/route` is ready for social/feed phases.

---

## 16. Physical-Device QA Checklist (Pending)

- [ ] Open **Settings → Privacy** on Samsung Galaxy A35 (`RZCXA031K1X`); confirm real settings load from `/api/v1/privacy/me`.
- [ ] Switch `Default visibility` (`Only me` / `Followers only` / `Everyone`) and verify public-exposure warning appears for `Everyone`.
- [ ] Toggle `Hide start and end` off/on and switch radius (`200 m` / `500 m` / `1 km`); verify save confirmation and persistence across back-navigation & cold restart.
- [ ] Toggle `Show on leaderboards` and `Public profile`; confirm values persist after leaving screen and cold restart.
- [ ] Disable network / stop API and tap `Save privacy settings`; confirm honest error displays and **no** false success banner appears.

---

## 17. Outstanding Product Decisions

- **Loop / near-home re-entry masking:** Currently trims `maskRadiusM` strictly along geodesic path length from both start and end (`ST_LineSubstring`, matching `PHASE_11_0_IMPLEMENTATION_READINESS.md`). Confirm before social/feed launch whether future iterations should additionally drop any intermediate point entering a circular `maskRadiusM` zone around the start/end coordinates.
- **Per-activity route masking override:** Not part of the current `activities` or `privacy_settings` schema; global user settings govern all outdoor routes.

**Stopping after Phase 11.4 live verification as instructed. Phase 11.4 physical-device QA remains pending — do not start Phase 11.5 without explicit approval.**
