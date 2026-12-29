# LFT-STRAVA — Milestone 10, Phase 4.5
## Full System Verification, Physical Device Testing & Final Acceptance Report

> **Overall Status:** **AUTOMATED & LIVE POSTGRESQL GATES PASS — CORE PHYSICAL-DEVICE SYNC & CONFLICT FLOWS VERIFIED ON SAMSUNG GALAXY A35 (PARTIAL ACCEPTANCE; REMAINING FIELD/MULTI-DEVICE CHECKS PENDING)**  
> **Branch / Base HEAD:** `main` @ `1854f73` (followed by Phase 4.5 bug-fix commits listed in Section 12)  
> **Acceptance Rule:** Only flows genuinely executed against live PostgreSQL or the USB-connected Samsung Galaxy A35 (`RZCXA031K1X`, `SM_A356E`) are marked `PASS`. Unexecuted checks (live outdoor GPS field walk, live Swimming lap recording, second physical device, post-fix visual re-capture of `ActivityEditModal`, and destructive live account deletion) remain honestly labeled `NOT TESTED` / `PENDING`.

---

## 1. Environment & Device Details

| Item | Observed State | Status |
|---|---|---|
| Git branch | `main` (local commits only; **not pushed**) | `PASS` |
| Phase 4.1–4.4 docs | All present in `planning/milestone-10/` | `PASS` |
| `apps/api/.env` keys | `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` configured (values never printed); `GET /api/v1/auth/providers` returned `firebaseConfigured: true` after Bug Fix #1 | `PASS` |
| `apps/mobile/.env` API URL | Updated to `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000/api/v1` (gitignored) with `adb reverse tcp:3000 tcp:3000` and `tcp:8081 tcp:8081` | `PASS` |
| Tracked secrets check | `git ls-files` shows zero `.env` or service-account files; pre-existing tracked `apps/google-services.json` from Milestone 09 remains flagged | `PASS` *(with existing M09 note)* |
| Docker PostgreSQL + PostGIS & Redis | `lft-strava-postgres` (PG 17 + PostGIS 3.5, DB `lft_strava_dev`, user `lft_strava`) & `lft-strava-redis` (Redis 7.4) healthy; `GET /api/v1/ready` reported PostgreSQL `ok` (`149ms`) and Redis `ok` (`33ms`) | `PASS` |
| Connected Android device (`adb devices`) | Samsung Galaxy A35 (`RZCXA031K1X`, `SM_A356E`, `1080x2340`) via USB with persistent `adb nodaemon server` | `PASS` |
| Second Android device / emulator | Not connected (Device B update simulated directly in PostgreSQL) | `NOT TESTED` |

---

## 2. Automated Quality Gate Results (Post-Fix)

| Command | Exit Code | Suites | Passed | Failed | Skipped | Status |
|---|---|---|---|---|---|---|
| `pnpm lint` | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm build` (`shared`, `api`, `worker`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/shared`) | `0` | 3 | 17 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/api` unit, incl. new `GOOGLE_APPLICATION_CREDENTIALS` test) | `0` | 5 | 34 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/worker`) | `0` | 1 | 3 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/mobile` Jest + `node:sqlite`, incl. UUID v4 assertions) | `0` | 24 | 112 | 0 | 0 | `PASS` |
| **Total `pnpm test` (post-fix)** | **`0`** | **33** | **166** | **0** | **0** | **`PASS`** |
| `pnpm --filter @lft-strava/api test:integration` (live PG 17 + PostGIS 3.5 + Redis 7.4 — pre-fix baseline) | `0` | 4 | 16 | 0 | 0 | `PASS` *(no DB/query changes since)* |

Integration suites verified:
- `PASS test/auth.integration.spec.ts`
- `PASS test/activitySync.integration.spec.ts`
- `PASS test/database.integration.spec.ts`
- `PASS test/firebaseAuth.integration.spec.ts`

*Notable warnings (non-fatal):* Node.js `ExperimentalWarning: SQLite` during mobile `node:sqlite` tests; expected `console.warn` security checks inside `identityMapping.spec.ts` verifying invalid/corrupted cache rejection.

---

## 3. Physical-Device Baseline Results (Samsung Galaxy A35 — `RZCXA031K1X`)

| Check | Status | Observed Evidence |
|---|---|---|
| App launch & Firebase Auth session restore | `PASS` | After persistent `adb nodaemon server` kept reverse ports alive, app launched directly into authenticated session (`p45_home.png`). Initial disconnect captured in `p45_launch.png`. |
| Firebase ID token → NestJS Firebase Admin SDK → PostgreSQL `users` provisioning | `PASS` | Resolved to internal PostgreSQL user `09ad9eaf-6b01-469f-be51-e767a7e4bf4b` (`has_fb = t`, `2026-12-29 06:58:22.691391+00`). |
| Mobile SQLite migrations on device | `PASS` | Verified migrations **`[6, 7]`** applied cleanly inside `lft_strava_local.db` on physical Samsung Galaxy A35. |
| Dashboard, Activity grid, History, Gym setup/workout, Complete, Detail navigation | `PASS` | Clean empty states with zero fabricated data (`p45_home.png`, `p45_history.png`, `p45_activity.png`, `p45_gym_sel.png`, `p45_gym_setup.png`, `p45_gym_workout.png`, `p45_finish_dlg.png`, `p45_saved.png`, `p45_detail.png`). |
| `ActivityEditModal` visual rendering | `PENDING` | Pre-fix screenshots caught 3-button nav-bar overlap (`p45_edit_modal.png`) and keyboard overlap over Title input (`p45_conflict_detail.png`). Code fix applied (`useSafeAreaInsets().bottom` + `behavior="padding"`), typechecked/linted/tested — **visual re-capture on device still pending**. |
| `ActivityHistoryScreen` failed-sync pill copy | `PENDING` | Pre-fix screenshot showed `"1 pending sync"` for a failed upload (`p45_hist_synced.png`). Code fix applied to show `"1 failed sync"` — **visual re-capture on device still pending**. |
| Conflict Review screen UI | `PASS` | Rendered versions (`Local version v4`, `Server version v2`), dates (`Detected 2026-12-29`, `Last synced 2026-12-29`), field diffs (`Title`, `Notes`, `Visibility`), `Protected workout data`, and safe actions (`p45_review_top.png`, `p45_review_bottom.png`). |

---

## 4. Outdoor & Indoor Activity Results

| Area | Automated / SQLite Status | Physical Device Status |
|---|---|---|
| Outdoor GPS (Running, Walking, Cycling, Hiking) | `PASS` (`outdoorGpsEngine.spec.ts` incl. RFC 4122 UUID v4 assertion, `localActivityDetailRepository.spec.ts`, `syncEngine.spec.ts`) | `NOT TESTED` (all 6 sport tiles rendered in `p45_activity.png`; outdoor field GPS walk not performed) |
| Gym (record, complete, offline save, cloud sync, conflict resolution) | `PASS` (`indoorEngineAndDb.spec.ts` incl. UUID v4 assertion, `conflictReconciliationEngine.spec.ts`) | `PASS` (`SyncPassGym` recorded, saved offline, synced to PostgreSQL row `0f6af202-771f-4392-aa60-d9897b919807`, `client_activity_id = 18ed1072-4b48-41fc-b9f6-33de0fd3be66`, `sport_type = gym`, `version = 1`, `processing_status = ready`; `p45_sync_ok.png`) |
| Swimming (pool length, laps, undo lap, distance, sync) | `PASS` (`indoorEngineAndDb.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `NOT TESTED` (live swimming lap session not recorded on device) |

---

## 5. Offline Sync, Retry & Interruption Results

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Local Gym create → NestJS + Firebase Auth push sync → PostgreSQL `ready` | `PASS` (`syncEngine.spec.ts`, `syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `PASS` (`SyncPassGym` green `Synced` badge in `p45_sync_ok.png`; confirmed in PostgreSQL `lft_strava_dev`) |
| Metadata update, explicit `null` notes, visibility, version increment | `PASS` (`syncExecution.spec.ts`, `conflictReviewAndManagement.spec.ts`, `activitySync.integration.spec.ts`) | `PASS` (Title edited to `SyncPassGymLocal` with explicit cleared notes `NULL`; after `Keep my version`, PostgreSQL updated to `version = 3`, `title = 'SyncPassGymLocal'`, `notes = NULL`) |
| Pre-fix `400 BAD_REQUEST` on non-UUID `clientActivityId` | `PASS` (regression assertions added in `outdoorGpsEngine.spec.ts` & `indoorEngineAndDb.spec.ts`) | `PASS` (caught with `Phase45Gym` in `p45_hist_synced.png`; resolved and verified with `SyncPassGym` in `p45_sync_ok.png`) |
| Timeout retry reusing identical `op_uuid` & `Idempotency-Key` | `PASS` (`syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `NOT TESTED` (network fault injection not run on device) |
| Ordered queue (`create -> update -> delete`) without head-of-line blocking | `PASS` (`syncQueueIntegration.spec.ts`, `syncExecution.spec.ts`) | `NOT TESTED` |
| Interrupted app close during upload & backend restart | `PASS` (`syncEngine.spec.ts`, `sqliteTransactions.spec.ts`) | `NOT TESTED` |

---

## 6. Conflict Resolution & Second-Device Reconciliation Results

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Strict disjoint-field 3-way metadata auto-merge (valid base only) | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` (live disjoint-field case not triggered on device) |
| Overlapping field edit triggers `409 VERSION_CONFLICT`, blocks auto-merge & opens manual conflict | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `PASS` (Simulated Device B edit in PG: `title = 'ServerDeviceEdit'`, `notes = 'Edited on web'`, `version = 2`; phone edit `SyncPassGymLocal` triggered real `409 VERSION_CONFLICT`, preserved local title, displayed red `Conflict needs review` badge + `Updated on another device` card + `Review conflict` button in `p45_conflict_live.png`, and correctly hid `Apply disjoint merge` in `p45_review_bottom.png`) |
| Explicit `notes: null` preserved & rendered as `"Cleared (no notes)"` | `PASS` (`conflictContracts.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `PASS` (Rendered `"Cleared (no notes)"` vs `"Edited on web"` in `p45_review_top.png`; persisted `notes = NULL` in PostgreSQL after `Keep my version`) |
| Protected workout data summary displayed during conflict review | `PASS` (`conflictReviewAndManagement.spec.ts`) | `PASS` (`Gym · 0 exercises · 0 sets · 00:03` shown in `p45_review_bottom.png`) |
| `Keep my version` conflict resolution end-to-end | `PASS` (`conflictReconciliationEngine.spec.ts`) | `PASS` (`Keep my version` → `Keep mine` confirmation in `p45_keep_confirm.png` → resolved state in `p45_keep_done.png`; verified PostgreSQL `version = 3`, `title = 'SyncPassGymLocal'`, `notes = NULL`) |
| `Use server version`, `Delete anyway`, `Remove local`, `Save as new`, `Dismiss` on device | `PASS` (`conflictReconciliationEngine.spec.ts`, `conflictRepository.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `NOT TESTED` (buttons rendered in `p45_review_bottom.png`; only `Keep my version` executed live) |
| Remote deletion with/without local edits & `410` mid-upload (BUG-01, BUG-05, BUG-10) | `PASS` (`activitySync.unit.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` |
| Delete vs delete idempotency (no duplicate server mutations) | `PASS` (`activitySync.integration.spec.ts`, `syncExecution.spec.ts`) | `NOT TESTED` |
| Lazy second-device detail hydration (`GET /activities/:id/details`) | `PASS` (`activitySync.unit.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` (no 2nd physical device) |
| BUG-02 regression (newer pending job never hides open conflict) | `PASS` (`conflictReviewAndManagement.spec.ts`) | `NOT TESTED` |

---

## 7. Account Isolation & Deletion Results

| Check | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Cross-user isolation on activities, sync queue, conflicts & API | `PASS` (`conflictRepository.spec.ts`, `conflictReconciliationEngine.spec.ts`, `activitySync.integration.spec.ts`) | `NOT TESTED` (single test account on device) |
| Failed server `deleteAccount()` preserves local SQLite rows & session | `PASS` (`authSession.spec.ts`) | `NOT TESTED` |
| Successful server `deleteAccount()` purges strictly deleted user's local rows | `PASS` (`authSession.spec.ts`, `localSnapshotAndCleanup.spec.ts`) | `NOT TESTED` (avoided destructive deletion of live test account) |
| Account switch mid-sync halts pass immediately | `PASS` (`syncExecution.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` |

---

## 8. Bugs Found & Fixed in Phase 4.5 (Live Device Testing)

1. **CRITICAL — `GOOGLE_APPLICATION_CREDENTIALS` ignored by NestJS `ConfigService`:**
   - *Symptom:* Live API logged Firebase Admin unconfigured and `GET /api/v1/auth/providers` returned `firebaseConfigured: false`.
   - *Root Cause:* `GOOGLE_APPLICATION_CREDENTIALS` was omitted from `envSchema` in `apps/api/src/config/env.ts`, and `FirebaseAdminService` only inspected `process.env`.
   - *Fix:* Added `GOOGLE_APPLICATION_CREDENTIALS` to `envSchema` (`apps/api/src/config/env.ts`), read it via `ConfigService` and mirror to `process.env` when unset (`apps/api/src/modules/auth/services/firebase-admin.service.ts`), and added unit test coverage (`apps/api/test/firebaseAuth.unit.spec.ts`).
   - *Verification:* Live API now returns `firebaseConfigured: true`; Firebase ID token verified and mapped to PG user `09ad9eaf-6b01-469f-be51-e767a7e4bf4b`.

2. **CRITICAL — Non-UUID `clientActivityId` prefixes broke every real workout sync (`400 BAD_REQUEST`):**
   - *Symptom:* First live Gym workout (`Phase45Gym`) failed upload with `400 BAD_REQUEST` (`p45_hist_synced.png`).
   - *Root Cause:* `outdoorGpsEngine.ts` (`gps-`), `indoorManualEngine.ts` (`gym-` and `swim-`) prefixed `clientActivityId`, which NestJS `@IsUUID('4')` and PostgreSQL `UUID` reject.
   - *Fix:* Updated all three sites in `apps/mobile/src/features/gps/outdoorGpsEngine.ts` and `apps/mobile/src/features/indoor/indoorManualEngine.ts` to emit pure RFC 4122 UUID v4 (`UUID_V4_REGEX.test(normalizedSessionId) ? normalizedSessionId : generateSecureUuid()`). Added regex assertions in `apps/mobile/test/outdoorGpsEngine.spec.ts` and `apps/mobile/test/indoorEngineAndDb.spec.ts`.
   - *Verification:* Subsequent live Gym workout (`SyncPassGym`) synced cleanly to PostgreSQL `ready` (`p45_sync_ok.png`). *(Note: Legacy pre-fix local row `Phase45Gym` with `gym-f7f8afed-027d-4ba3-b66d-906c7002f028` remains on the device with `sync_status = 'failed'`.)*

3. **UI/UX — `ActivityEditModal` overlapped Android 3-button nav bar and soft keyboard:**
   - *Symptom:* Captured on Samsung Galaxy A35 (`p45_edit_modal.png`, `p45_conflict_detail.png`).
   - *Fix:* Added bottom safe-area inset padding via `useSafeAreaInsets().bottom` and set `KeyboardAvoidingView` `behavior="padding"` on Android in `apps/mobile/src/features/activity/components/ActivityEditModal.tsx`.
   - *Verification:* Passes typecheck, lint, and tests. **Visual re-capture on Samsung Galaxy A35 still pending.**

4. **UI Copy — `ActivityHistoryScreen` status pill showed `"1 pending sync"` when a job had failed:**
   - *Symptom:* Pre-fix `Phase45Gym` failure displayed `"1 pending sync"` (`p45_hist_synced.png`).
   - *Fix:* Updated status pill logic in `apps/mobile/src/features/activity/screens/ActivityHistoryScreen.tsx` to display `"${syncSummary.failed} failed sync"` when `syncSummary.failed > 0 && ordinaryPendingCount === syncSummary.failed`.
   - *Verification:* Passes typecheck, lint, and tests. **Visual re-capture on Samsung Galaxy A35 still pending.**

---

## 9. Captured Physical-Device Screenshots (Artifact Directory)

- **Launch & Baseline:** `p45_launch.png`, `p45_home.png`, `p45_history.png`, `p45_activity.png`
- **Gym Recording & Sync:** `p45_gym_sel.png`, `p45_gym_setup.png`, `p45_gym_active.png`, `p45_gym_active2.png`, `p45_gym_workout.png`, `p45_finish_dlg.png`, `p45_saved.png`, `p45_hist_after_gym.png`, `p45_hist_synced.png` *(pre-fix `400`)*, `p45_sync_ok.png` *(post-fix `Synced`)*
- **Detail, Edit Modal & Conflict Flow:** `p45_detail.png`, `p45_edit_modal.png` *(pre-fix nav-bar overlap)*, `p45_conflict_detail.png` *(pre-fix keyboard overlap)*, `p45_conflict_live.png`, `p45_review_top.png`, `p45_review_bottom.png`, `p45_keep_confirm.png`, `p45_keep_done.png`

---

## 10. Environment Observations & Notes
- **Windows ADB reverse stability:** Non-daemon shell invocations restarted ADB on exit and dropped `adb reverse` (`unexpected end of stream`). Running `adb nodaemon server` persistently kept `tcp:3000` and `tcp:8081` forwarded reliably.
- **Database name:** Local PostgreSQL database is `lft_strava_dev` (user `lft_strava`).
- **Pre-fix local test row:** `Phase45Gym` (`client_activity_id = gym-f7f8afed-027d-4ba3-b66d-906c7002f028`) can be deleted manually from the phone during the next device pass.

---

## 11. Pending Tests & Operational Follow-Ups
1. Re-capture `ActivityEditModal` (with keyboard open + closed) and `ActivityHistoryScreen` failed-sync pill on the Samsung Galaxy A35 to visually confirm Bug Fixes #3 and #4.
2. Delete legacy pre-fix local row `Phase45Gym` on the device and confirm local deletion behavior.
3. Perform live outdoor GPS field walk (Running/Walking/Cycling/Hiking) and verify GPS points persist & sync.
4. Perform live Swimming lap session recording, undo lap, save, and sync.
5. Exercise remaining conflict actions live on device (`Use server version`, `Delete anyway`, `Remove local`, `Save as new`, `Dismiss for now`, disjoint 3-way auto-merge).
6. Run live two-device sync & lazy detail hydration test once a second Android device or emulator is available.
7. Run live destructive `deleteAccount()` verification on a dedicated disposable test account.
8. Pre-existing deferred operational items: remove tracked `apps/google-services.json` (flagged in M09 audit), schedule daily `SyncIdempotencyRepository.pruneExpired()`, and implement 90-day PostgreSQL deleted-content cleanup job.

---

## 12. Phase 4.5 Bug-Fix Commits (Local `main`, Not Pushed)
- `fix(api-auth): load GOOGLE_APPLICATION_CREDENTIALS via ConfigService`
- `fix(mobile-sync): generate RFC 4122 UUID v4 clientActivityId across all sports`
- `fix(mobile-ui): add edit modal safe-area/keyboard padding and failed sync pill copy`
- `docs(m10): update Phase 4.5 report with live Galaxy A35 verification evidence`

*(Exact hashes recorded in `git log -n 6 --oneline` immediately after committing.)*

---

## 13. Final Acceptance Decision
- **Automated software quality & live PostgreSQL integration:** **READY** (`33/33` suites, `166/166` post-fix unit/SQLite tests + `4/4` suites, `16/16` live PostgreSQL tests).
- **Physical Android hardware core sync & conflict acceptance:** **PASS (Core Gym + `409` Conflict + `Keep my version` End-to-End)** — two critical real-device blockers (`GOOGLE_APPLICATION_CREDENTIALS`, non-UUID `clientActivityId`) were caught, fixed, and verified live against PostgreSQL.
- **Full Milestone 10 Sign-Off Status:** **CONDITIONAL / PENDING REMAINING CHECKS** — awaiting visual re-capture of the 2 UI fixes plus the unexecuted live scenarios listed in Section 11 before declaring 100% physical-hardware acceptance.
