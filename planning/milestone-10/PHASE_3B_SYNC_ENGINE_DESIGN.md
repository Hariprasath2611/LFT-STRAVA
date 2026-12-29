# LFT-STRAVA — Milestone 10, Phase 3B.1
## Mobile Synchronization Engine — Audit & Implementation Design

> **Status:** Design Complete — Awaiting Owner Approval Before Phase 3B.2 Implementation  
> **Branch / Baseline:** `main` @ `a4932a2` (Phase 2 & Phase 3A complete, clean working tree)  
> **Scope Rule:** Audit and design only. No application code, SQLite migrations, or API contracts modified in Phase 3B.1.

---

## 1. Current Implementation Audit (Verified Against Source)

| Component | Path | Verified Current Behavior | Confirmed Gap(s) |
|---|---|---|---|
| `SyncQueueRepository` | `apps/mobile/src/services/sync/syncQueueRepository.ts` | Single `sync_queue` table (v5); atomic `claimJob()`, `saveEnvelopeAck()`, `advanceGpsCursor()`, `markSynced()`, `markFailure()`, `resetJobForManualRetry()`, `resetInterruptedUploads()`, `getSummary()`. | `listEligibleJobs()` (line 101) hardcodes `AND op_type = 'create'`, ignoring all `update` and `delete` jobs. No per-activity ordering guard preventing `update`/`delete` running before `create`. No `cancelled` terminal state. No `cancelPendingJobsForActivity()` helper. |
| `ActivitySyncApi` | `apps/mobile/src/services/sync/activitySyncApi.ts` | Wraps `POST /activities/sync`, `POST /:id/gps/batch`, `PUT /:id/gym`, `PUT /:id/swimming`, `GET /:id/sync-status` via `AuthApiClient`. | Does **not** send `Idempotency-Key: <opUuid>`. Missing `updateActivity()` (`PATCH`), `deleteActivity()` (`DELETE`), and `listActivities()` (`GET`). |
| `AuthApiClient` | `apps/mobile/src/services/api/authApi.ts` | Single-flight forced Firebase ID token refresh on `401`; timeout abort handling; parses `Retry-After`. | `parseErrorResponse()` (line 198) drops `body.error.data` — `ApiClientError` cannot carry `409 VERSION_CONFLICT` (`currentVersion`, `serverActivity`) or `410 ACTIVITY_DELETED` (`deletedAtUtc`, `serverVersion`). |
| `ActivitySyncService` | `apps/mobile/src/services/sync/activitySyncService.ts` | 3-phase `envelope -> details -> done` runner with active-user check, GPS cursor resume, and error handling. | Implements `create` only; loads activity with `includeDeleted: false` (line 69), breaking `delete` jobs. Does not branch on `job.opType`. Does not store canonical `serverActivity` snapshot on `409`. |
| `SyncCoordinator` | `apps/mobile/src/services/sync/syncCoordinator.ts` | Single-flight `inflight` promise, recovers interrupted `uploading` rows, re-checks `getAuthenticatedUserId() !== userId` before every job. | Needs clean summary counts for `cancelled` (excluded from `totalUnsynced`) and `tombstoned` outcomes. |
| `syncErrorClassifier` | `apps/mobile/src/services/sync/syncErrorClassifier.ts` | Maps `0`/`NETWORK_ERROR`, `408`, `401`, `403`, `409`, `429`, `5xx`, `400`/`422`. | Does **not** handle `410 ACTIVITY_DELETED` (falls through to `invalid_payload` / `failed` instead of tombstone/conflict). Does not preserve `error.data` for conflict snapshots. |
| `syncRetryPolicy` | `apps/mobile/src/services/sync/syncRetryPolicy.ts` | Ladder `[5, 15, 45, 120, 300, 600, 1200, 1800]` s with `±20%` jitter, honors `Retry-After`, default `maxAttempts = 8`. | Complete. Reuse as-is. |
| `syncStatusManager` | `apps/mobile/src/services/sync/syncStatusManager.ts` | Maps queue/activity states to UI labels (`Synced`, `Syncing`, `Retry scheduled`, `Sync failed`, `Conflict`, `Sync pending`, `Local only`). | Missing `cancelled` and explicit `"Needs attention"` grouping metadata for `failed`/`conflict` (for Phase 7 UX). |
| `LocalActivityRepository` | `apps/mobile/src/services/storage/localActivityRepository.ts` | Atomic lifecycle transitions; `completeActivity()` enqueues `create` with UUID v4 `op_uuid`; `updateActivity()` & `softDeleteActivity()` exist. | `updateActivity()` (line 410) only queues `{ version, title }` — drops `notes` (incl. `null`), `visibility`, and `expectedServerVersion` (`existing.serverVersion`). `softDeleteActivity()` (line 604) uses local `version` instead of `serverVersion`, and when `serverId === null` does **not** cancel pending `create` jobs! |
| `LocalGpsPointRepository` | `apps/mobile/src/services/storage/localGpsPointRepository.ts` | Idempotent `INSERT OR IGNORE` by `point_id` / `(session_uuid, segment_index, seq_no)`. | Complete. Upload uses `acceptedOnly: true` sorted deterministically. |
| `LocalIndoorRepository` | `apps/mobile/src/services/storage/localIndoorRepository.ts` | Transactional Gym exercises/sets (`kg`/`lb`, order, rest, notes, completed) and Swim pool/laps (`m`/`yd`, `entryMode`, ordered laps). | Complete. Payload builders already preserve units and ordering. |
| `ActivityDataContext` | `apps/mobile/src/features/activity/ActivityDataContext.tsx` | Strictly gated on verified `internalUserId` (Phase 3A); single-flight `syncNowPromiseRef`; triggers sync on mount & `AppState -> active`. | `retrySyncForActivity()` (line 252) does not reuse `syncNowPromiseRef`, allowing minor `isSyncing` UI flicker. |
| `AuthContext` & `identityMappingStore` | `apps/mobile/src/features/auth/AuthContext.tsx`, `apps/mobile/src/services/auth/identityMappingStore.ts` | Verified SecureStore `{ firebaseUid, internalUserId }` cache; eliminates raw Firebase UID fallback; clears on logout/revoke/mismatch. | Complete. Preserve all safeguards unchanged. |
| Backend Phase 2 | `apps/api/src/modules/activities/` | `POST /sync`, `POST /:id/gps/batch`, `PUT /:id/gym`, `PUT /:id/swimming`, `GET /:id/sync-status`, `GET /:id`, paginated `GET /activities`, idempotent `PATCH /:id`, tombstone `DELETE /:id`, `migration 007`. | Ready and verified live against PostgreSQL 17 + PostGIS 3.5. **Zero backend changes required.** |

---

## 2. Mobile-to-Backend Operation Mapping

| Mobile Queue `op_type` | Backend Endpoint | Headers | Body / Query | Success Ack |
|---|---|---|---|---|
| `create` (phase `envelope`) | `POST /api/v1/activities/sync` | `Authorization`, `Idempotency-Key: <opUuid>` | `SyncActivityEnvelopeRequest` | `201 Created` / `200 OK` (`deduplicated: true`) → persist `serverId`, `serverVersion`, advance `sync_phase = 'details'` |
| `create` (phase `details`, outdoor) | `POST /api/v1/activities/:serverId/gps/batch` | `Authorization`, `Idempotency-Key: <batchKey or opUuid>` | `SyncGpsBatchRequest` (`<= 250` pts, `isFinalBatch` on last) | `200 OK` → advance `gps_cursor_seq` after each committed batch |
| `create` (phase `details`, gym) | `PUT /api/v1/activities/:serverId/gym` | `Authorization`, `Idempotency-Key: <opUuid>` | `SyncGymDetailsRequest` | `200 OK` → mark `synced` |
| `create` (phase `details`, swimming) | `PUT /api/v1/activities/:serverId/swimming` | `Authorization`, `Idempotency-Key: <opUuid>` | `SyncSwimDetailsRequest` | `200 OK` → mark `synced` |
| `update` | `PATCH /api/v1/activities/:serverId` | `Authorization`, `Idempotency-Key: <opUuid>`, `If-Match: "<expectedServerVersion>"` | `{ expectedVersion, title?, notes?, visibility? }` | `200 OK` → update local `server_version`, mark `synced` |
| `delete` | `DELETE /api/v1/activities/:serverId?expectedVersion=N` | `Authorization`, `Idempotency-Key: <opUuid>`, `If-Match: "<expectedServerVersion>"` | none | `200 OK` (or `410 ACTIVITY_DELETED` accepted as tombstone confirmation) → mark `synced` |
| *(delta pull — Phase 6/later)* | `GET /api/v1/activities?limit=25&cursor=...&updatedSinceUtc=...&includeDeleted=true` | `Authorization` | query | `200 OK` `ListActivitiesResponse` *(contract ready; UI pull-sync deferred)* |

---

## 3. Sync Queue Lifecycle State Machine

```text
                ┌────────────┐
                │  pending   │◄──────────────────────────────┐
                └─────┬──────┘                               │
     (superseded /    │ atomic claimJob()                    │ retry_wait timer due
      local delete)   ▼                                      │ or manual retryJob()
  ┌───────────┐ ┌────────────┐    408/429/5xx (attempts<max) │
  │ cancelled │ │ uploading  ├───────────────────────────────┘ (via retry_wait)
  └───────────┘ └─┬──┬──┬──┬─┘
                  │  │  │  │
   200/201 /      │  │  │  └─► 409 VERSION_CONFLICT / IDEMPOTENCY_CONFLICT
   410 on delete  │  │  │      or 410 on update/create ──► ┌──────────┐
                  │  │  │                                   │ conflict │ (needs attention)
                  │  │  └─► 400/403/404/max retries ──────► ┌──────────┐
                  │  │                                      │  failed  │ (needs attention)
                  │  └─► network offline / 401 ───────────► ┌──────────┐
                  │      (pause queue, keep pending)        │ pending  │
                  ▼                                         └──────────┘
             ┌────────┐
             │ synced │ (terminal success; server_id + server_version persisted)
             └────────┘
```

### State Definitions
- **`pending`:** Eligible immediately once prerequisite operations for the same `entity_id` are settled.
- **`uploading`:** Claimed exclusively by the single-flight worker (`attempt_count` incremented). Reset to `pending` on cold start via `resetInterruptedUploads()`.
- **`retry_wait`:** Waiting for exponential backoff (`next_retry_at_utc <= now`).
- **`synced`:** Confirmed by server acknowledgement (or `410` tombstone confirmation on `delete`). Terminal.
- **`failed`:** Permanent failure (`400`, `403`, `404`, exhausted `max_attempts`). Local data untouched; user may trigger manual retry (`resetJobForManualRetry`).
- **`conflict`:** Server `409 VERSION_CONFLICT`, `409 IDEMPOTENCY_CONFLICT`, or `410 ACTIVITY_DELETED` on `update`/`create`. Never silently retries or overwrites; preserves local edits + canonical server snapshot (`server_snapshot_json`) for resolution.
- **`cancelled`:** Terminal non-error state for jobs superseded by local-only deletion or safely coalesced un-sent updates. Excluded from `SyncQueueSummary.totalUnsynced`.
- **Deleted / tombstoned:** Tracked via `local_activities.deleted_at_utc IS NOT NULL` plus `sync_queue` `op_type = 'delete'` reaching `synced`.

---

## 4. Idempotency Strategy

1. **Stable UUID v4 `op_uuid`:** Generated once via `generateSecureUuid()` (`expo-crypto`) when the row is inserted into `sync_queue` inside the local SQLite transaction.
2. **Survives restarts & retries:** Never regenerated when retrying a `pending`, `retry_wait`, or interrupted `uploading` job.
3. **Header propagation:** `ActivitySyncApi` attaches `Idempotency-Key: <opUuid>` on every `POST`, `PATCH`, `PUT`, and `DELETE`.
4. **GPS batch stability:** Each batch retry keeps deterministic `point_id` + `(segment_index, sequence_no)`; server enforces `UNIQUE (activity_id, segment_index, seq_no)` + `ON CONFLICT DO NOTHING`.
5. **New operation = new key:** A genuinely new user edit after the prior edit is `uploading` or `synced` inserts a new `sync_queue` row with a new `op_uuid`.
6. **Coalescing rule (strictly safe):** An un-sent `pending` `update` job (`attempt_count === 0` and `state === 'pending'`) MAY be merged in place (keeping its `op_uuid` since the server has never seen it!). Once a job has **ever been transmitted** (`attempt_count > 0` or `state !== 'pending'`), it is **immutable** — any further edit inserts a **new** `update` row with a new `op_uuid` so we never trigger `409 IDEMPOTENCY_CONFLICT` after a timeout-after-commit!

---

## 5. Version Control & Expected Server Version Strategy

- `local_activities.version`: local optimistic lock counter (starts at `1`, incremented on every local mutation).
- `local_activities.server_version`: canonical PostgreSQL `activities.version` returned by the server (`null` until `create` envelope is acknowledged).
- **Rules:**
  1. Never send local `version` as `expectedVersion` to Phase 2 backend `PATCH`/`DELETE` — always send `expected_server_version` (from `local_activities.server_version` at the moment the mutation runs, or updated sequentially as prior queued `update` jobs complete!).
  2. When a `create` succeeds returning `serverVersion = 1`, persist `server_id` and `server_version = 1` on `local_activities`.
  3. When an `update` succeeds returning `serverVersion = k`, update `local_activities.server_version = k` and patch any remaining queued `pending` `update`/`delete` job whose `attempt_count === 0` so chained offline edits advance cleanly (`1 → 2 → 3`).
  4. On `409 VERSION_CONFLICT`: store `error.data.serverActivity` in `sync_queue.server_snapshot_json`, set `sync_queue.state = 'conflict'` and `local_activities.sync_status = 'conflict'`, keep user's local edits intact, and stop auto-retrying.
  5. **Never silently overwrite** newer server data with stale local data.

---

## 6. Create, Update & Delete Upload Sequences

### 6.1 Create Flow
1. User finishes workout → atomic SQLite tx marks `local_activities.status = 'completed'`, `sync_status = 'pending'`, removes `local_active_session`, inserts `sync_queue(op_type='create', sync_phase='envelope', gps_cursor_seq=0)`.
2. Worker verifies active `internalUserId === job.userId`, atomically claims job (`uploading`).
3. **Phase 1 (`envelope`):** If `!activity.serverId || syncPhase === 'envelope'`, call `POST /activities/sync` with `buildEnvelopePayload(activity)` (always reading latest `local_activities` row so pre-upload edits are included!). Save `serverId` + `serverVersion` + `sync_phase = 'details'`.
4. **Phase 2 (`details`):**
   - **Outdoor GPS:** Load accepted points ordered by `(segmentIndex, sequenceNo)` from `gpsCursorSeq`; upload chunks of `<= 250` (`isFinalBatch: true` on final slice); advance `gps_cursor_seq` after each chunk commits.
   - **Gym:** Load exercises/sets from `localIndoorRepository`; `PUT /:serverId/gym`.
   - **Swimming:** Load pool/laps from `localIndoorRepository`; `PUT /:serverId/swimming`.
5. **Phase 3 (`done`):** Only after all dependent data succeeds, atomically mark both `sync_queue` and `local_activities` as `synced` (unless a newer un-synced `update`/`delete` row exists for the same `entity_id`, in which case keep `local_activities.sync_status = 'pending'`!).

### 6.2 Update Flow
1. `LocalActivityRepository.updateActivity()` atomically updates `local_activities` (`version + 1`).
2. If `server_id === null` and pending `create` has `attempt_count === 0`: no separate `update` job needed (the `create` envelope will carry the latest title/notes/visibility!).
3. Otherwise (already synced, or `create` already sent/in-flight):
   - Record full patch `{ title?, notes?, visibility? }` preserving explicit `notes: null` (use presence flags or `Object.prototype.hasOwnProperty`).
   - If there is an un-attempted `pending` `update` job (`attempt_count === 0`), coalesce into it (updating `payload_json`, keeping `op_uuid`).
   - Otherwise insert a new `update` job with a fresh `op_uuid` and `expected_server_version = existing.serverVersion`.
4. Worker sends `PATCH /activities/:serverId` only after any earlier `create`/`update` job for `entity_id` is `synced`.
   - On `200 OK`: update `server_version`, mark job `synced`, mark activity `synced` if no more unsynced jobs exist for `entity_id`.
   - On `409 VERSION_CONFLICT`: store `server_snapshot_json`, transition to `conflict`.
   - On `410 ACTIVITY_DELETED`: store tombstone metadata, transition to `conflict` (never resurrect!).

### 6.3 Delete Flow
1. `LocalActivityRepository.softDeleteActivity()` sets `deleted_at_utc`, increments `version`.
2. **Case A — Unsynced `local_only` (`server_id === null` and no `create` job has `attempt_count > 0`):**
   - Cancel pending `create` (and any `update`) jobs (`state = 'cancelled'`).
   - Zero network calls; mark `local_activities.sync_status = 'local_only'` (or hidden tombstone).
3. **Case B — Already uploaded (`server_id !== null`) OR `create` already attempted (`attempt_count > 0`):**
   - Cancel any un-attempted (`attempt_count === 0`) `pending` `update` jobs for `entity_id`.
   - Enqueue `op_type = 'delete'` with fresh `op_uuid` and `expected_server_version = existing.serverVersion`.
   - Wait until any in-flight/attempted `create` finishes (so `server_id` exists!).
   - Call `DELETE /activities/:serverId?expectedVersion=N` with `Idempotency-Key` + `If-Match`.
   - On `200 OK` **or** `410 ACTIVITY_DELETED`: confirm local tombstone and mark job `synced`.
   - On `409 VERSION_CONFLICT`: store `server_snapshot_json`, transition to `conflict`.

---

## 7. Error Classification Matrix

| Status / Error | Category | Auto-Retry? | Queue Pause? | Target Queue State | User Action Needed |
|---|---|---|---|---|---|
| Offline / `0` / `NETWORK_ERROR` | `network_unavailable` | Resume on reconnect | **Yes** | `pending` | None (saved locally) |
| `408` / `REQUEST_TIMEOUT` / `AbortError` | `timeout` | Yes (backoff + jitter) | No | `retry_wait` | Optional manual retry |
| `401` (after single token refresh fails) | `auth_expired` | Resume after re-auth | **Yes** | `pending` | Re-sign in |
| `403` | `authorization_denied` | No | No | `failed` | Check account / support |
| `404` | `invalid_payload` | No | No | `failed` | Check status / keep local copy |
| `409 VERSION_CONFLICT` | `version_conflict` | No | No | `conflict` | Resolve (keep local vs accept server) |
| `409 IDEMPOTENCY_CONFLICT` | `idempotency_conflict` | No | No | `conflict` | Needs attention / inspect |
| `410 ACTIVITY_DELETED` (`delete`) | `tombstone_confirmed` | No | No | `synced` | None (already deleted on server) |
| `410 ACTIVITY_DELETED` (`update`/`create`) | `activity_deleted` | No | No | `conflict` | Acknowledge server deletion |
| `429` | `rate_limited` | Yes (honor `Retry-After`) | No | `retry_wait` | None |
| `5xx` | `server_unavailable` | Yes (backoff + jitter) | No | `retry_wait` | None |
| `400` / `422` | `permanent_validation` | No | No | `failed` | Needs attention (keep local copy) |

---

## 8. Account Isolation Guarantees (Phase 3A Preserved)

- All SQLite reads, mutations, queue queries, and recording engines use verified `internalUserId` (PostgreSQL UUID) exclusively.
- Zero raw Firebase UIDs stored as `user_id` or `entity_id`.
- `SyncCoordinator` verifies `activeUserId === job.userId` before **every** queued job and halts immediately on logout/switch.
- Fresh Firebase ID tokens are obtained dynamically by `AuthApiClient` per request (single-flight refresh on `401`) and **never** written into `sync_queue.payload_json` or logs.
- Logging never outputs tokens, GPS coordinates, `title`, or `notes`.

---

## 9. Additive SQLite Migration Requirement (`v6_sync_queue_phase3b`)

Append **only** migration `v6` (never edit shipped `v1`–`v5`):
- Rebuild `sync_queue` adding:
  - `'cancelled'` to `state CHECK (...)`
  - `expected_server_version INTEGER CHECK (expected_server_version IS NULL OR expected_server_version >= 1)`
  - `server_snapshot_json TEXT` (stores canonical `serverActivity` from `409` or tombstone metadata from `410`)
- Preserve all existing rows, `op_uuid`s, `gps_cursor_seq`, and indexes; add composite index `(user_id, entity_id, created_at_utc)` for fast per-activity dependency checks.

---

## 10. Automated Testing Strategy (Phase 3B.2+)

- `AuthApiClient`: preserves `body.error.data` on `ApiClientError`.
- `syncErrorClassifier`: covers all 12 rows above including `410 ACTIVITY_DELETED` differentiation for `delete` vs `update`/`create`.
- `LocalActivityRepository`:
  - Full `update` payload preservation (`title`, `notes`, `notes: null`, `visibility`, `expectedServerVersion`).
  - Safe coalescing of un-attempted `pending` `update` vs creating a new job after an attempted `update`.
  - Unsynced `local_only` delete cancelling pending `create`.
  - Synced delete cancelling un-attempted `update` jobs and enqueueing `delete`.
- `SyncQueueRepository` & `ActivitySyncService`:
  - `create -> update -> delete` ordering enforcement (never run `update`/`delete` before `create`).
  - `Idempotency-Key: <opUuid>` header sent identically across retries and timeout-after-commit replays.
  - `409 VERSION_CONFLICT` persists `server_snapshot_json` without overwriting local edits.
  - `410 ACTIVITY_DELETED` marks `delete` as `synced` and `update` as `conflict`.
  - Chained offline edits advance `expected_server_version` cleanly (`1 -> 2 -> 3`).
  - Cross-account isolation mid-pass stops processing on account switch.
  - `retrySyncForActivity()` shares `syncNowPromiseRef` cleanly.

---

## 11. Physical-Device Acceptance Checklist (Samsung Galaxy A35 — ALL PENDING)

- [ ] **PENDING:** Verified identity offline cold restart (restores cached `internalUserId`, zero wrong-owner rows).
- [ ] **PENDING:** Record outdoor GPS & indoor Gym/Swim workouts while offline (Airplane mode).
- [ ] **PENDING:** Reconnect network and confirm automatic sync completes accurately.
- [ ] **PENDING:** Kill app mid-sync and relaunch; verify interrupted job recovers and deduplicates cleanly.
- [ ] **PENDING:** Force retry of failed/timed-out request; verify zero duplicate activities on PostgreSQL.
- [ ] **PENDING:** Log out User A with pending workout, sign in User B; verify User A's queue is untouched and never uploads under User B.
- [ ] **PENDING:** Drop network mid-GPS batch upload; confirm resume continues from `gps_cursor_seq`.
- [ ] **PENDING:** Verify Gym (`kg`/`lb`, notes, order) and Swimming (`m`/`yd`, laps) match identically in PostgreSQL.
- [ ] **PENDING:** Edit same activity from API (`v2`), edit offline on phone (`expectedVersion: 1`), sync → confirm `409 VERSION_CONFLICT` preserves local edits; delete on API → confirm `410` handling.

---

## 12. Recommended Implementation Order (Phase 3B.2 Onward)

1. **Phase 3B.2 — Contracts & Storage Foundation:** `ApiClientError.data`, SQLite migration `v6`, `syncErrorClassifier` (`410` + `version_conflict`), `syncStatusManager` (`cancelled` + `needsAttention`).
2. **Phase 3B.3 — Queue & Repository Updates:** `LocalActivityRepository` full `update` payload, safe coalescing, `local_only` delete cancellation; `SyncQueueRepository` `create`/`update`/`delete` ordering & `server_snapshot_json`.
3. **Phase 3B.4 — API Adapter & Runner:** `ActivitySyncApi` (`Idempotency-Key`, `PATCH`, `DELETE`, `GET`); `ActivitySyncService` `update`/`delete` dispatch & chained version propagation; `ActivityDataContext` `retrySyncForActivity` single-flight sharing.
4. **Phase 3B.5 — Comprehensive Automated Tests:** Unit + SQLite integration + end-to-end live PostgreSQL verification.
5. **Phase 3B.6 / Phase 7 — UI Conflict & Status Polish + Samsung Galaxy A35 Acceptance Run.**

---

## 13. Risks & Unresolved Questions

- **Timeout during GPS batch #2:** If server inserts batch #2 but client times out before advancing `gps_cursor_seq`, retrying batch #2 is safe because `(activity_id, segment_index, seq_no)` ignores duplicates. However, `isFinalBatch: true` must only fire after all batches reach the server (already ensured by sequential loop).
- **Offline edits after an in-flight `create`:** If a user edits title while `create` is currently uploading `envelope`, the `update` job must wait until `create` finishes (`server_id` persisted) so `PATCH` executes with `expectedServerVersion = 1`.
- **Conflict resolution UX decision (for Phase 7):** Confirm whether users should see a side-by-side modal (`Keep my edits` / `Use server version`) defaulting to the stricter visibility (`only_me > followers_only > everyone`).
- **Pull / delta sync trigger:** Phase 2 `GET /api/v1/activities?updatedSinceUtc=...&includeDeleted=true` is live-verified; decide in a later phase whether pull-sync runs on foreground/pull-to-refresh automatically or after upload passes.

---

## 14. Phase 3B.2 Implementation Summary (Contracts & Storage Foundation)

> **Status:** Complete & Verified (no update/delete network requests implemented yet)

### 14.1 Shared Contract Changes (`packages/shared/src/sync-contracts.ts`)
- Added `'cancelled'` to `SYNC_QUEUE_STATES`.
- Added `'version_conflict'`, `'activity_deleted'`, and `'tombstone_confirmed'` to `SYNC_ERROR_CATEGORIES`.
- Added `VersionConflictErrorData` (`currentVersion`, optional `serverActivity`), `ActivityDeletedErrorData` (`deletedAtUtc`, optional `serverVersion`), `SyncServerSnapshot`, `SyncUpdateQueuePayload` (preserving explicit `notes: null` vs omitted `notes` and `visibility`), and `SyncDeleteQueuePayload`.
- Zero duplication; fully compatible with Phase 2 backend contracts; Firebase UID and internal PostgreSQL UUID remain distinct.

### 14.2 SQLite Migration `v6` (`006_sync_queue_phase3b`)
- SQLite does not support altering `CHECK` constraints in place, so `v6` performs a transactional table rebuild of `sync_queue` (`v1`–`v5` untouched).
- Adds `'cancelled'` to the `state` `CHECK` constraint, plus `expected_server_version` (`>= 1` or `NULL`) and `server_snapshot_json`.
- Copies all existing v5 columns and rows verbatim, preserving `op_uuid`, `payload_json`, `gps_cursor_seq`, `attempt_count`, and all activity records.
- Recreates `ix_sync_queue_user_eligible` and `ix_sync_queue_entity`, adds `ix_sync_queue_user_entity_created (user_id, entity_id, created_at_utc)`, and passes `PRAGMA foreign_key_check`.
- No PostgreSQL migrations added or modified.

### 14.3 `SyncQueueRepository` Storage Foundation & Immutability Safeguards
- Extended `SyncOutboxJob` / `mapRow` with `expectedServerVersion` and `serverSnapshot`.
- Excluded `'cancelled'` from `getSummary()` unsynced totals and blocked manual retry on `'cancelled'` jobs.
- Added:
  - `setExpectedServerVersion()` — guarded by `state = 'pending' AND attempt_count = 0`.
  - `saveServerSnapshot()` — persists canonical `serverActivity` or tombstone metadata.
  - `markCancelled()` — cancels only non-uploading, non-synced rows (`pending`, `retry_wait`, `failed`, `conflict`).
  - `coalescePendingUpdateJob()` — **strictly enforces `attempt_count === 0 && state === 'pending'`**; preserves `op_uuid`, explicit `notes: null` (clear vs omit), and `visibility`; refuses mutation once an operation has ever been attempted (even if reset to `pending` after timeout/retry).
- Kept `listEligibleJobs()` filtering `op_type = 'create'` unchanged until Phase 3B.3/3B.4.

### 14.4 API Error Metadata Parsing (`apps/mobile/src/services/api/authApi.ts`)
- Added optional `data?: Record<string, unknown>` to `ApiClientError` and retained validated plain-object `body.error.data` in `parseErrorResponse()`.
- Added safe validators `extractVersionConflictData()` (`409 VERSION_CONFLICT` → `{ currentVersion, serverActivity? }`) and `extractActivityDeletedData()` (`410 ACTIVITY_DELETED` → `{ deletedAtUtc, serverVersion? }`).
- Zero tokens or sensitive payloads logged; no `PATCH`/`DELETE` API calls added yet.

### 14.5 Status Display Compatibility (`syncStatusManager.ts`)
- Added `case 'cancelled':` display mapping (`Cancelled`, neutral, `canRetry: false`).

### 14.6 Test Evidence
- Added `apps/mobile/test/syncStorageFoundation.spec.ts` (4 test suites covering v5→v6 migration preservation + FK integrity, `expectedServerVersion` / `serverSnapshot` / `cancelled` exclusion, strict `attempt_count === 0 && state === 'pending'` coalescing immutability + `notes: null` + `visibility`, and `ApiClientError` `409`/`410` metadata extraction + malformed rejection).
- Updated `apps/mobile/test/localActivityRepository.spec.ts` migration expectation to `[1, 2, 3, 4, 5, 6]` / version `6`.
- Validation:
  - `pnpm build` — **PASS (exit 0)** (`shared`, `api`, `worker`).
  - `pnpm typecheck` — **PASS (exit 0)** (`shared`, `api`, `worker`, `mobile`).
  - `pnpm lint` — **PASS (exit 0)**.
  - Focused SQLite tests (`localActivityRepository.spec.ts`, `syncStorageFoundation.spec.ts`) — **PASS (exit 0): 2/2 suites, 8/8 tests**.
  - `pnpm test` — **PASS (exit 0): 25/25 suites, 129/129 tests** (`shared`: 11, `api`: 31, `worker`: 3, `mobile`: 84).

### 14.7 Remaining Work for Phase 3B.3
*(Completed in Section 15 below.)*

---

## 15. Phase 3B.3 Implementation Summary (Queue & Repository Updates)

> **Status:** Complete & Verified (no PATCH/DELETE network calls or `Idempotency-Key` headers added yet)

### 15.1 Repository Integration (`apps/mobile/src/services/storage/localActivityRepository.ts`)
- **`updateActivity()`:** Executes inside a scoped `withTransactionAsync(async (tx) => ...)` transaction using `new SyncQueueRepository(tx)` (SQLite savepoint-safe, zero mutex deadlock).
  - Builds an explicit partial `SyncUpdateQueuePayload` preserving `title`, `notes` (explicit `null` distinguished from omitted `notes`), `visibility`, and `expectedServerVersion = existing.serverVersion`.
  - When an activity is still an unsynced `local_only` draft (`server_id === null`, not `synced`, no attempted/settled `create`), skips queueing a separate `update` job so the pending `create` reads the latest row.
  - Otherwise coalesces into the latest `update` job **only when `state === 'pending' && attempt_count === 0`** (preserving its `op_uuid`). If the prior update was already attempted (or none exists), enqueues a new `update` job with a fresh UUID v4 `op_uuid`.
- **`softDeleteActivity()`:** Runs transactionally on scoped `tx`:
  - **Scenario A — Unsynced local-only (`server_id === null` & no attempted/settled `create`):** Cancels all non-uploading/non-synced jobs (`create`, `update`, `delete`) for `(userId, activityId)` preserving audit rows, sets `sync_status = 'local_only'`, and enqueues **zero** `delete` jobs.
  - **Scenario B — Previously synchronized (`server_id !== null` or `create` already attempted):** Cancels superseded un-attempted `pending` `update` jobs, checks `hasActiveDeleteJob()` to avoid duplicate deletes, and enqueues one `delete` job storing canonical `expected_server_version = existing.serverVersion` (never local `version`).
- **`getSyncQueueSummary()`:** Excludes `'cancelled'` alongside `'synced'` so totals match `SyncQueueRepository.getSummary()`.
- **`enqueueSyncOp()`:** Accepts optional `expectedServerVersion` and scoped `executor` (`tx`).

### 15.2 Per-Activity Dependency Ordering (`apps/mobile/src/services/sync/syncQueueRepository.ts`)
- Added `getLatestUpdateJobForActivity()`, `hasPriorUnsettledJob()`, `hasAttemptedOrSettledCreateJob()`, `hasActiveDeleteJob()`, `cancelJobsForActivity()`, and `listEligibleOrderedJobs()` (ready for Phase 3B.4 coordinator switchover).
- Kept `listEligibleJobs()` scoped to `op_type = 'create'` until Phase 3B.4 enables network `PATCH`/`DELETE`, while adding the same dependency guard.
- **Clock-skew-safe ordering rule:** An earlier unsettled row (`state NOT IN ('synced', 'cancelled')`) for the same `(user_id, entity_id)` blocks later operations when `(prior.op_type = 'create' AND target.op_type <> 'create') OR prior.rowid < target.rowid`.
  - `synced` and `cancelled` rows never block.
  - Different activities remain independently eligible (no global serialization).
- **`claimJob()`** enforces `hasPriorUnsettledJob()` atomically before moving a job to `'uploading'`.

### 15.3 Transaction & Account Isolation Safety
- Using the scoped `tx` executor (`SAVEPOINT` under `wrapWithSerializedTransactions`) ensures local activity writes and queue updates commit or roll back together without deadlocking the FIFO mutex.
- Every query filters by verified internal PostgreSQL UUID (`user_id`); no raw Firebase UIDs or auth tokens stored in `sync_queue`.

### 15.4 Test Evidence
- Added `apps/mobile/test/syncQueueIntegration.spec.ts` (5 test suites covering update queueing & coalescing with `op_uuid`/`notes: null`/`visibility`/immutability after attempt, local-only delete cancelling `create` + dependent `update`, synced delete using `serverVersion` + cancelling un-attempted updates + duplicate guard, clock-skew-safe per-activity ordering & cross-account isolation, and transactional rollback).
- Validation:
  - `pnpm test` — **PASS (exit 0): 26/26 suites, 134/134 tests** (`shared`: 11, `api`: 31, `worker`: 3, `mobile`: 89).
  - `pnpm typecheck` — **PASS (exit 0)** (`shared`, `api`, `worker`, `mobile`).
  - `pnpm lint` — **PASS (exit 0)**.
  - `pnpm build` — **PASS (exit 0)** (`shared`, `api`, `worker`).

### 15.5 Remaining Work for Phase 3B.4
1. Add `Idempotency-Key: <opUuid>` header, `updateActivity()` (`PATCH`), `deleteActivity()` (`DELETE`), and `listActivities()` (`GET`) to `ActivitySyncApi`.
2. Update `syncErrorClassifier.ts` to classify `410 ACTIVITY_DELETED` (`tombstone_confirmed` for `delete`, `activity_deleted` conflict for `update`/`create`) and `409 VERSION_CONFLICT` (`version_conflict`).
3. Switch `SyncCoordinator` to `listEligibleOrderedJobs()`.
4. Extend `ActivitySyncService.processJob()` to dispatch `update` and `delete` (including `includeDeleted: true` lookup, `server_snapshot_json` persistence, and chaining updated `server_version` into pending un-attempted dependent jobs).
5. Share `syncNowPromiseRef` in `ActivityDataContext.retrySyncForActivity()`.
