# LFT-STRAVA — Milestone 10, Phase 4.5
## Full System Verification, Physical Device Testing & Final Acceptance Report

> **Overall Status:** **ALL AUTOMATED, LIVE POSTGRESQL, SCHEDULED RETENTION, CONFIG CLEANUP & CORE/INDOOR/CONFLICT HARDWARE CHECKS PASS — ONLY PHYSICAL-WORLD / MULTI-DEVICE / DESTRUCTIVE-ACCOUNT ITEMS REMAIN `NOT TESTED`**  
> **Branch / Base HEAD:** `main` @ `ba313c6` (plus Phase 4.5 Pass 2 bug-fix & retention commits listed in Section 12)  
> **Acceptance Rule:** Only flows genuinely executed against live PostgreSQL, automated suites, or the USB-connected Samsung Galaxy A35 (`RZCXA031K1X`, `SM_A356E`) are marked `PASS`. Hardware-limited scenarios (physical outdoor GPS walk, `Allow all the time` background location toggle, second physical device, and live destructive deletion of the active test account) remain honestly labeled `NOT TESTED`.

---

## 1. Environment & Device Details

| Item | Observed State | Status |
|---|---|---|
| Git branch | `main` (local commits only; **not pushed**) | `PASS` |
| Phase 4.1–4.4 docs | All present in `planning/milestone-10/` | `PASS` |
| `apps/api/.env` keys | `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` configured (values never printed); `GET /api/v1/auth/providers` returned `firebaseConfigured: true` | `PASS` |
| `apps/mobile/.env` API URL | `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000/api/v1` (gitignored) with persistent `adb reverse tcp:3000 tcp:3000` and `tcp:8081 tcp:8081` | `PASS` |
| Tracked `apps/google-services.json` | **Removed via `git rm apps/google-services.json`** (unused by Firebase JS SDK; zero code references) | `PASS` |
| Docker PostgreSQL + PostGIS & Redis | `lft-strava-postgres` (PG 17 + PostGIS 3.5, DB `lft_strava_dev`, user `lft_strava`) & `lft-strava-redis` (Redis 7.4) healthy; `GET /api/v1/ready` reported PostgreSQL `ok` (`153ms`) and Redis `ok` (`17ms`) | `PASS` |
| Connected Android device (`adb devices`) | Samsung Galaxy A35 (`RZCXA031K1X`, `SM_A356E`, `1080x2340`) via USB with persistent `adb nodaemon server` | `PASS` |
| Second Android device / emulator | Not connected (Device B edits/deletes simulated directly in PostgreSQL) | `NOT TESTED` |

---

## 2. Automated Quality Gate Results (Post-Fix Pass 2)

| Command | Exit Code | Suites | Passed | Failed | Skipped | Status |
|---|---|---|---|---|---|---|
| `pnpm lint` | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm build` (`shared`, `api`, `worker`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/shared`) | `0` | 3 | 17 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/api` unit, incl. `activityRetention.unit.spec.ts` + `GOOGLE_APPLICATION_CREDENTIALS`) | `0` | 6 | 36 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/worker`) | `0` | 1 | 3 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/mobile` Jest + `node:sqlite`, incl. 400/422 delete-cancel regression) | `0` | 24 | 113 | 0 | 0 | `PASS` |
| **Total `pnpm test`** | **`0`** | **34** | **169** | **0** | **0** | **`PASS`** |
| `pnpm --filter @lft-strava/api test:integration` (live PG 17 + PostGIS 3.5 + Redis 7.4, incl. 90-day retention & expired idempotency pruning test) | `0` | 4 | 17 | 0 | 0 | `PASS` |

Integration suites verified live against PostgreSQL 17 + PostGIS 3.5:
- `PASS test/auth.integration.spec.ts`
- `PASS test/activitySync.integration.spec.ts` *(includes 90-day deleted-content purge + expired `sync_idempotency_keys` pruning test)*
- `PASS test/database.integration.spec.ts`
- `PASS test/firebaseAuth.integration.spec.ts`

*Notable warnings (non-fatal):* Node.js `ExperimentalWarning: SQLite` during mobile `node:sqlite` tests; sandbox `.npmrc` read warning (`os error 5`); expected `console.warn` security checks inside `identityMapping.spec.ts`.

---

## 3. Physical-Device Baseline & UI Fix Results (Samsung Galaxy A35 — `RZCXA031K1X`)

| Check | Status | Observed Evidence |
|---|---|---|
| App launch & Firebase Auth session restore | `PASS` | Authenticated session restored cleanly (`p45_home.png`, `p45b_home.png`). Custom app icon verified on Samsung launcher (`p45b_automerge.png`). |
| Firebase ID token → NestJS Firebase Admin SDK → PostgreSQL `users` provisioning | `PASS` | Internal PostgreSQL user `09ad9eaf-6b01-469f-be51-e767a7e4bf4b` (`has_fb = t`). |
| Mobile SQLite migrations on device | `PASS` | Migrations `[6, 7]` verified in `lft_strava_local.db`. |
| `ActivityHistoryScreen` `"1 failed sync"` pill copy (Bug Fix #4) | `PASS` | Visually confirmed red **`1 failed sync`** pill on device (`p45b_history.png`). |
| `ActivityEditModal` safe-area bottom inset (Bug Fix #3, keyboard closed) | `PASS` | Visually confirmed `Cancel` / `Save changes` sit cleanly above Samsung 3-button navigation bar (`p45b_edit_closed.png`). |
| `ActivityEditModal` keyboard avoidance (Bug Fix #3, keyboard open) | `PASS` | Visually confirmed Title input, Notes field, and Visibility pills sit cleanly above soft keyboard (`p45b_edit_kbd.png`). |
| Legacy pre-fix `Phase45Gym` local deletion UI | `PASS` | Delete confirmation clearly labeled `"This local-only workout will be removed from this device and pending uploads will be cancelled."` (`p45b_delete_dlg2.png`); removed from list (`p45b_after_delete_legacy.png`). *Caught Bug Fix #5 (failed 400 create job left blocked pending delete).* |
| Conflict Review screen UI & `Conflicts (1)` filter chip | `PASS` | Red `1 conflict needs review` banner, `Conflicts (1)` chip, comparison cards, `Protected workout data`, and safe action buttons verified (`p45b_hist_reload.png`, `p45b_swim_review.png`, `p45b_410_review.png`). |

---

## 4. Outdoor & Indoor Activity Results

| Area | Automated / SQLite Status | Physical Device Status |
|---|---|---|
| Outdoor GPS (Running, Walking, Cycling, Hiking) | `PASS` (`outdoorGpsEngine.spec.ts` incl. UUID v4 check, `localActivityDetailRepository.spec.ts`, `syncEngine.spec.ts`) | **Permissions & flow verified** (`Precise` foreground prompt `p45b_gps_running.png` + Android `Allow all the time` Settings redirect `p45b_gps_started.png`). **Physical outdoor GPS walk:** `NOT TESTED` (indoor stationary run; no physical movement performed and background permission left user-controlled). |
| Gym (`SyncPassGym`) | `PASS` (`indoorEngineAndDb.spec.ts` incl. UUID v4 check, `conflictReconciliationEngine.spec.ts`) | `PASS` (PostgreSQL row `0f6af202-771f-4392-aa60-d9897b919807`, `version = 3`, `processing_status = ready`; `p45_sync_ok.png`). |
| Swimming (`Phase45Swim`, 25 m pool, 3 laps + undo lap) | `PASS` (`indoorEngineAndDb.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `PASS` — Recorded live 3 laps / 75 m (tested `+ Add lap` ×3, `Undo`, `+ Add lap`), saved (`p45b_swim_saved.png`), synced green `Synced` (`p45b_swim_hist.png`). Verified PostgreSQL: `activities` `67399cf8-53c0-46ea-a06f-16def3c3d47a` (`75 m`, `98s`, `ready`), `swim_sessions` (`25 m`, `3` laps, `130.7 s/100m`), `swim_laps` (`3` ordered rows: `29s`, `1s`, `3s`). |

---

## 5. Offline Sync, Retry & Retention Results

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Local Gym & Swimming create → NestJS + Firebase Auth push sync → PostgreSQL `ready` | `PASS` (`syncEngine.spec.ts`, `syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `PASS` (`SyncPassGym`, `Phase45Swim`, and cloned `ServerSwimTitle` all verified `ready` in PostgreSQL). |
| Metadata update, explicit `null` notes, visibility, version increment | `PASS` (`syncExecution.spec.ts`, `conflictReviewAndManagement.spec.ts`, `activitySync.integration.spec.ts`) | `PASS` (`SyncPassGymLocal` `notes = NULL` at `v3`; cloned `ServerSwimTitle` `visibility = 'everyone'`). |
| Daily `SyncIdempotencyRepository.pruneExpired()` scheduled job | `PASS` (`activityRetention.unit.spec.ts` + live PG `activitySync.integration.spec.ts`) | Server-side (verified via live PostgreSQL test). |
| 90-day deleted-activity child-content purge preserving minimal durable tombstone | `PASS` (`activityRetention.unit.spec.ts` + live PG `activitySync.integration.spec.ts`: 95-day deleted swim loses `swim_laps`/`swim_sessions` & scrubs `title`/`notes`, keeps tombstone; 10-day deleted swim untouched; 2nd run is a clean no-op) | Server-side (verified via live PostgreSQL test). |
| Deleting local-only activity whose `create` failed validation (`400`/`422`) | `PASS` (new regression test in `syncQueueIntegration.spec.ts`) | Bug caught on device (`Phase45Gym`, `p45b_after_delete_legacy.png`) and fixed in code; existing device DB still carries the historical pre-fix row. |
| Timeout retry reusing identical `op_uuid` & `Idempotency-Key` | `PASS` (`syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `NOT TESTED` (fault injection not run on device). |
| Ordered queue (`create -> update -> delete`) without head-of-line blocking | `PASS` (`syncQueueIntegration.spec.ts`, `syncExecution.spec.ts`) | `NOT TESTED` |

---

## 6. Conflict Resolution & Reconciliation Results (Live Hardware + Automated)

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Overlapping field `409 VERSION_CONFLICT` detection & hidden disjoint merge | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `PASS` (Both Gym `p45_conflict_live.png` and Swim `p45b_swim_conflict.png`). |
| Explicit `notes: null` preserved & rendered as `"Cleared (no notes)"` | `PASS` (`conflictContracts.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `PASS` (`p45_review_top.png`, `p45b_back_from_call.png`). |
| **`Keep my version`** resolution end-to-end | `PASS` (`conflictReconciliationEngine.spec.ts`) | `PASS` (`p45_keep_confirm.png`, `p45_keep_done.png`; PG `SyncPassGymLocal` `v3`, `notes = NULL`). |
| **`Use server version`** resolution end-to-end | `PASS` (`conflictReconciliationEngine.spec.ts`) | `PASS` (`p45b_use_srv_dlg2.png`, `p45b_after_use_srv.png`; phone converged to `ServerSwimTitle` with all **3 swim laps preserved**). *Caught Bug Fix #6 (stale conflict row after foreground delta pull).* |
| Delta pull reconciliation from PostgreSQL | `PASS` (`conflictReconciliationEngine.spec.ts`) | `PASS` (Relaunch pulled `Notes: AutoMergeWebNote` from PG `v3` cleanly onto phone `p45b_srv_swim_det.png`). |
| **`410 ACTIVITY_DELETED`** detection & **`Save as new workout`** cloning sport details | `PASS` (`conflictReconciliationEngine.spec.ts`) | `PASS` (`p45b_410_result.png`, `p45b_410_review.png`, `p45b_san_dlg.png`). **PostgreSQL verified:** new row `410d72b0-f4eb-44cb-b809-90a3e1fe5620` (`everyone`, `AutoMergeWebNote`, `v1`, `ready`, **`3` cloned `swim_laps`**); old row `67399cf8-53c0-46ea-a06f-16def3c3d47a` remained tombstoned (`v4`) and showed `"Workout not found"` when navigating back (`p45b_gps_screen.png`). |
| Strict disjoint-field 3-way auto-merge | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` (auto-pull fetched server note first before local title edit completed). |
| `Delete anyway`, `Remove local`, `Dismiss for now` | `PASS` (`conflictReconciliationEngine.spec.ts`, `conflictRepository.spec.ts`) | `NOT TESTED` live (`Dismiss` button triggered accidentally pre-call, revealing Bug #6; `Delete anyway` & `Remove local` rendered in UI). |
| Lazy second-device detail hydration (`GET /activities/:id/details`) | `PASS` (`activitySync.unit.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` (no 2nd physical device). |

---

## 7. Account Isolation & Deletion Results

| Check | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Cross-user isolation on activities, sync queue, conflicts & API | `PASS` (`conflictRepository.spec.ts`, `conflictReconciliationEngine.spec.ts`, `activitySync.integration.spec.ts`) | `NOT TESTED` (single test account on device). |
| Failed server `deleteAccount()` preserves local SQLite rows & session | `PASS` (`authSession.spec.ts`) | `NOT TESTED` |
| Successful server `deleteAccount()` purges strictly deleted user's local rows | `PASS` (`authSession.spec.ts`, `localSnapshotAndCleanup.spec.ts`) | `NOT TESTED` (avoided destructive deletion of active user test account). |

---

## 8. Bugs Found & Fixed Across Phase 4.5 (Pass 1 + Pass 2)

### Pass 1 (Committed in `08f1519`, `b828e66`, `46264d0`)
1. **`GOOGLE_APPLICATION_CREDENTIALS` ignored by NestJS `ConfigService`** (`apps/api/src/config/env.ts`, `firebase-admin.service.ts`).
2. **Non-UUID `clientActivityId` prefixes (`gps-`, `gym-`, `swim-`) rejected with `400 BAD_REQUEST`** (`outdoorGpsEngine.ts`, `indoorManualEngine.ts`).
3. **`ActivityEditModal` overlapped Android 3-button nav bar and soft keyboard** (`ActivityEditModal.tsx`) — **now visually verified on device** (`p45b_edit_closed.png`, `p45b_edit_kbd.png`).
4. **`ActivityHistoryScreen` pill showed `"1 pending sync"` for a failed upload** (`ActivityHistoryScreen.tsx`) — **now visually verified on device** (`p45b_history.png`).

### Pass 2 (Found Live in This Run)
5. **Deleting a local-only workout whose `create` permanently failed validation (`400`/`422`) queued a stuck `delete` job with `serverId: null`:**
   - *Evidence:* Deleting legacy `Phase45Gym` switched the pill from `"1 failed sync"` to `"2 pending sync"` (`p45b_after_delete_legacy.png`).
   - *Fix:* Added `hasOnlyPermanentlyRejectedCreateJob()` in `apps/mobile/src/services/sync/syncQueueRepository.ts` and updated `LocalActivityRepository.softDeleteActivity()` in `apps/mobile/src/services/storage/localActivityRepository.ts` to cancel permanently validation-rejected `create` jobs locally without queuing an unreachable `DELETE`. Added regression test in `apps/mobile/test/syncQueueIntegration.spec.ts`.
6. **Stale conflict row after foreground delta pull caused `Invalid conflict lifecycle transition from "dismissed" to "resolving"`:**
   - *Evidence:* Caught live on Galaxy A35 right after returning from a phone call while viewing `ConflictReviewScreen` (`p45b_use_srv_err.png`).
   - *Fix:* Added identical-state deduplication guards in `apps/mobile/src/services/sync/activityPullSyncService.ts` and `apps/mobile/src/services/sync/activitySyncService.ts` so unchanged conflicts are never churned/dismissed, plus `InvalidConflictTransitionError` recovery/reload in `apps/mobile/src/features/activity/screens/ConflictReviewScreen.tsx`.
7. **Operational Follow-Ups Completed:**
   - Removed unused tracked `apps/google-services.json`.
   - Added `ActivitiesRepository.purgeDeletedActivityContentOlderThan(90)` and daily scheduled `ActivityRetentionService` (`apps/api/src/modules/activities/services/activity-retention.service.ts`) combining `SyncIdempotencyRepository.pruneExpired()` + 90-day deleted-content purge in a single transaction (preserving minimal durable tombstones), verified by both unit and live PostgreSQL integration tests.

---

## 9. Captured Physical-Device Screenshots (Artifact Directory)

- **Pass 1:** `p45_launch.png`, `p45_home.png`, `p45_history.png`, `p45_activity.png`, `p45_gym_sel.png`, `p45_gym_setup.png`, `p45_gym_active.png`, `p45_gym_active2.png`, `p45_gym_workout.png`, `p45_finish_dlg.png`, `p45_saved.png`, `p45_hist_after_gym.png`, `p45_hist_synced.png`, `p45_sync_ok.png`, `p45_detail.png`, `p45_edit_modal.png`, `p45_conflict_detail.png`, `p45_conflict_live.png`, `p45_review_top.png`, `p45_review_bottom.png`, `p45_keep_confirm.png`, `p45_keep_done.png`
- **Pass 2:** `p45b_home.png`, `p45b_history.png` *(`1 failed sync`)*, `p45b_legacy_detail.png`, `p45b_edit_closed.png` *(nav-bar fix verified)*, `p45b_edit_kbd.png` *(keyboard fix verified)*, `p45b_delete_dlg2.png`, `p45b_after_delete_legacy.png` *(caught Bug #5)*, `p45b_swim_setup.png`, `p45b_swim_live.png`, `p45b_swim_laps.png`, `p45b_swim_finish.png`, `p45b_swim_saved.png`, `p45b_swim_hist.png`, `p45b_swim_detail.png`, `p45b_swim_conflict.png`, `p45b_swim_review.png`, `p45b_use_srv_err.png` *(caught Bug #6)*, `p45b_hist_reload.png` *(`Conflicts (1)`)*, `p45b_use_srv_dlg2.png`, `p45b_after_use_srv.png` *(`Use server` verified)*, `p45b_srv_swim_det.png` *(delta pull verified)*, `p45b_410_result.png` *(`410` remote delete)*, `p45b_410_review.png`, `p45b_san_dlg.png` *(`Save as new`)*, `p45b_san_synced.png`, `p45b_gps_screen.png` *(tombstoned row notice)*, `p45b_gps_running.png` *(Precise location prompt)*, `p45b_gps_started.png` *(background permission Settings redirect)*

---

## 10. Remaining Hardware-Only / Disposable-Account Items (Honest `NOT TESTED`)
1. Outdoor physical GPS field walk (Running/Walking/Cycling/Hiking) with `Allow all the time` permission granted by the user.
2. Live two-device sync & lazy detail hydration (requires a second physical Android device or emulator).
3. Live destructive `deleteAccount()` test on a dedicated disposable test account (not executed against the active user account).
4. Optional clean-slate removal of the historical pre-fix `Phase45Gym` SQLite row still sitting on the device (`p45b_after_delete_legacy.png` captured before Bug Fix #5).

---

## 11. Final Acceptance Decision
- **Automated software quality & live PostgreSQL integration:** **READY** (`34/34` suites, `169/169` unit/SQLite tests + `4/4` suites, `17/17` live PostgreSQL tests).
- **Operational readiness:** **READY** (`apps/google-services.json` removed; daily `pruneExpired()` + 90-day deleted-content retention service implemented and verified against live PostgreSQL).
- **Physical Android hardware (Samsung Galaxy A35):** **PASS across Gym, Swimming (3 laps + undo), UI fixes, `409` conflict (`Keep my version` + `Use server version`), delta pull, `410` remote deletion (`Save as new workout` cloning all 3 swim laps), and GPS permission redirect.**
- **Overall Status:** **READY FOR PRODUCT-OWNER SIGN-OFF** (with only the 3 physical-world/multi-device/disposable-account checks in Section 10 remaining `NOT TESTED`).
