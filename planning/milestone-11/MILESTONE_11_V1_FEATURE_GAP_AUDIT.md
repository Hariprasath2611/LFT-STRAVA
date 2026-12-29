# LFT-STRAVA — Milestone 11: Repository & v1.0 Feature Gap Audit

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Repository:** `https://github.com/Hariprasath2611/LFT-STRAVA` (`d:\WORK\LFT-STRAVA`)  
> **Audit Date:** 2026-12-29  
> **Branch / HEAD:** `main` @ `3dee857` (clean working tree; no application code modified during this audit)  
> **Scope Protection:** Approved `v1.0` requirements only ([FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)). **Live map visualization and map integration are explicitly deferred to Version 2.**

---

## 1. Executive Summary

Milestones 01–10 successfully built the **hardest technical foundation** of LFT-STRAVA:
- `pnpm` monorepo (`@lft-strava/shared`, `@lft-strava/api`, `@lft-strava/worker`, `@lft-strava/mobile`), CI workflow (`.github/workflows/ci.yml`), Docker Compose (`PostgreSQL 17 + PostGIS 3.5`, `Redis 7.4`), and migrations `001`–`007`.
- **Firebase Authentication** (JS SDK + Admin SDK + PostgreSQL `firebase_uid` mapping + Android Google Sign-In).
- **Offline-first dual tracking engines** for all **6 Hybrid MVP sports** (`Running`, `Walking`, `Cycling`, `Hiking` GPS; `Gym`, `Swimming` manual) with SQLite WAL persistence, crash recovery, RFC 4122 UUID v4 identifiers, and complete end-to-end **idempotent activity synchronization + conflict resolution + 90-day deleted-content retention**.
- **34/34 unit/SQLite test suites (`169/169` tests)** and **4/4 live PostgreSQL integration suites (`17/17` tests)** passing, plus physical Android verification on **Samsung Galaxy A35 (`RZCXA031K1X`)**.

However, auditing every approved **`v1.0` requirement** against actual source code reveals that **the majority of non-activity v1.0 backend modules and screens are still empty placeholders or missing**:
- Only **`3` of `15` NestJS domain modules** are implemented (`HealthModule`, `AuthModule`, `ActivitiesModule`). The other **`12` modules** (`users`, `profiles`, `gps`, `workouts`, `swimming`, `goals`, `analytics`, `social`, `explore`, `challenges`, `notifications`, `privacy`) are empty `@Module({})` stubs *(with GPS/Gym/Swim sync endpoints living directly inside `ActivitiesModule`)*.
- **Strict v1.0 completion rate: `32.8%` (`22 / 67` requirements `COMPLETE`).**
- An additional `18 / 67` (`26.9%`) are `PARTIALLY COMPLETE`, `25 / 67` (`37.3%`) are `NOT IMPLEMENTED`, `2 / 67` (`3.0%`) are `NOT VERIFIED`, and `0 / 67` (`0.0%`) are `BLOCKED`.

**Critical Launch Gaps Found:**
1. In-app **Delete Account** UI missing (backend + `accountDeletion.ts` + `AuthContext.deleteAccount()` already exist!).
2. **Apple Sign-In** is an unconfigured stub (`unconfiguredAppleFirebaseOAuthAdapter`).
3. **Preferences & Privacy** are in-memory React state only (reset on app restart); server-side **route masking (`masked_geom`, `200 m / 500 m / 1 km`)** is not yet computed or served.
4. **Core non-social product loop** (`Profile` API + real stats, `Home` weekly distance/active time, `Goals` CRUD, `Basic Analytics`, `Personal Records`, `Achievements`, `Activity Details` splits/static charts) is largely missing or hardcoded.
5. **Social, Moderation & Discovery** (`Community` feed, `Friends`/follows, `Report`/`Block` + missing DB tables, `Basic Challenges`, `Explore` people/curated routes, server `Notifications` inbox) are unbuilt.

---

## 2. Repository and Git Baseline

| Check | Result |
|---|---|
| Repository root | `D:/WORK/LFT-STRAVA` |
| Active branch | `main` |
| `HEAD` commit | `3dee857 docs(m10): update Phase 4.5 final report with Pass 2 device and retention evidence` |
| Working tree (`git status --short`) | **Clean** (zero uncommitted modifications prior to creating this report) |
| Remote | `origin https://github.com/Hariprasath2611/LFT-STRAVA.git` (not pushed during audit) |
| Recent milestones on `main` | M10 Phase 4.1–4.5 (`08f1519`, `b828e66`, `46264d0`, `ba313c6`, `fc02403`, `dc3692e`, `588168f`, `c904a1a`, `3dee857`) |
| Application code modified | **None** (audit-only task) |

---

## 3. Documentation Reviewed

- [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md) *(authoritative ratified baseline)*
- [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md)
- [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md) *(lines 1–429)*
- [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md)
- [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md)
- [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md)
- [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md)
- [FIREBASE_AUTHENTICATION.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/FIREBASE_AUTHENTICATION.md)
- [PHASE_4_5_FINAL_VERIFICATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/milestone-10/PHASE_4_5_FINAL_VERIFICATION_REPORT.md)

*(Also inspected `.github/workflows/ci.yml`, `apps/api/database/migrations/001`–`007`, all NestJS modules under `apps/api/src/modules/`, `apps/worker/src/`, `packages/shared/src/`, and mobile source screens/services under `apps/mobile/src/`.)*

---

## 4. Complete v1.0 Feature Status Matrix (`67` Individual Requirements)

### 4.1 Authentication & Account Management (`8` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-AUTH-01` | Email/password registration | `COMPLETE` | `RegisterScreen.tsx`, `firebaseAuthService.ts`, `AuthController` (`/auth/me`, `/auth/sync-profile`), migration `006`, `firebaseAuth.integration.spec.ts` | — |
| `FR-AUTH-02` | Email/password sign-in w/ neutral errors | `COMPLETE` | `LoginScreen.tsx`, `firebaseErrors.ts`, `firebaseAuthService.ts`, `authSession.spec.ts` | — |
| `FR-AUTH-03a` | Google OAuth Sign-In | `PARTIALLY COMPLETE` | `nitroGoogleOAuthAdapter.ts`, `app.config.ts` (Android verified on A35) | Configure iOS reversed client ID scheme; update hardcoded `googleConfigured: false` in `auth.controller.ts:57` |
| `FR-AUTH-03b` | Apple Sign-In (`iOS` parity) | `NOT IMPLEMENTED` | `firebaseOAuthAdapters.ts` (`unconfiguredAppleFirebaseOAuthAdapter`, `isConfigured: false`) | Configure Apple Developer Services ID + Firebase Apple provider + native Sign in with Apple adapter |
| `FR-AUTH-04a` | Forgot / Reset password | `COMPLETE` | `ForgotPasswordScreen.tsx`, `firebaseAuthService.ts` | — |
| `FR-AUTH-04b` | Authenticated Change password UI | `NOT IMPLEMENTED` | Retired `/auth/change-password` returns `410`; no mobile UI | Add `ChangePasswordScreen` using Firebase JS SDK `reauthenticateWithCredential` + `updatePassword` |
| `FR-AUTH-05` | Token refresh & session restore | `COMPLETE` | `AuthContext.tsx`, `firebaseTokenProvider.ts`, `identityMappingStore.ts`, live A35 verified | — |
| `FR-AUTH-06` | Logout w/ unsynced-data warning | `PARTIALLY COMPLETE` | `SettingsScreen.tsx` confirms logout & revokes tokens | Check `syncSummary.totalUnsynced > 0` before logout and warn user in `ConfirmDialog` |

### 4.2 Onboarding & Fitness Profile (`6` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-ONB-01` | Branded `Splash` auth-gate & `Welcome` screen | `PARTIALLY COMPLETE` | `RootNavigator.tsx` auth gate exists | Dedicated `Welcome` landing & fixed-contrast `Splash` onboarding UX |
| `FR-ONB-02` | `Fitness profile` onboarding step | `NOT IMPLEMENTED` | No onboarding stack in `navigation/types.ts` | Build onboarding flow (tier, sports, units, pre-filled name) |
| `FR-ONB-03/04` | `Permissions` primer + `Not now` deferral | `NOT IMPLEMENTED` | Prompts fire directly on GPS start | Build pre-permission primer screen + deferred recovery |
| `CONF-09` | Initial `Fitness goals` onboarding step | `NOT IMPLEMENTED` | Missing from navigation & onboarding | Add skippable starter goals setup step during onboarding |
| `FR-PROF-01..06` | Profile view (real stats) & Edit Profile persistence | `PARTIALLY COMPLETE` | `ProfileScreen.tsx`, `EditProfileScreen.tsx`, DB `user_profiles` (`001`); `ProfilesModule` empty | Implement `ProfilesModule` API (`GET/PATCH /profiles/me`, username uniqueness, avatar upload w/ EXIF strip), wire real stats on `ProfileScreen`, add unsaved-changes guard & email re-verify banner |
| `FR-PROF-03` | Unit preference persistence (`km`/`mi`, `m`/`ft`, `kg`/`lb`) | `PARTIALLY COMPLETE` | `PreferencesContext.tsx` (in-memory `useState` only); DB `user_preferences` (`001`) | Persist preferences to SQLite + sync via `ProfilesModule` API; add `kg`/`lb` Gym mass unit toggle in `SettingsScreen` |

### 4.3 Home Dashboard (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-HOME-01` | Aggregated weekly totals across all 6 sports | `PARTIALLY COMPLETE` | `HomeScreen.tsx` shows real workout count | Compute real weekly distance (`km`/`mi`) and `Active time` instead of hardcoded `0.0` / `—` |
| `FR-HOME-02` | Cached offline load, pull-to-refresh & sync alert | `COMPLETE` | `HomeScreen.tsx`, `ActivityDataContext.tsx` (live A35 verified) | — |
| `FR-HOME-03/04` | Required triggers & Day-1 empty state | `PARTIALLY COMPLETE` | `HomeScreen.tsx` has Settings gear, Start activity, Goals/Recent/Challenges rows | Add visible **Notifications bell** w/ unread badge, **Analytics teaser**, latest workout card, and Day-1 empty state |

### 4.4 Activity Selection & Navigation (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-SEL-01..03` | Dual-engine 2×3 picker (zero GPS for indoor) | `COMPLETE` | `ActivityOverviewScreen.tsx` (live A35 verified) | — |
| `FR-SEL-04..06` | Live GPS readiness, remember last sport & back | `PARTIALLY COMPLETE` | GPS/Indoor badges shown | Add pre-start GPS accuracy/acquiring badge for outdoor sports & persist last-selected sport |

### 4.5 Outdoor GPS Recording (`5` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-GPS-01` | Crash-resilient local telemetry log & recovery | `COMPLETE` | `outdoorGpsEngine.ts`, `localGpsPointRepository.ts`, `outdoorGpsEngine.spec.ts` | — |
| `FR-GPS-02` | Background tracking & Foreground Service / Live Activity | `NOT VERIFIED` | `backgroundLocationTask.ts`, `app.config.ts`, Android permission prompt & redirect verified (`p45b_gps_running.png`, `p45b_gps_started.png`) | Complete live outdoor field walk with `Allow all the time` permission granted; evaluate iOS Live Activity (`Q-18`) |
| `FR-GPS-03/04` | GPS filtering, pause/resume & signal-loss recovery | `COMPLETE` | `gpsCalculations.ts`, `outdoorGpsEngine.ts`, `LiveTrackingScreen.tsx`, `outdoorGpsEngine.spec.ts` | — |
| `FR-GPS-05` | Finish/discard confirmations + in-app `Screen Lock` | `PARTIALLY COMPLETE` | `ConfirmDialog` + Android hardware Back guard in `LiveTrackingScreen.tsx` | Add in-app **Screen Lock** toggle (`REC-02`) |
| `FR-GPS-06/07` | Offline recording & idempotent batch upload queue | `COMPLETE` | `syncPayloadBuilder.ts`, `activitySyncService.ts`, UUID v4 fix (`b828e66`), live PG `activitySync.integration.spec.ts` | — |

### 4.6 Gym Workout Recording (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-IND-01/02` | Manual Gym session, catalog, sets/reps/weight/BW, rest timer, offline sync | `COMPLETE` | `indoorManualEngine.ts`, `GymSetupScreen.tsx`, `GymWorkoutScreen.tsx`, `indoorEngineAndDb.spec.ts`, live A35 `SyncPassGym` verified | — |
| `FR-IND-GYM-CUST` | Create custom exercise | `NOT IMPLEMENTED` | Only built-in `exerciseCatalog.ts` found | Add `Create custom exercise` form & SQLite/PG persistence (`exercises_catalog`) |
| `FR-IND-05` | Edit/delete completed Gym sessions (incl. sets/reps/weight) | `PARTIALLY COMPLETE` | Title/notes/visibility edit & delete work end-to-end | Add post-completion exercise/set/rep/weight editor + volume recomputation |

### 4.7 Swimming Recording (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-IND-03` | Pool timer, presets/custom (`m`/`yd`), lap counter (`+1`/undo), auto distance, pace, PG sync | `COMPLETE` | `SwimmingSetupScreen.tsx`, `SwimmingSessionScreen.tsx`, live A35 `Phase45Swim` (3 laps + undo + PG `swim_sessions`/`swim_laps`) verified | — |
| `FR-IND-SWIM-QM` | Quick Manual Post-Swim Entry | `NOT IMPLEMENTED` | Only live timer mode in `SwimmingSetupScreen.tsx` | Add retroactive manual log mode (pool length + laps/distance + duration) |
| `FR-IND-05-SWIM` | Edit/delete completed Swim sessions (incl. pool/laps) | `PARTIALLY COMPLETE` | Title/notes/visibility edit & delete work end-to-end | Add post-completion pool length/laps/duration editor + pace recomputation |

### 4.8 Activity History & Details (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-HIST-01/03/04` | Unified merged history (`synced`/`pending`/`failed`/`conflict`), sport chips, `Retry sync` | `COMPLETE` | `ActivityHistoryScreen.tsx`, live A35 verified (`p45b_history.png`, `p45b_hist_reload.png`) | — |
| `FR-HIST-02-SRCH` | History search by title/notes & pagination | `PARTIALLY COMPLETE` | Sport filter chips + `Conflicts (N)` implemented | Add title/notes search input, date filter & cursor pagination |
| `FR-DET-01/02/04` | Sport-specific details (splits, static labeled charts, est. calories, PR tag, edit/delete) | `PARTIALLY COMPLETE` | `ActivityDetailScreen.tsx`, `ActivityDetailSections.tsx`, `ActivityEditModal.tsx` (live A35 verified; **live map deferred to v2**) | Add **all `km`/`mi` splits list** (incl. partial split), **static labeled pace/elevation charts w/ axes & units**, `est.` calories, and PR badge |

### 4.9 Activity Synchronization (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `SYNC-01` | Idempotent push sync (`POST/PATCH/DELETE`, GPS/Gym/Swim) w/ UUID v4 & `Idempotency-Key` | `COMPLETE` | `ActivitiesController`, `ActivitySyncService`, `SyncIdempotencyRepository`, live PG + A35 verified | — |
| `SYNC-02` | Delta pull (`updatedSinceUtc`, `includeDeleted`, cursor) & lazy detail hydration | `COMPLETE` | `activityPullSyncService.ts`, `activityDetailHydrationService.ts`, `GET /activities/:id/details`, delta pull live A35 verified | — |
| `SYNC-03` | Deletion & retry resilience (`400`/`422` rejected-create cancel, backoff, crash reset) | `COMPLETE` | `syncQueueRepository.ts`, `localActivityRepository.ts`, `syncQueueIntegration.spec.ts` (`588168f`) | — |

### 4.10 Conflict Resolution (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `CONF-RES-01` | `409` & `410` detection, snapshot validation, protected sport data | `COMPLETE` | `activitySyncService.ts`, `activityPullSyncService.ts`, live A35 `409` + `410` verified | — |
| `CONF-RES-02` | Strict 3-way disjoint metadata auto-merge & explicit `notes: null` | `COMPLETE` | `conflict-contracts.ts`, `conflictReconciliationEngine.spec.ts`, live A35 `Cleared (no notes)` verified | — |
| `CONF-RES-03` | Conflict Review UI & all resolution actions + stale-conflict reload | `COMPLETE` | `ConflictReviewScreen.tsx`, `conflictResolutionService.ts` (`c904a1a`); `keep_local`, `use_server`, `save_as_new` live A35 verified | — |

### 4.11 Basic Analytics (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-ANLY-01/03` | `Week`/`Month` KPI summary across all 6 sports & sport filter | `NOT IMPLEMENTED` | DB `activity_period_rollups` (`003`); `AnalyticsModule` empty; zero mobile screen | Implement `AnalyticsModule` API + rollup writer + `AnalyticsScreen` *(interactive tooltips deferred to `v1.1`)* |
| `FR-ANLY-02` | Static labeled bar charts w/ axes, units & date ticks | `NOT IMPLEMENTED` | No charting library or chart component installed | Select lightweight RN/SVG chart lib & render static labeled charts |

### 4.12 Personal Records (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-PR-01..03` | Core PR auto-detection & display (`1k/5k/10k`, longest per sport incl. `swim`) | `NOT IMPLEMENTED` | DB `personal_records` (`003`); zero service, API, or UI | Implement PR calculator, API endpoint, & `PersonalRecordsScreen` |
| `FR-PR-04/05` | PR recomputation on edit/delete & GPS anomaly exclusion | `NOT IMPLEMENTED` | Zero implementation | Wire recompute on edit/delete + anomaly guard |

### 4.13 Goals and Progress (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-GOAL-01/02` | Goals CRUD modal sheet & auto progress rollups | `NOT IMPLEMENTED` | DB `goals` (`003`); `GoalsModule` empty; `GoalsScreen` is a shell (`"Goal creation is coming soon."`) | Implement `GoalsModule` CRUD/rollup API + modal sheet (no `Daily steps` until `v1.1`) |
| `FR-GOAL-04` | Unit-aware progress bars & validation | `NOT IMPLEMENTED` | No goal forms or progress bars wired | Enforce `> 0` validation & `km`/`mi` conversion |

### 4.14 Community Feed (`3` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-SOC-01/02/04` | Paginated feed (`Feed`/`Friends`/`Challenges`), 3 separate buttons, server visibility filter | `NOT IMPLEMENTED` | DB `reactions`/`comments` (`003`); `SocialModule` empty; no `Community` tab or feed screen | Implement `SocialModule` feed API + `Community` UI |
| `FR-SOC-03` | Server-side masked route thumbnails/polylines in feed/details | `NOT IMPLEMENTED` | DB `activity_routes.masked_geom` (`002`); zero masking logic | Implement server-side PostGIS masking service |
| `FR-SOC-05` | Reactions (`like`/`fire`/`clap`), comments (delete own), **Report & Block** moderation | `NOT IMPLEMENTED` | DB `reactions`/`comments`/`user_blocks` (`003`); **missing `reports` & `audit_logs` tables** | Add migration `008` (`reports`, `audit_logs`), moderation endpoints, & UI controls |

### 4.15 Friends and Following (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-FRD-01/02` | `Following`/`Followers` tabs, explicit buttons, private-profile approval | `NOT IMPLEMENTED` | DB `follows` (`003`); `SocialModule` empty; zero mobile screen | Implement follow/approve/remove API + UI |
| `FR-FRD-03/04` | Mutual block list & enforcement | `NOT IMPLEMENTED` | DB `user_blocks` (`003`); zero API or UI | Enforce blocks across feed/comments/search/profiles + blocked users UI |

### 4.16 Basic Challenges (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-CHAL-01..03` | Challenge catalog, join/leave, eligible-sport progress & units | `NOT IMPLEMENTED` | DB `challenges`/`challenge_participants` (`003`); `ChallengesModule` empty; `ChallengesScreen` is a shell | Implement `ChallengesModule` API + progress rollup + enroll/leave UI |
| `FR-CHAL-04/05` | Basic participant standings w/ `You` highlight & leaderboard privacy opt-out | `NOT IMPLEMENTED` | `is_hidden_from_leaderboard` column exists (`003`); zero API or UI | Enforce opt-out server-side *(advanced scopes/filters deferred to `v1.1`)* |

### 4.17 Achievements (`1` requirement)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-ACH-01..03` | Core milestone badges, earned dates & `Records` link | `NOT IMPLEMENTED` | **Zero DB table**, zero API, zero mobile screen | Add migration (`badges`, `user_achievements`), idempotent evaluator, & `AchievementsScreen` |

### 4.18 Notifications (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-NOTIF-02` | Local offline `Sync pending` & conflict merge in inbox | `COMPLETE` | `NotificationsScreen.tsx` verified cleanly | — |
| `FR-NOTIF-01/03..05` | Server-backed in-app notification inbox, read/unread, deep links & bell badge | `NOT IMPLEMENTED` | **Zero DB table**; `NotificationsModule` empty; no bell icon on `HomeScreen` | Add `notifications` table, API, unread count & `Home` bell icon *(FCM/APNs push deferred to `v1.1`)* |

### 4.19 Explore — People Discovery & Curated Routes (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-EXP-PEOPLE` | Athlete search (`name`/`@username`, non-blocked) & follow actions | `NOT IMPLEMENTED` | `ExploreModule` empty; `ExploreScreen` search is local-only placeholder | Implement `GET /explore/people` using existing `pg_trgm` indexes (`001`) + wire `ExploreScreen` |
| `FR-EXP-ROUTES` | Curated routes catalog & distance/elevation summaries *(live map deferred to v2)* | `NOT IMPLEMENTED` | DB `curated_routes` (`002`); `ExploreModule` empty; `ExploreScreen` empty shell | Implement `GET /explore/routes` + seed catalog + summary cards (no live map!) |

### 4.20 Privacy & Security (`4` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-PRIV-01` | Server-side visibility enforcement & picker UI | `PARTIALLY COMPLETE` | Owner routes return `404` for non-owners; `PrivacyModule` empty; `PrivacyScreen` visibility is static text | Implement `PrivacyModule` API, visibility picker modal, & central viewer access policy |
| `FR-PRIV-02/03` | Server-side route masking (`200 m / 500 m / 1 km`, default `500 m`) | `PARTIALLY COMPLETE` | DB `privacy_settings` & `masked_geom` columns + UI buttons exist | Implement PostGIS start/end trim pipeline & persist settings to backend |
| `FR-PRIV-04/06` | Native Switches, `Reduce motion` persistence, Terms & Privacy Policy | `PARTIALLY COMPLETE` | `ToggleRow` native Switch & in-memory `Reduce motion` exist | Persist flags; add Terms & Privacy Policy screens/links |
| `NFR-SEC-01..06` | SecureStore, Firebase Admin SDK, Helmet, Throttler, sanitized logs, EXIF stripping | `PARTIALLY COMPLETE` | All present except avatar upload & EXIF stripping | Add EXIF stripping when avatar upload ships |

### 4.21 Account Deletion & Data Retention (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `FR-AUTH-07` | In-app multi-step `Delete account` UI wired to backend | `PARTIALLY COMPLETE` | `DELETE /api/v1/auth/account`, `accountDeletion.ts`, `AuthContext.deleteAccount()` + tests exist; **zero UI entry** | Add multi-step `Delete account` flow in `SettingsScreen` (store compliance blocker!) |
| `RET-01` | Daily `pruneExpired()` + 90-day deleted-content purge (keep minimal tombstone) | `COMPLETE` | `ActivityRetentionService` (`dc3692e`), unit + live PG verified | — |

### 4.22 Cross-Platform Readiness (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `NFR-PLAT-01a` | Android build, safe areas, keyboard avoidance, icon, A35 baseline | `COMPLETE` | Verified across Phase 4.5 Pass 1 & Pass 2 | — |
| `NFR-PLAT-01b` | iOS build, `Q-18` minimum target evaluation, Apple Sign-In & device QA | `NOT VERIFIED` | CNG `app.config.ts` prepared; `ios.deploymentTarget` open per `Q-18` | Evaluate `iOS 15+` vs `16.1+`, run macOS/EAS iOS build & device QA |

### 4.23 Production Reliability (`2` requirements)
| ID | Requirement | Status | Key Evidence | Missing / Next Action |
|---|---|---|---|---|
| `NFR-REL-01/02` | Health/readiness, structured logging, CI, ErrorBoundary, unit/PG tests | `COMPLETE` | `/health`, `/ready`, `.github/workflows/ci.yml`, `ErrorBoundary.tsx`, `34` unit + `4` live PG suites | — |
| `NFR-OBS-01/02` | Crash reporting/telemetry SDK, staging/prod CD & `Q-10`/`Q-17` legal sign-off | `NOT IMPLEMENTED` | No Sentry/Crashlytics, no staging/prod manifests | Wire crash reporting, staging/prod deploy config, confirm legal `Q-10`/`Q-17` |

---

## 5. Detailed Incomplete Requirements Summary

### Critical (Launch / Store-Approval Blockers)
- `FR-AUTH-07` — Missing **in-app `Delete account` UI** (wiring `AuthContext.deleteAccount()` is fast and high-impact!).
- `FR-AUTH-03b` — Missing **Sign in with Apple** (mandatory on iOS when offering Google Sign-In).
- `FR-SOC-05` — Missing **UGC `Report` & `Block` moderation** (Play Store / App Store requirement once Community launches).
- `FR-PRIV-02/03` — Missing **server-side PostGIS route masking** (`200 m / 500 m / 1 km`, default `500 m`) before exposing any route to another user.
- `FR-AUTH-04b` — Missing **Change password UI** in `Settings → Account`.

### High (Core v1.0 Product Loop)
- `FR-PROF-01..06` / `FR-PROF-03` — Empty `ProfilesModule`, unpersisted `PreferencesContext` (`useState` only), missing `kg`/`lb` toggle, hardcoded `ProfileScreen` stats.
- `FR-HOME-01` / `FR-HOME-03/04` — Hardcoded `0.0` weekly distance & `—` active time on `HomeScreen`; missing bell icon & `Analytics` teaser.
- `FR-GOAL-01/02` / `FR-GOAL-04` — Empty `GoalsModule` & shell `GoalsScreen`.
- `FR-ANLY-01/02/03` — Empty `AnalyticsModule` & missing `AnalyticsScreen` / static labeled charts.
- `FR-PR-01..05` — Missing `Personal Records` engine, API & UI.
- `FR-DET-01/02/04` — Missing full splits list, static labeled pace/elevation charts, `est.` calories & PR tags.
- `FR-IND-GYM-CUST`, `FR-IND-SWIM-QM`, `FR-IND-05` — Custom gym exercise, quick manual swim entry, post-completion detail editing.
- `FR-GPS-05` — Missing in-app `Screen Lock` toggle on `LiveTrackingScreen`.

### Medium (Social, Discovery, Gamification & Onboarding)
- `FR-SOC-01..05`, `FR-FRD-01..04`, `FR-CHAL-01..05`, `FR-ACH-01..03`, `FR-NOTIF-01/03..05`, `FR-EXP-PEOPLE`, `FR-EXP-ROUTES`.
- `FR-ONB-01..04`, `CONF-09` (dedicated onboarding flow with starter goals & permission primer).
- `FR-HIST-02-SRCH`, `FR-SEL-04..06`, `FR-AUTH-06` (unsynced-data logout warning).
- `NFR-OBS-01/02` (crash reporting, staging/prod CD, `Q-10`/`Q-17`).

---

## 6. Unverified Requirements (`NOT VERIFIED`)

1. **`FR-GPS-02` — Outdoor GPS Background Tracking Field Walk:** Foreground permission prompt and Android `Allow all the time` Settings redirect verified on Samsung Galaxy A35 (`p45b_gps_running.png`, `p45b_gps_started.png`), but no physical outdoor walk with locked screen (`15+ min`) or post-walk `activity_gps_points` sync has been recorded yet.
2. **`NFR-PLAT-01b` — iOS Build, `Q-18` Target & Device QA:** CNG config exists in `app.config.ts`, but no iOS build, `iOS 15.0+` vs `16.1+` decision (`Q-18`), or physical iPhone QA has been executed.

*(Also note from Phase 4.5: live two-device sync/hydration and live destructive `deleteAccount()` on a disposable account remain untested on physical hardware.)*

---

## 7. Security and Architecture Findings

1. **Architecture alignment — `12` placeholder NestJS modules:** Only `HealthModule`, `AuthModule`, and `ActivitiesModule` have real code. `gps`, `workouts`, and `swimming` sync endpoints were consolidated into `ActivitiesModule` (clean and working, though the empty sibling modules should either be removed or documented as deprecated placeholders).
2. **Hardcoded `googleConfigured: false`:** [auth.controller.ts](file:///d:/WORK/LFT-STRAVA/apps/api/src/modules/auth/auth.controller.ts#L57) still reports `googleConfigured: false` even though Android Nitro Google Sign-In is live.
3. **Missing database tables for v1.0 scope:** Migrations `001`–`007` do **not** yet define `badges` / `user_achievements`, `notifications`, `reports`, or `audit_logs`.
4. **In-memory preferences:** [PreferencesContext.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/preferences/PreferencesContext.tsx) loses `km`/`mi`, `Reduce motion`, `hideRouteStartEnd`, and `maskRadiusM` on every app restart; `showOnLeaderboards` and `publicProfile` live inside `PrivacyScreen` component state and reset on Back!
5. **Privacy masking gap:** `activity_routes.masked_geom` exists in PostgreSQL (`002`), but zero code computes or strips the `200 m / 500 m / 1 km` radius yet. **Do not enable public/feed route sharing until server-side masking is implemented and integration-tested.**
6. **Legacy device test row:** Historical pre-fix `Phase45Gym` SQLite row remains on the developer's Galaxy A35 (`client_activity_id = gym-f7f8afed-...`); bug fix `588168f` prevents future stuck deletes.
7. **Worker scope:** `apps/worker` currently runs only `system-connectivity` queue; daily retention runs inside `apps/api`'s `ActivityRetentionService` (safe and tested, zero extra DB dependency duplication).
8. **CI gap:** `.github/workflows/ci.yml` runs `build`, `typecheck`, `lint`, and `test`, but does **not** run `test:integration` against a PostgreSQL/PostGIS + Redis service container yet.
9. **Navigation discrepancy:** Approved baseline (`REC-03`) calls for a `Community` tab (`Feed`/`Friends`/`Challenges`), whereas current `MainTabs` renders `Home`, `Explore`, `Activity`, `Challenges`, `Profile` (no `Community` tab yet).
10. **Docs hygiene:** `planning/architecture/FIREBASE_AUTHENTICATION.md` still notes `google-services.json` / unconfigured OAuth as pre-setup notes; `apps/google-services.json` was already removed in `fc02403`.

---

## 8. Automated Testing Status

| Workspace / Suite | Suites | Tests | Status |
|---|---:|---:|---|
| `@lft-strava/shared` | 3 | 17 | `PASS` *(from Phase 4.5 Pass 2)* |
| `@lft-strava/api` (unit) | 6 | 36 | `PASS` *(from Phase 4.5 Pass 2)* |
| `@lft-strava/worker` | 1 | 3 | `PASS` *(from Phase 4.5 Pass 2)* |
| `@lft-strava/mobile` (Jest + `node:sqlite`) | 24 | 113 | `PASS` *(from Phase 4.5 Pass 2)* |
| **Total unit/SQLite** | **34** | **169** | **`PASS`** |
| `@lft-strava/api` (`test:integration`, live PG 17 + PostGIS 3.5 + Redis 7.4) | 4 | 17 | `PASS` *(from Phase 4.5 Pass 2)* |

*Test coverage gaps:* Zero tests exist yet for `Profiles`, `Privacy` masking, `Goals`, `Analytics`, `Personal Records`, `Achievements`, `Social`/`Friends`/`Moderation`, `Challenges`, `Notifications` API, `Explore`, or mobile UI flows for `Delete account` / `Change password` / `Apple Sign-In`.

---

## 9. Physical-Device Verification Status

- **Android (`Samsung Galaxy A35`, `RZCXA031K1X`):** **Verified** for Firebase Auth, SQLite v6/v7 migrations, Gym + Swimming (3 laps + undo) end-to-end sync, `409 VERSION_CONFLICT` (`Keep my version`, `Use server version`), delta pull, `410 ACTIVITY_DELETED` (`Save as new workout` cloning 3 laps), UI safe-area/keyboard fixes, `1 failed sync` pill, custom icon, and GPS permission Settings redirect.
- **Still pending on hardware:** Live outdoor GPS field walk (`15+ min` locked screen), second physical device hydration test, live destructive `deleteAccount()` on disposable account, and any iOS hardware verification.

---

## 10. External Dependencies and Blockers

1. **Apple Developer Account + macOS / EAS Build** — Required for `Sign in with Apple` (`FR-AUTH-03b`), iOS Google OAuth URL scheme, `Q-18` verification, and physical iOS testing.
2. **Legal / Compliance Sign-off (`Q-10`, `Q-17`)** — Account deletion grace window (`30-day` vs immediate purge), copy locale (`en-GB` vs `en-US`), minimum age policy (`13+`/`16+`), and final `Terms of Service` / `Privacy Policy` text.
3. **Production Infrastructure & Crash Reporting Vendors** — Hosting/managed PostgreSQL+PostGIS+Redis, object storage/CDN (for avatar uploads), transactional email provider, and crash reporting SDK (Sentry/Crashlytics).
4. **Physical Environment / 2nd Device** — Needed for outdoor GPS walk test and live multi-device hydration QA.

---

## 11. Evidence-Based v1.0 Completion Percentage

**Calculation Method:** Strict requirement-level completion — **only** requirements classified `COMPLETE` count toward the numerator (`PARTIALLY COMPLETE`, `NOT IMPLEMENTED`, `NOT VERIFIED`, and `BLOCKED` receive **`0`** credit, matching the audit rule never to inflate partial work).

$$\text{v1.0 Strict Completion} = \frac{22}{67} = \mathbf{32.8\%}$$

| Classification | Count | Share of `67` |
|---|---:|---:|
| **`COMPLETE`** | **22** | **32.8%** |
| **`PARTIALLY COMPLETE`** | **18** | **26.9%** |
| **`NOT IMPLEMENTED`** | **25** | **37.3%** |
| **`NOT VERIFIED`** | **2** | **3.0%** |
| **`BLOCKED`** | **0** | **0.0%** |
| **Total Approved v1.0 Requirements Audited** | **67** | **100.0%** |

> *Context:* Although `32.8%` are fully `COMPLETE`, **Core Platform + Auth + All 6 Tracking Engines + Sync + Conflict Resolution + Retention** are already built (`40 / 67 = 59.7%` either complete or partially built). Remaining work is predominantly straightforward CRUD/API/UI modules sitting on top of the already-created PostgreSQL schema (`001`–`003`).

---

## 12. Prioritized Remaining-Work Backlog

1. **P0 — Compliance & Core Loop Foundations**
   - In-app `Delete account` multi-step UI (wired to existing `AuthContext.deleteAccount()`).
   - `Change password` UI (`Settings → Account`) + Logout unsynced-data warning (`FR-AUTH-06`).
   - Persisted `PreferencesContext` (SQLite + backend `user_preferences` / `privacy_settings`) + `kg`/`lb` toggle.
   - `ProfilesModule` API + real `ProfileScreen` stats + working `EditProfileScreen` (w/ username uniqueness, unsaved dialog, avatar EXIF strip).
   - `PrivacyModule` API + centralized `PrivacyAccessPolicy` + **server-side PostGIS route masking (`200 m / 500 m / 1 km`, default `500 m`)** + visibility picker modal + Terms/Privacy Policy links.
   - Update `HomeScreen` with real weekly distance/active time, bell icon + unread badge, latest activity card, and `Analytics` teaser.
2. **P0 — Personal Fitness Intelligence (v1.0 Scope)**
   - `GoalsModule` API + `GoalsScreen` CRUD modal sheet + unit-aware progress bars.
   - `AnalyticsModule` API + `activity_period_rollups` updates + `AnalyticsScreen` (`Week`/`Month` + static labeled charts).
   - `Personal Records` engine, API & screen (incl. `Longest swim` + delete recomputation + anomaly guard).
   - `ActivityDetailScreen` upgrades: full `km`/`mi` splits, static labeled pace/elevation charts, `est.` calories, PR badge.
   - Tracking polish: Gym custom exercise & post-complete edit; Swim quick manual log & post-complete edit; GPS in-app `Screen Lock` toggle; History search/date/pagination.
3. **P0 — Social, Challenges, Achievements, Notifications & Explore**
   - Migration `008`: `notifications`, `badges`, `user_achievements`, `reports`, `audit_logs`.
   - `SocialModule`: `Community` sub-tabs (`Feed`/`Friends`/`Challenges`), 3 separate engagement buttons, reactions, comments, follows + private-profile approval, **Report & Block** moderation.
   - `ChallengesModule`: catalog, join/leave, eligible-sport rollups, basic standings w/ `You` highlight & opt-out.
   - `Achievements`: idempotent badge evaluator + `AchievementsScreen` + `Records` link.
   - `NotificationsModule`: server inbox + read/unread + deep links + `Home` bell count.
   - `ExploreModule`: people search (`pg_trgm`) + seeded curated routes summary cards (**no live map!**).
4. **P0 — Onboarding, Cross-Platform & Production Readiness**
   - Onboarding flow (`Splash` / `Welcome` / `Fitness profile` / starter `Goals` / `Permissions` primer).
   - Apple Sign-In (`FR-AUTH-03b`) + iOS Google OAuth scheme + `Q-18` minimum iOS evaluation + iOS QA.
   - Crash reporting/telemetry SDK, CI PostgreSQL integration job, staging/prod deployment, `Q-10`/`Q-17` legal confirmation.

---

## 13. Recommended Implementation Sequence

1. **Milestone 11 — Account Safety, Profiles, Preferences, Privacy & Home Rollups** *(highest ROI; completes core single-player loop & store deletion blocker!)*
2. **Milestone 12 — Goals, Basic Analytics, Personal Records & Activity Details Polish** *(full splits, static charts, Gym/Swim manual/edit polish, GPS Screen Lock)*
3. **Milestone 13 — Community, Friends, Moderation, Explore, Basic Challenges, Achievements & Notifications** *(adds migration `008` + social APIs & UI; zero live maps)*
4. **Milestone 14 — Onboarding Flow, Apple Sign-In, iOS Readiness (`Q-18`), Production Observability & Final v1.0 Release QA** *(incl. live outdoor GPS field walk & 2-device QA)*

---

## 14. Proposed Exact Milestone 11 Scope

Keep Milestone 11 tightly focused, shippable, and completely free of maps/social bloat:

1. **In-app `Delete account` flow** in `SettingsScreen` (multi-step confirmation wired to existing `AuthContext.deleteAccount()`).
2. **`Change password` screen** (`Settings → Account`) using Firebase JS SDK + **logout unsynced-data warning**.
3. **Fix `googleConfigured`** in `AuthController.getProviders()` to reflect actual config cleanly.
4. **Persisted `PreferencesContext`** (SQLite + `ProfilesModule` / `PrivacyModule` sync) + **`kg`/`lb` Gym mass unit toggle** + Terms/Privacy Policy links.
5. **`ProfilesModule` backend API** (`GET/PATCH /profiles/me`, username uniqueness, lifetime stats, preferences) + wire real stats in `ProfileScreen` & real save in `EditProfileScreen`.
6. **`PrivacyModule` backend API + server-side PostGIS route masking (`200 m / 500 m / 1 km`, default `500 m`)** + `Activity visibility` picker modal on `PrivacyScreen` (persisting `showOnLeaderboards` & `publicProfile`).
7. **Live `HomeScreen` weekly rollups** (real weekly distance + active time across all 6 sports, latest activity card, visible `Notifications` bell icon) + History search bar.
8. **Unit + live PostgreSQL integration tests** covering profiles, preferences, privacy settings, and start/end route masking geometry!

---

## 15. Explicit Out-of-Scope Features (Protected Outside v1.0)

Per [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md) and explicit Milestone 11 instruction:
- ❌ **Live map visualization and map integration** *(explicitly deferred to **Version 2**; existing GPS recording stays intact)*
- ❌ Health Connect & Apple Health step synchronization (`v1.1`)
- ❌ Advanced leaderboards (`Friends`/`All` scopes, podium views) & expanded challenge filters (`v1.1`)
- ❌ Advanced analytics, deterministic `Performance score · Experimental` & interactive tooltip/zoom charts (`v1.1`)
- ❌ Remote push notifications (FCM/APNs) & Data Export (`JSON`/`CSV`/`GPX`) (`v1.1`)
- ❌ AI coaching & training plans (`Phase 2+`)
- ❌ Wearable integrations (BLE HR/cadence, Garmin/Polar/Coros/Fitbit/Watch companion) (`Phase 2+`)
- ❌ Advanced route navigation, offline map tiles & advanced GPS intelligence (`Phase 2+`)

---

## 16. Final Audit Conclusion

LFT-STRAVA has a **rock-solid, production-oriented core engineering foundation** (auth, dual offline engines for all 6 sports, PostGIS storage, idempotent sync, conflict resolution, and retention), verified by **`169` automated unit/SQLite tests, `17` live PostgreSQL integration tests, and live Samsung Galaxy A35 testing**. However, at **`32.8%` strict v1.0 completion (`22 / 67` complete)**, the product is **not yet ready for v1.0 launch** because most user-facing v1.0 modules (Delete Account UI, Apple Sign-In, Profiles, Privacy masking API, Goals, Analytics, PRs, Community/Moderation, Challenges, Achievements, Notifications inbox, and Explore) still need implementation.

Proceeding next with the focused **Milestone 11 scope** (Section 14) will close the biggest compliance and core single-player gaps cleanly without duplicating existing Milestone 01–10 infrastructure.
