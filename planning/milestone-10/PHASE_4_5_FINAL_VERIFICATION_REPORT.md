# LFT-STRAVA — Milestone 10, Phase 4.5
## Full System Verification, Physical Device Testing & Final Acceptance Report

> **Overall Status:** **AUTOMATED & LIVE POSTGRESQL GATES PASS — PHYSICAL DEVICE TESTING BLOCKED (Device Disconnected)**  
> **Branch / HEAD:** `main` @ `a978cef` (clean working tree prior to this report)  
> **Acceptance Rule:** Physical hardware scenarios are marked `BLOCKED` or `NOT TESTED` honestly — Milestone 10 is **NOT** declared fully accepted on physical Android hardware until the Samsung Galaxy A35 checks below are executed.

---

## 1. Environment & Device Details

| Item | Observed State | Status |
|---|---|---|
| Git branch & tree | `main` @ `a978cef`, clean working tree | `PASS` |
| Phase 4.1–4.4 docs | All present in `planning/milestone-10/` | `PASS` |
| `apps/api/.env` keys | `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` set (values never printed) | `PASS` |
| `apps/mobile/.env` API URL | `EXPO_PUBLIC_API_BASE_URL=http://10.24.137.134:3000/api/v1` (stale LAN IP; change to `http://127.0.0.1:3000/api/v1` with `adb reverse tcp:3000 tcp:3000` for USB testing) | `BLOCKED` |
| Tracked secrets check | `git ls-files` shows zero `.env` or service-account files; pre-existing tracked `apps/google-services.json` from Milestone 09 remains flagged | `PASS` *(with existing M09 note)* |
| Docker PostgreSQL + PostGIS & Redis | Started via `docker compose --env-file infrastructure/local/.env -f infrastructure/local/docker-compose.yml up -d` (`lft-strava-postgres`, `lft-strava-redis` healthy) | `PASS` |
| Connected Android device (`adb devices`) | Empty (`List of devices attached` — Samsung Galaxy A35 not connected) | `BLOCKED` |
| Second Android device / emulator | Not connected | `NOT TESTED` |

---

## 2. Automated Quality Gate Results (Executed on `HEAD` = `a978cef`)

| Command | Exit Code | Suites | Passed | Failed | Skipped | Status |
|---|---|---|---|---|---|---|
| `pnpm lint` | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm build` (`shared`, `api`, `worker`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`) | `0` | — | — | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/shared`) | `0` | 3 | 17 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/api` unit) | `0` | 5 | 33 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/worker`) | `0` | 1 | 3 | 0 | 0 | `PASS` |
| `pnpm test` (`@lft-strava/mobile` Jest + `node:sqlite`) | `0` | 24 | 112 | 0 | 0 | `PASS` |
| **Total `pnpm test`** | **`0`** | **33** | **165** | **0** | **0** | **`PASS`** |
| `pnpm --filter @lft-strava/api test:integration` (live PG 17 + PostGIS 3.5 + Redis 7.4) | `0` | 4 | 16 | 0 | 0 | `PASS` |

Integration suites verified:
- `PASS test/auth.integration.spec.ts`
- `PASS test/activitySync.integration.spec.ts`
- `PASS test/database.integration.spec.ts`
- `PASS test/firebaseAuth.integration.spec.ts`

*Notable warnings (non-fatal):* Node.js `ExperimentalWarning: SQLite` during mobile `node:sqlite` tests; sandbox `.npmrc` read warning (`os error 5`); expected `console.warn` security checks inside `identityMapping.spec.ts` verifying invalid/corrupted cache rejection.

---

## 3. Physical-Device Baseline Results (Samsung Galaxy A35)

| Check | Status | Notes |
|---|---|---|
| App launch, Firebase/Google auth, user identity resolution | `BLOCKED` | No device attached via ADB |
| Dashboard, tab navigation, Activity History, Activity Detail | `BLOCKED` | No device attached via ADB |
| Conflict Review screen & Edit/Delete UI | `BLOCKED` | No device attached via ADB |
| Offline resilience on physical hardware | `BLOCKED` | No device attached via ADB |

---

## 4. Outdoor & Indoor Activity Results

| Area | Automated / SQLite Status | Physical Device Status |
|---|---|---|
| Outdoor GPS (Running, Walking, Cycling, Hiking) | `PASS` (covered in `outdoorGpsEngine.spec.ts`, `localActivityDetailRepository.spec.ts`, `syncEngine.spec.ts`) | `BLOCKED` (no device / field movement) |
| Gym (exercises, sets, reps, weights, completion, sync) | `PASS` (covered in `indoorEngineAndDb.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `BLOCKED` |
| Swimming (pool length, laps, undo lap, distance, sync) | `PASS` (covered in `indoorEngineAndDb.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `BLOCKED` |

---

## 5. Offline Sync, Retry & Interruption Results

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Offline create -> restart -> reconnect -> push sync (no duplicates) | `PASS` (`syncEngine.spec.ts`, `syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `BLOCKED` |
| Metadata update, explicit `null` notes, visibility, version increment | `PASS` (`syncExecution.spec.ts`, `conflictReviewAndManagement.spec.ts`, `activitySync.integration.spec.ts`) | `BLOCKED` |
| Timeout retry reusing identical `op_uuid` & `Idempotency-Key` | `PASS` (`syncExecution.spec.ts`, `activitySync.integration.spec.ts`) | `BLOCKED` |
| Ordered queue (`create -> update -> delete`) without head-of-line blocking | `PASS` (`syncQueueIntegration.spec.ts`, `syncExecution.spec.ts`) | `BLOCKED` |
| Interrupted app close during upload & backend restart | `PASS` (`syncEngine.spec.ts`, `sqliteTransactions.spec.ts`) | `BLOCKED` |

---

## 6. Conflict Resolution & Second-Device Reconciliation Results

| Scenario | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Strict disjoint-field 3-way metadata auto-merge (valid base only) | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `BLOCKED` |
| Overlapping field edit blocks auto-merge & opens manual conflict | `PASS` (`conflictContracts.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `BLOCKED` |
| Explicit `notes: null` preserved & rendered as `"Cleared (no notes)"` | `PASS` (`conflictContracts.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `BLOCKED` |
| Remote deletion with/without local edits & `410` mid-upload (BUG-01, BUG-05, BUG-10) | `PASS` (`activitySync.unit.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `BLOCKED` |
| Delete vs delete idempotency (no duplicate server mutations) | `PASS` (`activitySync.integration.spec.ts`, `syncExecution.spec.ts`) | `BLOCKED` |
| `save_as_new` clones activity + GPS/Gym/Swim rows before tombstoning | `PASS` (`conflictReconciliationEngine.spec.ts`) | `BLOCKED` |
| `dismissConflict()` keeps local data & excludes from unresolved count | `PASS` (`conflictRepository.spec.ts`, `conflictReviewAndManagement.spec.ts`) | `BLOCKED` |
| Lazy second-device detail hydration (`GET /activities/:id/details`) | `PASS` (`activitySync.unit.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `NOT TESTED` (no 2nd device) |
| BUG-02 regression (newer pending job never hides open conflict) | `PASS` (`conflictReviewAndManagement.spec.ts`) | `BLOCKED` |

---

## 7. Account Isolation & Deletion Results

| Check | Automated / Live PG Status | Physical Device Status |
|---|---|---|
| Cross-user isolation on activities, sync queue, conflicts & API | `PASS` (`conflictRepository.spec.ts`, `conflictReconciliationEngine.spec.ts`, `activitySync.integration.spec.ts`) | `BLOCKED` |
| Failed server `deleteAccount()` preserves local SQLite rows & session | `PASS` (`authSession.spec.ts`) | `BLOCKED` |
| Successful server `deleteAccount()` purges strictly deleted user's local rows | `PASS` (`authSession.spec.ts`, `localSnapshotAndCleanup.spec.ts`) | `BLOCKED` |
| Account switch mid-sync halts pass immediately | `PASS` (`syncExecution.spec.ts`, `conflictReconciliationEngine.spec.ts`) | `BLOCKED` |

---

## 8. Performance & Stability Observations
- Full monorepo unit + SQLite integration suite (`33` suites, `165` tests): `~32s` total (`mobile` Jest: `24.5s`).
- Live PostgreSQL + PostGIS + Redis integration suite (`4` suites, `16` tests): `8.65s`.
- No physical-device timings or memory measurements recorded yet (device disconnected).

---

## 9. Bugs Found & Fixed in Phase 4.5
- **Source-code bugs found:** None (all automated & live PostgreSQL suites passed cleanly).
- **Environment blockers identified:**
  1. Samsung Galaxy A35 (`RZCXA031K1X`) not connected to ADB during Phase 4.5 run.
  2. `apps/mobile/.env` still points to stale LAN IP `http://10.24.137.134:3000/api/v1` (must be `http://127.0.0.1:3000/api/v1` for USB testing).
  3. Docker Desktop daemon was stopped initially; started successfully inside the verification run to execute live PostgreSQL tests.

---

## 10. Pending Tests & Next Steps to Complete Final Acceptance
1. Connect Samsung Galaxy A35 via USB with debugging enabled; confirm via `adb devices`.
2. Update `apps/mobile/.env` `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000/api/v1` (or current PC LAN IP on shared Wi-Fi) and run:
   - `adb reverse tcp:3000 tcp:3000`
   - `adb reverse tcp:8081 tcp:8081`
3. Start Docker Compose (`postgres` + `redis`), NestJS API (`pnpm dev:api`), and Metro (`pnpm --filter @lft-strava/mobile exec expo start --dev-client --port 8081`).
4. Execute the physical-device baseline, offline-to-online sync (all 6 activities), conflict review UI, Edit/Delete UI, and account isolation/deletion walkthroughs — capturing real device screenshots and confirming rows in PostgreSQL.
5. Note existing deferred operational items: remove tracked `apps/google-services.json` (flagged in M09 audit), schedule daily `SyncIdempotencyRepository.pruneExpired()`, and implement 90-day PostgreSQL deleted-content cleanup job.

---

## 11. Final Acceptance Decision
- **Automated software quality & PostgreSQL integration:** **READY** (`33/33` suites, `165/165` unit/SQLite tests + `4/4` suites, `16/16` live PostgreSQL tests passing).
- **Physical Android hardware acceptance:** **PENDING / BLOCKED** (Samsung Galaxy A35 disconnected; zero physical-device scenarios claimed as `PASS`).
