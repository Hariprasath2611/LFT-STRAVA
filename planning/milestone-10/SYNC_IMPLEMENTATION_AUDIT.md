# LFT-STRAVA — Milestone 10: Sync Implementation Audit

> **Status:** Phase 0 Audit Complete — Awaiting Owner Review Before Phase 2  
> **Branch / Baseline:** `main` @ `d3a8d42` (clean working tree before creating Milestone 10 planning docs)  
> **Scope Rule:** Planning and contract audit only. No application code modified in Phase 0/1.

---

## 1. Executive Summary

A substantial portion of the **activity creation and sport-detail synchronization foundation** already exists from earlier milestones across `packages/shared`, `apps/api`, and `apps/mobile`. Specifically, idempotent envelope creation, batched GPS ingestion into PostGIS `PointZ`/`LineStringZ`, Gym exercise/set sync, Swimming session/lap sync, SQLite outbox state tracking (v5), exponential backoff with jitter, and Firebase ID token authentication are already implemented and unit-tested.

The **primary missing capabilities** required to complete Milestone 10 cleanly are:

1. **`update` and `delete` (tombstone) HTTP endpoints and mobile queue handlers** (`PATCH` and `DELETE /api/v1/activities/:activityId`), plus fixing `SyncQueueRepository.listEligibleJobs()` which currently filters `op_type = 'create'` only.
2. **Paginated `GET /api/v1/activities` listing** (currently hardcoded to `LIMIT 50`).
3. **Per-operation `Idempotency-Key` (`opUuid`) handling** for mutations beyond initial `create`.
4. **Optimistic concurrency conflict resolution payloads & flows** (`409 Conflict` with canonical server snapshot and `410 Gone` on tombstones, plus mobile conflict recovery policy).
5. **High-severity offline identity consistency check:** when offline before `/api/v1/auth/me` succeeds, `AuthContext` falls back to `user.id = snapshot.uid` (Firebase UID) instead of the stable internal PostgreSQL UUID, which can partition local SQLite rows and `sync_queue` jobs under two different `user_id` keys.
6. **Expanded automated test coverage** (create/update/delete, pagination, timeout-after-commit replay, stale version `409`, tombstone `410`, offline-delete canceling pending create, mid-sync account switch, and live PostgreSQL integration verification).

---

## 2. Existing Components (Verified by Code Inspection)

### 2.1 Shared Contracts (`packages/shared/src/`)
| File | What Exists |
|---|---|
| `activity-contracts.ts` | Lifecycle states (`created`, `in_progress`, `paused`, `completed`, `discarded`), sync states (`local_only`, `pending`, `uploading`, `synced`, `failed`, `conflict`), op types (`create`, `update`, `delete`), sport-to-engine validation, UTC range checks, `ActivityDomainRecord`, `SyncQueueRecord`, `SyncQueueSummary`. |
| `sync-contracts.ts` | `SYNC_QUEUE_STATES` (adds `retry_wait`), `SYNC_PHASES` (`envelope`, `details`, `done`), `SYNC_ERROR_CATEGORIES`, `SYNC_LIMITS` (`MAX_GPS_BATCH_SIZE: 250`, `MAX_GYM_EXERCISES: 60`, `MAX_GYM_SETS_PER_EXERCISE: 50`, `MAX_SWIM_LAPS: 500`, `MAX_RETRY_ATTEMPTS: 8`, `REQUEST_TIMEOUT_MS: 15_000`), request/response interfaces for envelope, GPS batch, Gym, Swimming, and status, plus `buildCanonicalActivityIdentityKey()`. |

### 2.2 PostgreSQL Database (`apps/api/database/migrations/`)
| Migration | Relevant Schema & Constraints |
|---|---|
| `002_activities_gps_indoor.up.sql` | `activities` (`UNIQUE (user_id, client_activity_id)`, sport/engine `CHECK`, `version >= 1`, `deleted_at_utc`, `processing_status`, `updated_at` trigger), `activity_routes` (`raw_geom`, `masked_geom`, `mask_radius_applied_m IN (200,500,1000)`, `bounding_box` GiST indexes), `gps_track_chunks`, `activity_splits`, `exercises_catalog`, `gym_session_exercises`, `gym_sets`, `swim_sessions`, `curated_routes`. |
| `005_activity_sync_details.up.sql` | Adds `activities.payload_hash` and `activities.gps_synced_point_count`; creates normalized `activity_gps_points` (`geometry(PointZ, 4326)`, `UNIQUE (activity_id, segment_index, seq_no)`, `UNIQUE (activity_id, point_id)`); adds `catalog_slug`, `exercise_name`, `muscle_group` to `gym_session_exercises`; adds `notes`, `recorded_at_utc` to `gym_sets`; relaxes `swim_sessions_lap_count_check` to `lap_count >= 0`; creates `swim_laps` (`UNIQUE (activity_id, lap_number)`). |
| `006_firebase_uid_mapping.up.sql` | Maps `firebase_uid` to stable internal `users.id` UUIDs. |

### 2.3 NestJS Backend (`apps/api/src/`)
| File | Current Implementation |
|---|---|
| `modules/activities/activities.controller.ts` | Guarded by `JwtAuthGuard` (Firebase Admin SDK verify + internal UID mapping). Endpoints: `GET /api/v1/activities` (limit 50), `POST /api/v1/activities/sync`, `POST /api/v1/activities/:activityId/gps/batch`, `PUT /api/v1/activities/:activityId/gym`, `PUT /api/v1/activities/:activityId/swimming`, `GET /api/v1/activities/:activityId/sync-status`, `GET /api/v1/activities/:activityId`. |
| `modules/activities/services/activity-sync.service.ts` | SHA-256 identity hash (`sportType\|engineType\|startedAtUtc`), sport/engine validation, UTC range validation, `UNIQUE_VIOLATION` race re-read, tombstone conflict (`409 ACTIVITY_DELETED`), idempotency conflict (`409 IDEMPOTENCY_CONFLICT`), GPS finite-coord validation, Gym unique order & completed-set rep validation, Swimming lap deduplication & metric derivation (`m`/`yd` preserved). |
| `modules/activities/repositories/activity-sync.repository.ts` | Ownership-scoped lookups (`WHERE id = $1 AND user_id = $2 AND deleted_at_utc IS NULL`), transactional envelope insert, `ON CONFLICT DO NOTHING` GPS point inserts, PostGIS `ST_MakeLine` route recomputation & `ST_Length(raw_geom::geography)`, transactional replace for Gym exercises/sets and Swim sessions/laps. |
| `database/repositories/activities.repository.ts` | Already contains `updateWithVersionCheck()` and `softDeleteWithTombstone()` (optimistic `version = $3` checks), **not yet wired to any controller route**. |
| `modules/activities/dto/activity-sync.dto.ts` | Full `class-validator` DTOs for envelope, GPS batch, Gym, and Swimming payloads respecting `SYNC_LIMITS`. |

### 2.4 Mobile SQLite & Sync Layer (`apps/mobile/src/`)
| File | Current Implementation |
|---|---|
| `services/storage/migrations/activityMigrations.ts` | Migrations `v1`–`v5`. `v5` (`005_sync_outbox_extensions`) extends the single `sync_queue` table with `retry_wait`, `sync_phase` (`envelope`/`details`/`done`), `gps_cursor_seq`, `max_attempts`, `last_http_status`, `error_category`, `completed_at_utc`. |
| `services/storage/localActivityRepository.ts` | Full local CRUD + `updateActivity()` (enqueues `op_type = 'update'`) + `softDeleteActivity()` (enqueues `op_type = 'delete'` when `server_id IS NOT NULL`) + `markSyncState()` (refuses `'synced'` without `serverId` + `serverVersion`) + `recoverInterruptedState()`. |
| `services/sync/syncQueueRepository.ts` | Single-table ownership-scoped outbox repo with atomic `claimJob()`, `saveEnvelopeAck()`, `advanceGpsCursor()`, `markSynced()`, `markFailure()`, `resetJobForManualRetry()`, `resetInterruptedUploads()`, and `getSummary()`. |
| `services/sync/activitySyncApi.ts` | Calls envelope, GPS batch, Gym, Swimming, and status endpoints through `AuthApiClient.authenticatedRequest()` (single-flight Firebase token refresh on `401`, no tokens stored in queue/payloads). |
| `services/sync/activitySyncService.ts` | Three-phase idempotent runner (`envelope` → `details` with GPS cursor → `done`). Handles `409` → `conflict`, offline/`401` → `pending` + `pauseQueue: true`, transient → `retry_wait`, permanent → `failed`. |
| `services/sync/syncCoordinator.ts` | Single-flight `inflight` lock per app instance, recovers interrupted `uploading` jobs, re-checks active `userId` before each job, supports manual `retryJob()`. |
| `services/sync/syncErrorClassifier.ts` | Deterministic classification across `network_unavailable`, `timeout`, `auth_expired`, `authorization_denied`, `idempotency_conflict`, `rate_limited`, `server_unavailable`, `permanent_validation`, `invalid_payload`. |
| `services/sync/syncRetryPolicy.ts` | Exponential backoff (`5, 15, 45, 120, 300, 600, 1200, 1800` s) with `±20%` jitter, honors `Retry-After`. |
| `services/sync/syncStatusManager.ts` | Maps queue/activity states to UI labels (`Synced`, `Syncing`, `Retry scheduled`, `Sync failed`, `Conflict`, `Sync pending`, `Local only`). |
| `features/activity/ActivityDataContext.tsx` | Single-flight `syncNowPromiseRef`, runs sync after `refresh()` and on `AppState` → `active`, exposes `syncSummary`, `retrySyncForActivity`, `getLatestSyncJob`. |

### 2.5 Existing Sync Tests
- `apps/api/test/activitySync.unit.spec.ts` (2 tests): identity hash normalization & DTO validation.
- `apps/api/test/activitySync.integration.spec.ts` (1 test): live PostgreSQL test for all 6 sports, PostGIS route geometry, unit preservation, and ownership *(requires Docker/PostgreSQL on port `5433`)*.
- `apps/mobile/test/syncEngine.spec.ts` (6 tests): error classification, retry backoff, UI state labels, all-6-sport sync + duplicate prevention, resumable GPS cursor across DB reopen, offline/auth pause & interrupted upload recovery.

---

## 3. Missing Functionality & Current Gaps

| Area | Gap | Severity |
|---|---|---|
| **Backend Update API** | No `PATCH /api/v1/activities/:activityId` endpoint. `ActivitiesRepository.updateWithVersionCheck()` omits `notes` and does not return canonical server record on conflict or distinguish `410 Gone` tombstone. | High |
| **Backend Delete API** | No `DELETE /api/v1/activities/:activityId` endpoint calling `softDeleteWithTombstone()`. | High |
| **Backend List Pagination** | `GET /api/v1/activities` is hardcoded to `limit = 50`; no cursor/page pagination, sport filter, or `updatedSinceUtc` delta filter. | Medium |
| **Backend Idempotency Keys** | `Idempotency-Key` header / `opUuid` is not accepted, stored, or deduplicated for `update`/`delete` retries (only `client_activity_id` + `payload_hash` exists for `create`). | High |
| **Mobile Queue Selection** | `SyncQueueRepository.listEligibleJobs()` filters `AND op_type = 'create'`, so enqueued `update` and `delete` operations are never processed. | Critical |
| **Mobile Sync Runner (`update` / `delete`)** | `ActivitySyncService.processJob()` only implements `create` and rejects soft-deleted activities (`includeDeleted: false`). `ActivitySyncApi` has no `updateActivity()`, `deleteActivity()`, or `listActivities()`. | High |
| **Mobile `update` / `delete` Enqueue Payloads** | `LocalActivityRepository.updateActivity()` only enqueues `{ version, title }` (drops `notes`, `visibility`, `expectedServerVersion`). `softDeleteActivity()` on an unsynced `local_only` activity does not cancel its pending `create` job. | High |
| **Mobile `Idempotency-Key` Header** | `ActivitySyncApi` does not send `Idempotency-Key: <opUuid>` on mutating requests. | Medium |
| **Offline Identity Key Mismatch** | `AuthContext.toFallbackSummary()` sets `user.id = snapshot.uid` (Firebase UID) when `/api/v1/auth/me` is unreachable offline. Once online, `user.id` becomes the internal PostgreSQL UUID — stranding offline-recorded activities/queue jobs under a different `user_id`. | High |
| **Conflict Resolution Policy & Recovery** | `409 Conflict` stops retrying and preserves local data (good), but lacks canonical server snapshot fetching, `"keep local"` rebase vs `"accept server"` actions, and explicit `"Needs attention"` status copy. | Medium |
| **Route Privacy Masking & Worker Jobs** | `ActivitySyncRepository` computes `raw_geom` only; `masked_geom` / `mask_radius_applied_m` and BullMQ `activity-processing` worker jobs are not yet implemented. | Medium |
| **GPS Batch Insert Performance** | `insertGpsPointsBatch()` issues one SQL `INSERT` round-trip per point (up to 250 queries per batch transaction). Safe functionally, slower for long rides/hikes. | Low |
| **Sync UX & Retry Single-Flight** | `ActivityDataContext.retrySyncForActivity()` does not guard against `syncNowPromiseRef` (though `SyncCoordinator.inflight` prevents concurrent runs, UI `isSyncing` can flicker). Status copy lacks an explicit `"Needs attention"` grouping for `failed`/`conflict`. | Low |
| **Unverified Live Environment** | Docker Desktop (PostgreSQL `5433` & Redis `6379`) is currently stopped and the running API reported `firebaseConfigured: false` during the Milestone 09 audit. | Blocker for live integration tests |

---

## 4. Data Dependencies

```text
Firebase Authentication (Mobile JS SDK)
        │  Authorization: Bearer <Firebase_ID_Token>
        ▼
NestJS JwtAuthGuard (Firebase Admin SDK verifyIdToken + checkRevoked)
        │  maps firebase_uid -> internal users.id (UUID)
        ▼
ActivitiesController (never trusts client userId)
        ├── activities (PK id, UNIQUE (user_id, client_activity_id), version, deleted_at_utc)
        │     ├── activity_gps_points (PointZ 4326, UNIQUE (activity_id, segment_index, seq_no))
        │     ├── activity_routes (raw_geom LineStringZ, bounding_box, masked_geom [planned])
        │     ├── gym_session_exercises -> exercises_catalog -> gym_sets
        │     └── swim_sessions -> swim_laps
        └── sync_idempotency_keys [proposed additive migration 007 for update/delete opUuid]
```

**Mobile SQLite ordering invariant:**
- A `create` job for `entity_id` must complete (`server_id` persisted) before any `update` or `delete` job for the same `entity_id` can execute.
- Deleting an unsynced activity (`server_id IS NULL`) must cancel/mark superseded any un-uploaded `create` job rather than leaving an orphaned failing row.

---

## 5. Identified Risks & Mitigations

| Risk | Mitigation |
|---|---|
| **Offline Firebase UID vs internal PostgreSQL UUID mismatch** | Cache the last verified `{ firebaseUid, internalUserId }` mapping in SecureStore/SQLite metadata so offline sessions keep using the internal PostgreSQL UUID instead of temporarily switching `user_id`. |
| **Timeout after server commit causing duplicate create or stale version error** | `create` deduplicates on `(user_id, client_activity_id)` + `payload_hash`; `update`/`delete` deduplicate via `Idempotency-Key` (`opUuid`) stored atomically in the same PostgreSQL transaction (`sync_idempotency_keys`). |
| **Silent overwrite of newer server edits** | Require `expectedVersion` (`If-Match` / body) on `PATCH` and `DELETE`; reject stale versions with `409 VERSION_CONFLICT` including the canonical server snapshot; preserve unsynced local changes until resolved. |
| **Resurrecting a deleted activity** | Tombstones (`deleted_at_utc IS NOT NULL`) return `410 ACTIVITY_DELETED` on `PATCH`/`DELETE` or `409`/`410` on replay of an old `create`; mobile never silently re-creates a tombstoned activity. |
| **Cross-account queue leakage during logout/switch** | Keep `SyncCoordinator` per-job `getAuthenticatedUserId() !== userId` check; cancel in-flight UI refreshes on logout; never delete unsynced local workouts silently. |
| **Unbounded GPS payload memory/timeouts** | Retain `MAX_GPS_BATCH_SIZE: 250` chunking with persistent `gps_cursor_seq`; upgrade server batch insert to multi-row parameterized `INSERT` or `UNNEST`. |

---

## 6. Proposed Implementation Sequence

1. **Phase 0 (This doc):** Audit repository and document real baseline vs gaps.
2. **Phase 1 (`SYNC_API_CONTRACTS.md`):** Lock unified request/response/error contracts for create, get, list (paginated), update, delete, GPS, Gym, Swimming, idempotency, and conflict handling.
3. **Phase 2 (Backend):** Additive migration `007_sync_idempotency_and_notes` (if approved); add `Idempotency-Key` support, `PATCH /activities/:activityId`, `DELETE /activities/:activityId`, paginated `GET /activities`, canonical conflict responses (`409` / `410`), and multi-row GPS batch insert optimization.
4. **Phase 3 (Mobile Sync Engine):** Fix `listEligibleJobs()` to handle `create`/`update`/`delete` in dependency order; implement `update`/`delete` in `ActivitySyncApi` + `ActivitySyncService`; send `Idempotency-Key: <opUuid>`; cancel pending `create` on unsynced local delete; fix offline `internalUserId` persistence gap.
5. **Phase 4–5 (Idempotency & Conflict Resolution):** Timeout-after-commit replay handling, stale-version conflict persistence, tombstone handling, and documented conflict recovery actions.
6. **Phase 6 (GPS & Indoor Verification):** Verify full PostGIS PointZ/LineStringZ accuracy, Gym exercise/set/unit preservation, Swimming pool/lap preservation, and plan `masked_geom` / worker handoff cleanly without breaking existing engines.
7. **Phase 7 (UX):** Surface honest `Pending`, `Syncing`, `Synced`, `Failed`, and `Needs attention` states using the existing LFT-STRAVA design system.
8. **Phase 8–9 (Security & Testing):** Full unit + live PostgreSQL integration tests (requires Docker Desktop + API with `firebaseConfigured: true`), regression checks, and physical-device verification when Samsung Galaxy A35 is reconnected.
