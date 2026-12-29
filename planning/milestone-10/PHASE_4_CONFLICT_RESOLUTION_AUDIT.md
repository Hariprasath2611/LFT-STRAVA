# LFT-STRAVA — Milestone 10, Phase 4.1
## Conflict Resolution & Server Reconciliation — Audit

> **Status:** Audit Complete — Documentation Only (No Application Code Modified)  
> **Branch / Baseline:** `main` @ `6be11b0` (Phase 2, Phase 3A, and Phase 3B.1–3B.4 complete; clean working tree)  
> **Scope Rule:** Strictly audit, analysis, and recommendations. No Phase 4 functionality implemented.

---

## 1. Existing Implementation Overview

Every component listed below was inspected directly in the repository before writing this audit.

### 1.1 Mobile Synchronization & Storage (`apps/mobile/src/`)

| Component | File | Current Verified Responsibility |
|---|---|---|
| `ActivitySyncService` | `services/sync/activitySyncService.ts` | Dispatches claimed `create`, `update`, and `delete` jobs. `create` runs 3-phase `envelope -> details (GPS / Gym / Swimming) -> done`. `update` sends `PATCH` with `Idempotency-Key` + `If-Match` preserving explicit `notes: null` & `visibility`. `delete` sends `DELETE` with `expectedVersion` + `Idempotency-Key` + `If-Match`; treats `410 ACTIVITY_DELETED` as tombstone confirmation when `targetActivity.serverId` is set. Persists `serverSnapshot` on `409 VERSION_CONFLICT` / `410` conflicts. |
| `SyncCoordinator` | `services/sync/syncCoordinator.ts` | Single-flight `inflight` lock per app instance. Calls `resetInterruptedUploads()` then iterates a single snapshot of `listEligibleOrderedJobs(userId, nowUtc, 25)`. Re-checks `getAuthenticatedUserId() !== userId` before every job. |
| `SyncQueueRepository` | `services/sync/syncQueueRepository.ts` | Single `sync_queue` table (SQLite v6). Enforces clock-skew-safe per-activity ordering (`(prior.op_type = 'create' AND sq.op_type <> 'create') OR prior.rowid < sq.rowid`). Atomic `claimJob()`, `saveEnvelopeAck()`, `advanceGpsCursor()`, `markSynced()` (keeps activity `pending` if later unsettled jobs remain; advances `expected_server_version` only on `state = 'pending' AND attempt_count = 0`), `markFailure()`, `resetJobForManualRetry()` (refuses `conflict`), `saveServerSnapshot()`, `markCancelled()`, `coalescePendingUpdateJob()` (`state === 'pending' && attempt_count === 0` only). |
| `LocalActivityRepository` | `services/storage/localActivityRepository.ts` | Manages `local_activities` (local `version` + nullable `server_id` / `server_version`), `local_active_session`, and `sync_queue` inserts. `updateActivity()` preserves `title`, `notes` (incl. explicit `null`), `visibility`, coalescing only un-attempted `pending` updates. `softDeleteActivity()` cancels all jobs for local-only activities; cancels un-attempted `update` jobs and queues one `delete` job for synced/attempted activities. `recoverInterruptedState()` resets stuck `uploading` rows to `pending`. |
| `LocalIndoorRepository` | `services/storage/localIndoorRepository.ts` | Transactional storage for Gym exercises/sets (`weight_kg`, `weight_unit`, `is_bodyweight`, `completed`, `notes`, order) and Swimming pool/laps (`pool_length_value`, `pool_length_unit`, `entry_mode`, ordered laps). |
| `ActivitySyncApi` | `services/sync/activitySyncApi.ts` | Wraps `POST /activities/sync`, `PATCH /activities/:id`, `DELETE /activities/:id?expectedVersion=N`, `GET /activities`, `POST /:id/gps/batch`, `PUT /:id/gym`, `PUT /:id/swimming`, and `GET /:id/sync-status`. Attaches `Idempotency-Key` and `If-Match`. **Note:** `listActivities()` and `getSyncStatus()` have zero call sites in `apps/mobile/src/`. |
| `AuthApiClient` | `services/api/authApi.ts` | Attaches Firebase ID token, performs single-flight forced token refresh on `401`, parses `Retry-After` and `body.error.data`. Exports `extractVersionConflictData()` and `extractActivityDeletedData()`. |
| `syncErrorClassifier` | `services/sync/syncErrorClassifier.ts` | Operation-aware classifier mapping `0`/`NETWORK_ERROR`, `408`, `401`, `403`, `409 VERSION_CONFLICT` (extracts `serverActivity`), `409 IDEMPOTENCY_CONFLICT`, `410 ACTIVITY_DELETED` (`tombstone_confirmed` for `delete`, `activity_deleted` conflict for `update`/`create`), `429`, `5xx`, `400`/`422`. |
| `syncRetryPolicy` | `services/sync/syncRetryPolicy.ts` | Backoff ladder `[5, 15, 45, 120, 300, 600, 1200, 1800]` s with `±20%` jitter, honors `Retry-After`, default `maxAttempts = 8`. |
| `syncStatusManager` | `services/sync/syncStatusManager.ts` | Maps queue/activity states to UI labels/tones/explanations (`conflict` has `canRetry: false`, `tone: 'error'`, no resolution action). |
| `ActivityDataContext` | `apps/mobile/src/features/activity/ActivityDataContext.tsx` | Strictly gated on verified `internalUserId` from Phase 3A. Shares `syncNowPromiseRef` across `syncNow()` and `retrySyncForActivity()`. Exposes `getLatestSyncJob()` only — no conflict listing or resolution methods. |
| Identity & Auth | `services/auth/identityMappingStore.ts`, `features/auth/AuthContext.tsx` | Caches verified `{ firebaseUid, internalUserId }` in SecureStore (no tokens). Rejects raw Firebase UID substitution. `logout()` calls backend logout + clears mapping + Firebase sign-out + native Google sign-out. Local SQLite rows are retained on logout (isolated by `user_id`). |

### 1.2 Backend, Database & Shared Contracts

| Component | File | Current Verified Responsibility |
|---|---|---|
| `ActivitiesController` | `apps/api/src/modules/activities/activities.controller.ts` | All endpoints protected by `JwtAuthGuard` (Firebase Admin SDK `verifyIdToken` → PostgreSQL `users.id` UUID mapping). Exposes `GET /activities`, `PATCH /activities/:activityId`, `DELETE /activities/:activityId`, `POST /activities/sync`, `POST /:activityId/gps/batch`, `PUT /:activityId/gym`, `PUT /:activityId/swimming`, `GET /:activityId/sync-status`, `GET /:activityId`. |
| `ActivitySyncService` | `apps/api/src/modules/activities/services/activity-sync.service.ts` | Transactional `updateActivity()` and `deleteActivity()` enforcing `Idempotency-Key` (UUID v4) + `If-Match` / `expectedVersion`, returning `409 VERSION_CONFLICT` with `{ currentVersion, serverActivity }`, `409 IDEMPOTENCY_CONFLICT`, `409 IDEMPOTENCY_IN_PROGRESS`, or `410 ACTIVITY_DELETED` with `{ deletedAtUtc, serverVersion }`. `upsertActivityEnvelope()` deduplicates by `(user_id, client_activity_id)` and checks `payload_hash` (`sportType|engineType|startedAtUtc`). Detail endpoints (`gps/batch`, `gym`, `swimming`) replace/insert idempotently without version checks. |
| `ActivitiesRepository` | `apps/api/src/database/repositories/activities.repository.ts` | Ownership-scoped `findByIdForUser()`, keyset-paginated `listPaginated()` (`updated_at ASC, id ASC` for delta sync; `started_at_utc DESC, id DESC` for history), `updateWithVersionCheck()`, `softDeleteWithTombstone()`. |
| `SyncIdempotencyRepository` | `apps/api/src/modules/activities/repositories/sync-idempotency.repository.ts` | Transactional `reserveOrFetch()` / `markCompleted()` against `sync_idempotency_keys` (30-day `expires_at`). `pruneExpired()` exists but has **zero call sites** in `apps/api` or `apps/worker`. |
| PostgreSQL Schema | `apps/api/database/migrations/002`, `005`, `007` | `activities` has `version >= 1`, `deleted_at_utc`, `updated_at` trigger, `payload_hash`, `gps_synced_point_count`. `sync_idempotency_keys` stores `(user_id, idempotency_key)` PK, `request_hash`, `status`, `response_status`, `response_body`, `expires_at`. Zero conflict-history table on server (intentional — conflicts are client-detected during optimistic concurrency checks). |
| SQLite Schema | `apps/mobile/src/services/storage/migrations/activityMigrations.ts` | v1–v6. `local_activities` stores `version`, `server_id`, `server_version`, `sync_status`, `deleted_at_utc`. `sync_queue` (v6) stores `expected_server_version`, `server_snapshot_json`, `state` incl. `'cancelled'`. No `base_server_snapshot_json`, no `last_synced_at_utc`, no dedicated `activity_conflicts` / resolution record. |
| Shared Contracts | `packages/shared/src/sync-contracts.ts` | Defines `CanonicalActivityResponse`, `ListActivitiesQuery`/`Response`, `UpdateActivityRequest`/`Response`, `DeleteActivityResponse`, `VersionConflictErrorData`, `ActivityDeletedErrorData`, `SyncServerSnapshot`, `SyncQueueState`, `SyncErrorCategory`. Zero conflict-resolution DTOs yet. |

---

## 2. Current Conflict-Handling Flow

Today, conflict handling is **detection-and-freeze only**:

1. **Detection:**
   - `PATCH /api/v1/activities/:id` or `DELETE /api/v1/activities/:id` rejects stale `expectedVersion` with `409 VERSION_CONFLICT` + `data.serverActivity`.
   - `PATCH` or `POST /sync` against a soft-deleted row returns `410 ACTIVITY_DELETED` + `data.{ deletedAtUtc, serverVersion }`.
   - `DELETE` against an already soft-deleted row (with a *different* idempotency key) returns `410 ACTIVITY_DELETED`; mobile treats this as `tombstone_confirmed`.
   - Reusing an `Idempotency-Key` with a different request hash, or reusing `clientActivityId` with a different `payload_hash`, returns `409 IDEMPOTENCY_CONFLICT`.
2. **Persistence on Mobile:**
   - `ActivitySyncService.processJob()` saves `classified.serverSnapshot` into `sync_queue.server_snapshot_json` on the **single failed job row**.
   - Calls `queueRepo.markFailure()` with `nextQueueState: 'conflict'`, `nextActivityStatus: 'conflict'`, `nextRetryAtUtc: null`.
3. **Hard Stop:**
   - `SyncCoordinator` skips `conflict` rows on subsequent passes (preventing infinite retry loops).
   - `SyncQueueRepository.resetJobForManualRetry()` explicitly refuses `conflict` rows.
   - All subsequent `update` / `delete` jobs for the same `(user_id, entity_id)` remain **blocked** behind the unsettled `conflict` job (`hasPriorUnsettledJob`), while independent activities continue syncing.
4. **Dead End:**
   - No server reconciliation (`GET /activities` delta pull), no conflict-resolution repository methods, no field-level diff/merge, and no UI resolution screen exist yet. A conflicted activity stays frozen indefinitely.

---

## 3. Scenario-by-Scenario Audit Findings

### Scenario A — Concurrent Activity Updates
- **Example:** User edits an activity title/notes offline on Device A (based on server `v2`) while Device B updates the same activity to `v3` and syncs. Device A reconnects and pushes `PATCH` with `expectedVersion: 2`.
- **Current behavior:**
  - Server detects `current.version (3) !== expectedVersion (2)` and returns `409 VERSION_CONFLICT` with `serverActivity` (`v3`).
  - Mobile saves `serverActivity` on the `update` queue row, flips `sync_queue.state = 'conflict'` and `local_activities.sync_status = 'conflict'`, preserves local edits in `local_activities`, and stops retrying.
- **Missing functionality:**
  - **No base snapshot (`v2`)** is stored anywhere on mobile (`local_activities` only holds the mutated local state, and `sync_queue.server_snapshot_json` only holds `v3`). Therefore, mobile **cannot tell which fields Device A changed vs Device B changed** (e.g., Device A edited `title`, Device B edited `notes`).
  - No mechanism exists to re-base an operation onto `v3`, merge disjoint fields, keep server, or keep local.
- **Recommended resolution:** Store a `base_server_snapshot_json` whenever an activity is synced or pulled. When a conflict occurs, perform a deterministic 3-way comparison of `(base, local, server)` for `title`, `notes`, and `visibility`: auto-merge only when edits touch **strictly disjoint** fields with no deletion; escalate to manual user review whenever the same field changed on both sides or `base` is missing.

### Scenario B — Server Version Conflicts (`409 VERSION_CONFLICT`)
- **Snapshot storage:** Stored in `sync_queue.server_snapshot_json` (SQLite v6) as a `CanonicalActivityResponse` JSON blob, attached strictly to the individual `op_uuid` row that hit `409`.
- **Local change preservation:** `local_activities` is NOT overwritten on `409`. Local edits remain intact in the table and in the immutable `sync_queue.payload_json`.
- **Expected server version updates:** `markSynced()` advances `expected_server_version` only on `state = 'pending' AND attempt_count = 0` dependents. It never touches `conflict` rows or already-attempted rows (correct immutability invariant).
- **Infinite retry loop risk:** Low today because `classifySyncError()` sets `retryable: false`, `markFailure()` sets `next_retry_at_utc = null`, and `resetJobForManualRetry()` refuses `state = 'conflict'`. **Risk to watch in Phase 4:** A naive "Retry with latest server version" action that keeps failing against rapid edits on another device could loop if not capped (must require explicit user action per resolution attempt, never silent auto-re-base loop).
- **Missing functionality:**
  - `server_snapshot_json` is overwritten if the same job ever gets another snapshot, with no resolution metadata (`resolved_at_utc`, `resolution_strategy`, `conflict_id`).
  - **UI hiding bug:** If the user edits locally while the activity already has a `conflict` job, `ActivityDetailScreen` calls `getLatestSyncJob(activityId)`, which returns the new `pending` job instead of the `conflict` job — hiding the conflict badge details and `serverSnapshot`!
  - No user resolution actions exist (`Keep my version`, `Use server version`, `Merge fields`).

### Scenario C — Activity Deleted on the Server (`410 ACTIVITY_DELETED`)
- **Update against server-deleted activity:**
  - Server checks `existing.deleted_at_utc !== null` (after idempotency replay check) and returns `410 ACTIVITY_DELETED` with `{ deletedAtUtc, serverVersion }`.
  - Mobile classifies as `activity_deleted` (`isConflict: true`), saves the tombstone snapshot, sets queue + activity to `conflict`.
  - **Gap:** User cannot resolve this conflict. Options must explicitly preserve user edits (e.g., **"Remove from this device"** OR **"Restore as new workout"** creating a new `clientActivityId` so notes/title/GPS/gym/swim data are never lost!).
- **Delete against already-deleted activity:**
  - If same `Idempotency-Key`: server replays the original `200 OK` `DeleteActivityResponse` (`deduplicated: true`).
  - If different `Idempotency-Key`: server returns `410 ACTIVITY_DELETED`. Mobile classifies as `tombstone_confirmed` (`isConflict: false`).
  - **CONFIRMED BUG (`activitySyncService.ts:127`):** `if (targetActivity.serverId)` guards `markSynced()`. If `targetActivity.serverId` was `null` and `executeDelete()` fell back to `claimed.payload.serverId`, mobile skips `markSynced()`, falls through retry logic (non-retryable), and wrongly marks the delete **`failed`** instead of `synced`!
- **Create envelope against server-deleted activity:**
  - `POST /activities/sync` with a `clientActivityId` that was previously synced and deleted returns `410 ACTIVITY_DELETED`. Mobile classifies as `activity_deleted` conflict.
  - **Gap:** Needs explicit user resolution ("Remove local copy" vs "Save as a new workout" with a new `clientActivityId`).
- **Detail uploads (`gps/batch`, `gym`, `swimming`) against deleted activity:**
  - `ActivitySyncRepository.findByIdForUser()` filters `AND deleted_at_utc IS NULL`, so backend returns **`404 Not Found`** instead of **`410 ACTIVITY_DELETED`** if an activity is deleted mid-upload (between `envelope` phase and `details` phase)! Mobile then classifies `404` as `invalid_payload` (`failed`) instead of `activity_deleted` (`conflict`).

### Scenario D — Activity Deletion and Tombstones
- **Local-only deletion (`serverId === null` and no attempted `create`):** `LocalActivityRepository.softDeleteActivity()` sets `deleted_at_utc`, keeps `sync_status = 'local_only'`, and cancels all `create`/`update`/`delete` jobs cleanly. Verified working.
- **Previously synchronized deletion:** Cancels un-attempted `pending` `update` jobs and enqueues a single `delete` job with `expectedServerVersion = existing.serverVersion`.
- **Pending updates followed by deletion:**
  - Un-attempted `pending` updates are cancelled.
  - Already-attempted (`retry_wait` / `uploading` / `failed` / `conflict`) updates are **intentionally kept** so their server outcome settles before `delete` executes.
  - **Gap:** If an attempted `update` hits `409 VERSION_CONFLICT` while a `delete` is queued behind it, the `delete` job is blocked indefinitely behind the conflicted `update`. The UX must explain that the queued delete is waiting on the conflict — and offer a one-tap **"Delete anyway (discard local edit & delete server copy)"** resolution!
- **Repeated delete requests:** `hasActiveDeleteJob()` prevents duplicate local delete jobs. On backend, exact retries replay via `sync_idempotency_keys`; distinct keys return `410`.
- **Tombstone retention:** Neither PostgreSQL (`activities.deleted_at_utc IS NOT NULL`) nor SQLite (`local_activities.deleted_at_utc IS NOT NULL`) has a documented retention/purge policy yet. `sync_idempotency_keys` expires after 30 days, and `pruneExpired()` is never scheduled.
- **Server ↔ local reconciliation:** Missing. Device B never pulls `includeDeleted=true` deltas from `GET /api/v1/activities`, so deletions made on Device A never propagate to Device B until Device B mutates the activity.

### Scenario E — Multiple Devices (Same Firebase Account)
- **Simultaneous updates:** Protected on the server by optimistic locking (`UPDATE ... WHERE version = $expectedVersion`). First writer wins; second receives `409 VERSION_CONFLICT`.
- **Stale local copies:** **HIGH GAP.** `ActivitySyncApi.listActivities()` is never invoked anywhere on mobile. A second device signing into the same account sees zero server activities and never receives edits/deletions from Device A.
- **Version mismatches:** Expected server version is chained only locally (`1 -> 2 -> 3`). Without delta pull, any mutation from Device B against a Device A–edited workout fails with `409`.
- **Duplicate operations:**
  - `create` is protected by `UNIQUE (user_id, client_activity_id)`.
  - `update`/`delete` are protected by `UNIQUE (user_id, idempotency_key)` (30-day window).
  - **Gap:** `POST /activities/sync`, `POST /gps/batch`, `PUT /gym`, and `PUT /swimming` do **not** read or record the `Idempotency-Key` header in `sync_idempotency_keys` (`payload_hash` only checks `sportType|engineType|startedAtUtc`).
  - **Gap:** Indoor (`PUT /gym`, `PUT /swimming`) and GPS detail uploads do **not** check `expectedVersion` or bump `activities.version`, so concurrent detail replacements could silently last-write-win if multi-device detail editing is ever added.
- **Account switching:** `SyncCoordinator` re-verifies `getAuthenticatedUserId() !== userId` before every job; SQLite queries scope strictly by `user_id`. **Minor gap:** `AuthContext.logoutAll()` skips `resolvedGoogleAdapter.signOutNative()`, and `deleteAccount()` leaves old local SQLite rows on disk for the deleted internal UUID.
- **Offline changes on multiple devices:** Both devices can independently create new workouts (distinct UUID v4 `clientActivityId`s → merge cleanly on server). Edits/deletes to the *same* workout offline on both devices will collide upon reconnect and require the Phase 4 reconciliation + conflict-resolution flow.

### Scenario F — Interrupted Synchronization
- **App closes during sync:** `uploading` rows are reset to `pending` on cold start via `recoverInterruptedState()` / `resetInterruptedUploads()`. GPS resumes from `gps_cursor_seq`. Same `op_uuid` is preserved for retries.
- **Internet disappears mid-request:** `AuthApiClient` maps network failures to `status = 0, NETWORK_ERROR`; `classifySyncError()` keeps row `pending` without consuming `attempt_count` and pauses the queue.
- **Backend restarts mid-request:** PostgreSQL transaction wraps `sync_idempotency_keys` reservation + activity mutation + completion mark together, so restarts roll back cleanly leaving zero stuck `'processing'` rows.
- **Same operation retried:** `Idempotency-Key: <op_uuid>` matches the committed row in `sync_idempotency_keys` and replays the original response (`deduplicated: true`) without re-executing or bumping `version`.
- **Server succeeds, client never receives response (timeout-after-commit):**
  - Retry reuses the exact same `op_uuid` (guaranteed by immutability guard `attempt_count === 0 && state === 'pending'`).
  - Backend replays the canonical `200 OK` response (`deduplicated: true`).
  - **Risk:** If more than 30 days pass offline before retry, `sync_idempotency_keys` expires (once pruning is enabled); the retry would then hit `409 VERSION_CONFLICT` with the already-applied server state. Phase 4 reconciliation should detect "local desired state === server state" as an **auto-resolvable no-op conflict**!

---

## 4. Identified Bugs and Risks

| ID | Severity | Location | Finding |
|---|---|---|---|
| **BUG-01** | **High** | `apps/mobile/src/services/sync/activitySyncService.ts:127-146` | `410` tombstone confirmation on `delete` only calls `markSynced()` when `targetActivity.serverId` is truthy. If `executeDelete()` used `claimed.payload.serverId`, the delete falls through and is wrongly marked `failed` instead of `synced`. |
| **BUG-02** | **High** | `apps/mobile/src/features/activity/screens/ActivityDetailScreen.tsx:58` | Calls `getLatestSyncJob(activityId)` instead of checking for any unsettled `conflict` job. Editing a conflicted activity creates a newer `pending` row, hiding the `conflict` state and `serverSnapshot` from the UI. |
| **BUG-03** | **High** | `apps/mobile/src/services/sync/activitySyncApi.ts:97` *(unused)* | No pull/delta reconciliation runner exists on mobile. Multi-device edits and deletions never reach other devices until a mutation collides. |
| **BUG-04** | **Medium** | `apps/mobile/src/services/storage/localActivityRepository.ts:359-362` | Editing an activity already in `conflict` leaves `local_activities.sync_status = 'conflict'` while stacking new `pending` update rows with stale `expectedServerVersion` behind the blocked conflict job. |
| **BUG-05** | **Medium** | `apps/api/src/modules/activities/services/activity-sync.service.ts` (`uploadGpsBatch`, `syncGymDetails`, `syncSwimDetails`) | Mid-upload server deletion returns `404 Not Found` (`findByIdForUser` excludes deleted rows) instead of `410 ACTIVITY_DELETED`, causing mobile to mark it `failed` instead of `conflict`. Detail endpoints also do not increment `activities.version` or check `expectedVersion`. |
| **BUG-06** | **Medium** | `apps/mobile/src/features/home/screens/HomeScreen.tsx:229`, `ActivityHistoryScreen.tsx:152-183`, `NotificationsScreen.tsx:37-47` | UI copy lumps `conflict` into `"X pending sync"` / `"waiting to upload"` with no dedicated conflict badge, count, or navigation link to resolve it. |
| **BUG-07** | **Medium** | `apps/mobile/src/services/storage/migrations/activityMigrations.ts` | No `base_server_snapshot_json` on `local_activities` (prevents safe 3-way field-level merge) and no dedicated conflict-resolution record/audit columns. |
| **BUG-08** | **Low** | `apps/api/src/modules/activities/services/activity-sync.service.ts:141-151` | `upsertActivityEnvelope()` `payload_hash` covers only `sportType|engineType|startedAtUtc`, and `POST /sync` / detail endpoints ignore the `Idempotency-Key` header. |
| **BUG-09** | **Low** | `apps/api/src/modules/activities/repositories/sync-idempotency.repository.ts:116` | `pruneExpired()` is never scheduled in `apps/worker` or `apps/api`, so `sync_idempotency_keys` will grow unboundedly over time. |
| **BUG-10** | **Low** | `apps/api/src/modules/activities/services/activity-sync.service.ts` (conflict catch path) | When `updateWithVersionCheck` returns `'conflict'`, re-reading with `includeDeleted: false` omits `serverActivity` if the row was concurrently soft-deleted in the micro-window between statements. |
| **BUG-11** | **Low** | `apps/mobile/src/features/auth/AuthContext.tsx:419-435` | `logoutAll()` omits `resolvedGoogleAdapter.signOutNative()`, and `deleteAccount()` does not purge or isolate the deleted account's local SQLite records. |
| **BUG-12** | **Low** | `apps/mobile/src/services/sync/activitySyncService.ts:346` | `executeUpdate()` ignores `serverId` in `claimed.payload` and throws a plain `Error`, landing in `invalid_payload` rather than a recoverable state if `activity.serverId` is unexpectedly null. |

---

## 5. Data Integrity & Security Analysis

| Control | Current State | Assessment & Gap |
|---|---|---|
| **User ownership checks** | Every backend endpoint enforces `@UseGuards(JwtAuthGuard)` and scopes SQL strictly by `user_id = $user.id`. `SyncCoordinator` checks `job.userId === activeUserId` before claiming and before each job. | **Strong.** Must be maintained on any new conflict-resolution or delta-pull paths. |
| **Firebase identity mapping** | `JwtAuthGuard` verifies Firebase ID tokens via Admin SDK and resolves PostgreSQL `users.id` UUID. Mobile `identityMappingStore` caches verified mapping only (never tokens) and blocks raw Firebase UID fallback. | **Strong.** Delta pull and conflict resolution must stay strictly gated on `identityStatus === 'verified'`. |
| **Cross-user conflict isolation** | `sync_queue` queries always filter `WHERE user_id = ?`; `sync_idempotency_keys` PK is `(user_id, idempotency_key)`. | **Strong.** Any new `activity_conflicts` table or snapshot column must include `user_id` and scope every query by `(user_id, ...)`. |
| **Server snapshot validation** | `extractVersionConflictData()` validates `currentVersion` (positive int) and checks `serverActivity.serverId` + `version`; `extractActivityDeletedData()` validates ISO `deletedAtUtc`. | **Needs hardening:** Before saving/applying any snapshot in Phase 4, also verify `serverActivity.clientActivityId === local.clientActivityId` (or `serverActivity.serverId === local.serverId`), `sportType === local.sportType`, and `engineType === local.engineType` to prevent mismatched snapshot poisoning. |
| **Sensitive data exposure** | Backend & mobile loggers never log tokens, titles, notes, or raw GPS coordinates. | **Good.** Maintain rule in conflict logging: log only `{ userId, activityId, conflictId, type, resolution, serverVersion }` — never `title`, `notes`, or coordinates. |
| **Tombstone authorization** | `DELETE` and `GET ?includeDeleted=true` are scoped to `user_id = $user.id`. Another user receives `404`. | **Strong.** Do not leak whether a foreign UUID exists or was deleted (same `404` for absent vs foreign). |
| **Conflict record retention** | Currently kept indefinitely on `sync_queue.server_snapshot_json`. | **Gap:** Define retention policy (e.g., retain resolved conflict audit metadata for 30 days without keeping unnecessary duplicate snapshots; never auto-delete *unresolved* conflicts). |
| **Idempotency & immutability** | `sync_queue` enforces `state = 'pending' AND attempt_count = 0` before any mutation/coalescing. | **Strong.** Conflict resolution must create a **new** `op_uuid` for any new `PATCH`/`DELETE` after a conflict, and mark the conflicted job `'cancelled'` or `'resolved'` — never mutate the conflicted row's `op_uuid` or `payload_json`. |

---

## 6. UX Gaps

Inspected screens: `HomeScreen.tsx`, `ActivityOverviewScreen.tsx`, `ActivityHistoryScreen.tsx`, `ActivityDetailScreen.tsx`, `NotificationsScreen.tsx`, and `navigation/types.ts`.

1. **No Edit or Delete UI yet:** `ActivityDetailScreen` currently displays persisted metrics, badges, and notes, but does not expose Edit (`title`, `notes`, `visibility`) or Delete actions. Those mutations exist in `LocalActivityRepository` and the sync engine only.
2. **Conflict is a dead end:** `ActivityDetailScreen` shows a red `Conflict` badge and generic message with **no action button** (`canRetry: false`). Users cannot compare local vs server or resolve the issue.
3. **Conflicts hidden by newer edits:** `ActivityDetailScreen` queries `getLatestSyncJob(activityId)`, not the oldest unsettled / conflicted job.
4. **Misleading summary copy:**
   - `HomeScreen` shows `"X saved · Y pending sync"` even when `syncSummary.conflict > 0`.
   - `ActivityHistoryScreen` shows `"Y pending sync"` (only turning the badge red when `failed > 0 || conflict > 0`, without stating how many are conflicts).
   - `NotificationsScreen` shows `"Y workouts waiting to upload"` / `"ready to sync when connected"` even when those workouts are in `conflict`!
5. **No dedicated Conflict Review route:** `AppStackParamList` (`apps/mobile/src/navigation/types.ts`) has no `ConflictReview` screen or filter pill (`Conflicts`) in `ActivityHistoryScreen`.
6. **Design system alignment:** Existing tokens already provide the exact semantic colors needed: `bgCanvas: '#080B09'`, `brandPrimary: '#39E66B'`, `surfaceCard: '#151C17'`, `borderSubtle: '#28332B'`, `statusError: '#FF5A5F'`, `statusErrorTint`, `statusWarning: '#FFB547'`, `statusWarningTint`, `Roboto Condensed` display titles, `IBM Plex Sans` body/tabular KPIs, and reusable `Badge`, `Button`, `Card`, `ScreenContainer`, `ScreenHeader`, `Icon`.

---

## 7. Recommended Conflict-Resolution Strategies

No single strategy fits every conflict. Apply the narrowest safe rule per conflict class:

| Conflict Class | Recommended Strategy | Rationale |
|---|---|---|
| **1. Clean idempotent no-op** (`local desired fields === server fields`) | **Auto-resolve (accept server version)** | Common after 30-day idempotency expiry or identical edits on two devices. Zero user data lost. |
| **2. Disjoint metadata edits** (with valid `base_server_snapshot_json`: e.g., Device A edited `title`, Device B edited `notes`) | **3-way field-level merge → push merged `PATCH` with `expectedVersion = server.version` & fresh `op_uuid`** | Preserves both edits safely without bothering the user. Only eligible for `title`, `notes`, `visibility` when `base` exists and neither side deleted the record. |
| **3. Overlapping metadata edits** (both edited same field, e.g. `title` or `notes`, or `base` missing) | **Manual user resolution** (`Keep mine`, `Use server`, or `Custom field pick`) | Never silently discard user-written notes or titles. |
| **4. `update` vs server delete (`410 ACTIVITY_DELETED`)** | **Manual user resolution** (`Remove from this device` OR `Save as new workout` with new `clientActivityId`) | Protects edited notes/titles and all GPS/Gym/Swim data from silent loss. |
| **5. `delete` vs server delete (`410 ACTIVITY_DELETED`)** | **Auto-resolve (`tombstone_confirmed`)** | Both intents agree the activity should be deleted. Fix BUG-01 so fallback `payload.serverId` still confirms sync. |
| **6. `delete` vs server update (`409 VERSION_CONFLICT`)** | **Manual user resolution** (`Keep server version` OR `Delete updated workout` with `expectedVersion = server.version`) | Prevents blindly deleting newer edits made on another device (e.g., notes added on tablet). |
| **7. `create` vs server delete (`410 ACTIVITY_DELETED`)** | **Manual user resolution** (`Remove local copy` OR `Save as new workout`) | Avoids silently resurrecting deleted workouts or destroying local recordings. |
| **8. `409 IDEMPOTENCY_CONFLICT`** | **Diagnostic conflict — require refresh + explicit review (never auto-regenerate key)** | Signals a client bug or corrupted payload; retrying blindly could duplicate or overwrite data. |
| **9. GPS / Gym / Swimming details** | **Immutable / append-safe on creation; never auto-overwrite in v1.0** | v1.0 treats recorded trackpoints, exercises/sets/weights, and swim pool/laps as captured workout truth. Server updates are currently metadata-only (`title`, `notes`, `visibility`). Any future detail editing must add its own version check. |

---

## 8. Required Database & SQLite Changes

### SQLite (Mobile) — Additive Migration v7
- Keep migrations v1–v6 untouched.
- Add **`base_server_snapshot_json TEXT`**, **`last_synced_at_utc TEXT`**, and **`deleted_source TEXT CHECK (deleted_source IN ('local', 'server'))`** columns to `local_activities`.
- Add **`sync_metadata`** table (key-value per `user_id`) for `activities_delta_cursor_utc` / `activities_delta_cursor_id` (enabling incremental `GET /api/v1/activities` pull sync).
- Add **`activity_conflicts`** table (scoped by `user_id`, FK to `local_activities(id)`) storing durable, inspectable conflict records (`conflict_id`, `user_id`, `activity_id`, `op_uuid`, `conflict_type`, `status` (`open`/`resolved`/`dismissed`), `base_snapshot_json`, `local_snapshot_json`, `server_snapshot_json`, `conflicting_fields_json`, `resolution_strategy`, `resolved_at_utc`, `created_at_utc`, `updated_at_utc`).

### PostgreSQL (Backend) — Minimal Additive Changes
- **No new conflict table required on PostgreSQL** for v1.0 (PostgreSQL remains the single source of truth; optimistic concurrency + tombstones + client-side conflict records handle resolution cleanly).
- Schedule `SyncIdempotencyRepository.pruneExpired()` in `apps/worker` (daily BullMQ repeatable job) — zero schema migration required.
- Optional future migration (only if multi-device detail editing is approved later): add `version` check to detail endpoints and/or tombstone retention metadata.

---

## 9. Required API Changes

Minimal, backward-compatible adjustments only:
1. **Detail endpoints (`POST /gps/batch`, `PUT /gym`, `PUT /swimming`):** Check `findByIdForUser(..., includeDeleted: true)` so a soft-deleted activity returns **`410 ACTIVITY_DELETED`** (`{ deletedAtUtc, serverVersion }`) instead of `404 Not Found` (fixes BUG-05).
2. **`updateActivity` / `deleteActivity` conflict response:** On `conflict`, read latest row with `includeDeleted: true`; if concurrently deleted, return `410 ACTIVITY_DELETED` instead of `409` without `serverActivity` (fixes BUG-10).
3. **`410 ACTIVITY_DELETED` payload:** Optionally include `serverId` and `clientActivityId` alongside `deletedAtUtc` and `serverVersion` for stronger client snapshot validation.
4. **No new conflict-resolution REST endpoint needed:** Resolutions execute through existing idempotent `PATCH /activities/:id`, `DELETE /activities/:id`, `POST /activities/sync`, and `GET /activities` endpoints.
5. **Deferred (if owner approves later):** `POST /activities/sync` header `Idempotency-Key` storage in `sync_idempotency_keys` (currently deduplicated safely via `UNIQUE (user_id, client_activity_id)` + `payload_hash`).

---

## 10. Required Mobile Changes (For Later Implementation Phases)

1. **Bug fixes:** Fix BUG-01 (`410` delete fallback `serverId`), BUG-02 (`getOpenConflictForActivity()` in `ActivityDetailScreen`), BUG-04 (editing while in `conflict`), BUG-12 (`executeUpdate` `serverId` check), BUG-11 (`logoutAll` native Google sign-out).
2. **Delta pull & reconciliation service:** Invoke `ActivitySyncApi.listActivities({ updatedSinceUtc, includeDeleted: true, cursor })` on app foreground / manual refresh / post-push, safely reconciling clean synced rows while converting dirty-local vs changed-server rows into explicit conflict records (never overwriting local edits).
3. **Conflict engine & repository:** `ConflictRepository` + `ConflictResolutionService` supporting auto no-op resolution, safe 3-way disjoint field merge, and manual resolutions (`keep_local`, `use_server`, `merge_fields`, `delete_anyway`, `save_as_new`, `remove_local`).
4. **Shared contracts (`packages/shared`):** Add `ConflictType`, `ConflictStatus`, `ConflictResolutionStrategy`, `ActivityConflictRecord`, and `ConflictFieldDiff` types.
5. **UI / Navigation (Phase 4.4):** Conflict Review screen (`ConflictReview` in `AppStackParamList`), conflict banner/filter in `ActivityHistoryScreen`, truthful conflict counts on `HomeScreen` and `NotificationsScreen`, and `"Review conflict"` action on `ActivityDetailScreen`.
6. **Note on Activity Edit/Delete UI:** Full end-to-end user editing/deleting flows require Edit/Delete controls on `ActivityDetailScreen` (can ship alongside or immediately before Phase 4.4).

---

## 11. Testing Requirements

1. **Unit tests (`shared` + `mobile`):**
   - 3-way diff & merge truth table (disjoint fields, identical edits, same-field overlap, explicit `notes: null` clear vs omit, missing `base`).
   - Snapshot identity validation (mismatched `clientActivityId` / `sportType` rejected).
   - Conflict state machine transitions & immutability invariants (`op_uuid` never regenerated on retry; new `op_uuid` created on resolution push).
   - `410` delete confirmation with `serverId` sourced from `payload.serverId` (BUG-01 regression).
   - `getOpenConflictForActivity()` returning open conflict even when newer `pending` edits exist (BUG-02 regression).
2. **SQLite integration tests (`mobile`):**
   - Migration v6 → v7 preserving all existing rows, `op_uuid`s, and `server_snapshot_json`.
   - Delta pull reconciliation (clean remote update applied, clean remote delete tombstoned, dirty local + remote update → conflict without data loss, dirty local + remote delete → `activity_deleted` conflict).
   - Cross-user conflict isolation (`userA` cannot query, view, or resolve `userB`'s conflicts).
   - Chained resolution (`update` conflict resolved with `keep_local` unblocks queued `delete` or updates `expectedServerVersion`).
   - Anti-loop guard (repeated `409` on resolution re-opens conflict for user review; never auto-loops).
3. **Backend integration tests (`api`):**
   - Detail upload (`gps/batch`, `gym`, `swimming`) returning `410 ACTIVITY_DELETED` on soft-deleted activity.
   - Concurrent `PATCH` + `DELETE` returning `410` with tombstone metadata rather than bare `409`.
   - `sync_idempotency_keys` pruning removes only expired rows (`expires_at <= NOW()`).
4. **Physical-device tests (two-device or device + curl simulation on Samsung Galaxy A35):**
   - Offline edit on phone + simulated server edit → reconnect → conflict banner → `ConflictReview` → resolve each action (`Keep mine`, `Use server`, `Merge`).
   - Server delete while phone offline with local edit → reconnect → `Remove from device` and `Save as new workout`.
   - Account switch during open conflict → zero leakage across accounts.

---

## 12. Dependencies & Implementation Order

1. **Prerequisites / Existing Foundation:** Phase 2 (backend `PATCH`/`DELETE`/`GET` + migration `007`), Phase 3A (verified identity mapping), and Phase 3B.1–3B.4 (SQLite v6, queue ordering, `ActivitySyncApi`, `ActivitySyncService`).
2. **Recommended Implementation Order:**
   - **Phase 4.2 — Bug Fixes, Shared Contracts & SQLite v7:** Fix BUG-01, BUG-02, BUG-04, BUG-11, BUG-12; add backend `410` detail checks (BUG-05) & conflict race fix (BUG-10); schedule `pruneExpired()` (BUG-09); add shared conflict types & SQLite v7 (`activity_conflicts`, `base_server_snapshot_json`, `sync_metadata`).
   - **Phase 4.3 — Delta Pull Reconciliation & Conflict Resolution Engine:** Implement `ActivityPullSyncService`, `conflictMerge.ts`, `ConflictRepository`, and `ConflictResolutionService` with full unit/SQLite tests.
   - **Phase 4.4 — Conflict Resolution UI & UX:** Add `ConflictReviewScreen`, Activity History conflict filter/banner, `ActivityDetailScreen` conflict card + Edit/Delete controls (if approved), truthful counts in `HomeScreen`/`NotificationsScreen`.
   - **Phase 4.5 — Multi-Device & Physical-Device Verification:** Execute automated suite + Samsung Galaxy A35 live verification (note: resolve stale `EXPO_PUBLIC_API_BASE_URL` in `apps/mobile/.env` first).
