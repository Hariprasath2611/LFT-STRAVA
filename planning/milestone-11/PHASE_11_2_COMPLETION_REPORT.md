# LFT-STRAVA — Milestone 11, Phase 11.2
## Profiles API & Mobile Integration — Completion Report

> **Status:** **COMPLETE (Automated & Live PostgreSQL Gates PASS — Physical-Device Walkthrough Pending)**  
> **Branch:** `main` (local commits only; **not pushed**)  
> **Scope Basis:** [PHASE_11_0_IMPLEMENTATION_READINESS.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-11/PHASE_11_0_IMPLEMENTATION_READINESS.md) — **zero Phase 11.3+ features started**.

---

## 1. Executive Summary

Phase 11.2 replaces the placeholder `ProfilesModule` and shell `ProfileScreen` / `EditProfileScreen` with a complete, authenticated, ownership-scoped profile experience backed by live PostgreSQL aggregation — reusing existing `UsersRepository`, `AuthRepository`, `AuthApiClient`, and database tables (`001`–`007`) with **zero new database migrations**.

---

## 2. Backend Implementation

- **`GET /api/v1/profiles/me`** (`JwtAuthGuard`): resolves internal `user_id` strictly from verified Firebase ID token, safely backfills missing `user_profiles` / `privacy_settings` rows for legacy accounts, and returns profile metadata + `publicProfile` (read-only from `privacy_settings`) + live `lifetimeStats` without leaking internal fields (`password_hash`, `firebase_uid`).
- **`PATCH /api/v1/profiles/me`** (`JwtAuthGuard`): validates `UpdateProfileDto`, supports `displayName`, `username`, `bio` (explicit `null` clears bio), `experienceLevel`, and `preferredSports` inside a PostgreSQL transaction; catches concurrent `UNIQUE_VIOLATION` (`23505`) on `ux_user_profiles_username_lower` and returns `409 USERNAME_TAKEN`.
- **`GET /api/v1/profiles/username-availability?username=`** (`JwtAuthGuard`): checks format and case-insensitive uniqueness excluding the authenticated user's own `user_id`.

## 3. API Contracts (Shared Package)

Added [profile-contracts.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/profile-contracts.ts) (exported from [index.ts](file:///d:/WORK/LFT-STRAVA/packages/shared/src/index.ts)):
- `PROFILE_LIMITS`, `USERNAME_PATTERN`, `normalizeUsername()`, `validateUsernameFormat()`
- `ProfileLifetimeStats`, `ProfileMeResponse`, `UpdateProfileRequest`, `UsernameAvailabilityResponse`

## 4. Database & Repository Changes

- **Zero new PostgreSQL or SQLite migrations.**
- Extended `AuthRepository.isUsernameTaken(username, executor?, excludeUserId?)` ([auth.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/auth/repositories/auth.repository.ts)) while keeping existing 2-arg callers backward-compatible.
- Extended `UsersRepository` ([users.repository.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/database/repositories/users.repository.ts)) with `getProfileMeRow()` and `getLifetimeActivityStats()` (reusing existing `upsertProfile()` and `getOrCreateDefaultPrivacy()`).

## 5. Username Uniqueness & Race Protection

- Case-insensitive lower-case normalization (`trim().toLowerCase()`) matching unique index `ux_user_profiles_username_lower`.
- Format check: `3–40` chars, `/^[a-z0-9._-]+$/i`.
- Saving your own unchanged username (even with different casing) skips conflict checking cleanly.
- Concurrent `PATCH` collision verified live via `Promise.allSettled` in `profiles.integration.spec.ts` (strictly 1 fulfilled, 1 rejected with `409 ConflictException`).

## 6. Lifetime Activity Statistics

Single parameterized PostgreSQL aggregate query over `activities WHERE user_id = $1 AND deleted_at_utc IS NULL AND processing_status <> 'soft_flagged'`:
- `totalActivities`, `totalActiveSeconds` (`SUM(moving_seconds)`), `totalDistanceMeters` (excludes `gym`)
- Per-sport totals: `runningDistanceMeters`, `walkingDistanceMeters`, `cyclingDistanceMeters`, `hikingDistanceMeters`, `gymSessions`, `swimmingDistanceMeters`
- Verified against all 6 sports, zero-activity users, deleted rows, soft-flagged rows, and cross-user isolation.

## 7. Mobile Integration

- **`ProfilesApi`** ([profilesApi.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/api/profilesApi.ts)): composes shared `AuthApiClient.authenticatedRequest()`.
- **`profileDomain.ts`** ([profileDomain.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/profile/profileDomain.ts)): form validation, minimal diff PATCH builder (with explicit `bio: null` clear), dirty check, duration formatter.
- **`ProfileScreen.tsx`** ([ProfileScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/profile/screens/ProfileScreen.tsx)): live `GET /profiles/me`, loading/error/retry/pull-to-refresh, bio, `Public`/`Private` badge, monogram `Avatar`, real 2×2 lifetime KPI grid + per-sport distance breakdown, zero hardcoded stats.
- **`EditProfileScreen.tsx`** ([EditProfileScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/profile/screens/EditProfileScreen.tsx)): loads current profile, edits name/username/bio/experience level/preferred sports, debounced availability check, duplicate-submit guard, `409` error handling, unsaved-changes `ConfirmDialog`, refreshes `AuthContext.user` + `ProfileScreen` (`profileRevision` in `RootNavigator.tsx`).

---

## 8. Files Created & Modified

**Created:**
- `packages/shared/src/profile-contracts.ts`
- `apps/api/src/modules/profiles/dto/profile.dto.ts`
- `apps/api/src/modules/profiles/profiles.controller.ts`
- `apps/api/src/modules/profiles/profiles.service.ts`
- `apps/api/test/profiles.unit.spec.ts`
- `apps/api/test/profiles.integration.spec.ts`
- `apps/mobile/src/services/api/profilesApi.ts`
- `apps/mobile/src/features/profile/profileDomain.ts`
- `apps/mobile/test/profiles.spec.ts`
- `planning/milestone-11/PHASE_11_2_COMPLETION_REPORT.md`

**Modified:**
- `packages/shared/src/index.ts`
- `apps/api/src/database/repositories/users.repository.ts`
- `apps/api/src/modules/auth/repositories/auth.repository.ts`
- `apps/api/src/modules/profiles/profiles.module.ts`
- `apps/mobile/src/features/auth/AuthContext.tsx`
- `apps/mobile/src/features/profile/screens/ProfileScreen.tsx`
- `apps/mobile/src/features/profile/screens/EditProfileScreen.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`

---

## 9. Automated Test Results

| Command | Suites | Passed | Failed | Exit Code |
|---|---:|---:|---:|---:|
| `pnpm --filter @lft-strava/shared test` | 3 | 17 | 0 | `0` |
| `pnpm --filter @lft-strava/api test` *(incl. `profiles.unit.spec.ts` 8/8)* | 7 | 44 | 0 | `0` |
| `pnpm --filter @lft-strava/worker test` | 1 | 3 | 0 | `0` |
| `pnpm --filter @lft-strava/mobile` Jest *(incl. `profiles.spec.ts` 5/5)* | 26 | 127 | 0 | `0` |
| **Total `pnpm test`** | **37** | **191** | **0** | **`0`** |
| `pnpm --filter @lft-strava/api test:integration` *(live PG 17 + PostGIS 3.5, incl. `profiles.integration.spec.ts` 2/2)* | 5 | 19 | 0 | `0` |

## 10. Build, Lint & Typecheck Results

- `pnpm lint`: **PASS** (exit code `0`)
- `pnpm build` (`shared`, `api`, `worker`): **PASS** (exit code `0`)
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`): **PASS** (exit code `0`)

---

## 11. Known Limitations & Physical-Device Status

- **Physical-device walkthrough pending:** UI verification of `ProfileScreen` & `EditProfileScreen` against the live API on Samsung Galaxy A35 (`RZCXA031K1X`) has **not yet** been executed.
- **Avatar uploads:** Monogram fallback retained intentionally (no external CDN/object-storage vendor selected yet).
- **`publicProfile` editing:** Displayed read-only on `ProfileScreen`; toggling it belongs to **Phase 11.4 (Privacy API)**.
- **Mobile UI component tests:** Unit tests cover `ProfilesApi`, validation, diff building, dirty checking, and formatting; RN screen rendering relies on `tsc`, `eslint`, and device QA (matching repo conventions).

---

## 12. Git Branch, Working Tree & Genuine Commits (`main`, Not Pushed)

- `9df0c7a` — `feat(shared): add profile contracts and username validation helpers`
- `6993b50` — `feat(api-profiles): implement ProfilesModule API, username uniqueness, and lifetime stats`
- `a953ddb` — `feat(mobile-profiles): connect ProfileScreen and EditProfileScreen to Profiles API`
- *(Followed by the commit adding this report.)*

**Stopping after Phase 11.2 as instructed. Awaiting approval before starting Phase 11.3 (Preferences).**
