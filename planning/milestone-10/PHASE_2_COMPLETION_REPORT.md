# LFT-STRAVA — Milestone 10, Phase 2 Completion Report
## Backend Activity Synchronization

> **Status:** Implementation Complete & Unit-Verified (Live PostgreSQL integration tests pending Docker Desktop / PostgreSQL `5433`)  
> **Branch:** `main` (not pushed)  
> **Scope Boundary:** Phase 2 backend only. Zero Phase 3 mobile changes made. Migrations `001`–`006` untouched.

---

## 1. Implementation Summary

Extended the existing NestJS/PostgreSQL activity synchronization foundation (`@lft-strava/shared` + `@lft-strava/api`) to satisfy the Phase 1 contracts in `planning/milestone-10/SYNC_API_CONTRACTS.md` without rewriting working code:

- Shared Phase 2 contracts added in `packages/shared/src/sync-contracts.ts` and optional `data?: Record<string, unknown>` error metadata field added in `packages/shared/src/api-contracts.ts` (backward-compatible with existing mobile `ApiErrorBody.details`).
- Additive PostgreSQL migration `007_sync_idempotency_keys` (`.up.sql` & `.down.sql`) added with user-scoped uniqueness, status/response check constraints, retention index, and `updated_at` trigger.
- `GlobalExceptionFilter` updated to pass structured `data` payloads (used for `409 VERSION_CONFLICT` canonical server snapshots and `410 ACTIVITY_DELETED` tombstones) cleanly.
- `ActivitiesRepository` extended with `listPaginated()` (deterministic keyset cursor + delta sync) and `notes` support (`undefined` = untouched vs `null` = clear) inside the existing `updateWithVersionCheck()`, preserving exact return signatures for `database.integration.spec.ts`.
- New `SyncIdempotencyRepository` implementing transactional `reserveOrFetch()`, `markCompleted()`, and `pruneExpired()`.
- `ActivitySyncService` and `ActivitiesController` upgraded with paginated `GET /api/v1/activities`, idempotent `PATCH /api/v1/activities/:activityId`, and idempotent tombstone `DELETE /api/v1/activities/:activityId`.
- `POST /api/v1/activities/sync` tombstone replay standardized from `409` to `410 ACTIVITY_DELETED` per `SYNC_API_CONTRACTS.md`.

---

## 2. Migration Details & Rollback Verification

- **Files added:**
  - `apps/api/database/migrations/007_sync_idempotency_keys.up.sql`
  - `apps/api/database/migrations/007_sync_idempotency_keys.down.sql`
- **Schema (`sync_idempotency_keys`):**
  - Primary key: `(user_id, idempotency_key)` — enforces user-scoped uniqueness at the DB level and prevents cross-user replay.
  - Columns: `operation_type` (`create | update | delete`), `entity_id`, `request_hash`, `status` (`processing | completed`), `response_status`, `response_body` (`JSONB`), `created_at`, `updated_at` (`trg_sync_idempotency_keys_updated_at`), `expires_at` (default `NOW() + INTERVAL '30 days'`).
  - Check constraint: `chk_sync_idempotency_completed_response` enforces `status = 'processing'` has null response fields and `status = 'completed'` has non-null response fields.
  - Indexes: `ix_sync_idempotency_keys_expires` (for `pruneExpired()` retention cleanup) and partial `ix_sync_idempotency_keys_entity (user_id, entity_id) WHERE entity_id IS NOT NULL`.
- **Migrations `001`–`006`:** Unmodified.
- **Verification status:**
  - Paired `.up.sql` / `.down.sql` discovery and SHA-256 checksums verified by `database.unit.spec.ts` (**passed**).
  - Live PostgreSQL apply + rollback + re-apply test added to `activitySync.integration.spec.ts` and updated in `database.integration.spec.ts`, **not yet executed live** because Docker Desktop / PostgreSQL `5433` was unavailable during this run.

---

## 3. GET Pagination & Delta-Sync Behavior

Endpoint: `GET /api/v1/activities`

- **Query DTO (`ListActivitiesQueryDto`):**
  - `limit`: integer `1..100` (default `25`, hardcoded `LIMIT 50` removed).
  - `cursor`: optional opaque base64url JSON cursor (`<= 512` chars).
  - `sportType`: optional validated enum (`running | walking | cycling | hiking | gym | swimming`).
  - `updatedSinceUtc`: optional strict ISO-8601 UTC timestamp.
  - `includeDeleted`: optional strict boolean (`'true' | 'false'`, rejects invalid values like `'maybe'`).
- **Response:** `{ items: CanonicalActivityResponse[], nextCursor: string | null, hasMore: boolean, serverTimeUtc: string }`.
- **Deterministic keyset ordering:**
  - Standard history mode (`updatedSinceUtc` omitted): `ORDER BY started_at_utc DESC, id DESC`, cursor `{ mode: 'started', ts, id }`.
  - Delta sync mode (`updatedSinceUtc` provided): `WHERE updated_at >= $updatedSinceUtc ORDER BY updated_at ASC, id ASC`, cursor `{ mode: 'updated', ts, id }` (prevents skipping boundary rows sharing identical timestamps).
- **Safety:**
  - Mode-mismatch, malformed base64/JSON, invalid timestamp, or invalid UUID cursors return `400 INVALID_CURSOR`.
  - Every query enforces `WHERE user_id = $1` so cursors can never leak another user's records.

---

## 4. PATCH & DELETE Behavior

### `PATCH /api/v1/activities/:activityId`
- Requires `Idempotency-Key` (UUID v4) header; supports optional `If-Match` version header (rejects disagreement with `expectedVersion` as `400 VERSION_MISMATCH`).
- Accepts only `expectedVersion` (`>= 1`), `title` (trimmed, `1..160`), `notes` (`<= 2000` or explicit `null` to clear), and `visibility` (`only_me | followers_only | everyone`). Global `ValidationPipe` (`whitelist: true, forbidNonWhitelisted: true`) rejects unsupported fields.
- Rejects empty patches (none of `title`, `notes`, `visibility` present) with `400`.
- Reuses `ActivitiesRepository.updateWithVersionCheck()` inside a transaction.
- Returns `UpdateActivityResponse` with incremented `serverVersion` and `deduplicated` flag.
- Errors: `404 ACTIVITY_NOT_FOUND` (missing or wrong owner), `409 VERSION_CONFLICT` (with `error.data.currentVersion` and `error.data.serverActivity`), `410 ACTIVITY_DELETED` (with `error.data.deletedAtUtc` and `error.data.serverVersion`), `409 IDEMPOTENCY_CONFLICT`.

### `DELETE /api/v1/activities/:activityId`
- Requires `Idempotency-Key` (UUID v4) header and `expectedVersion` query param or `If-Match` header (rejects missing or mismatched versions with `400`).
- Reuses `ActivitiesRepository.softDeleteWithTombstone()` inside a transaction — never physically deletes activity rows.
- Returns `DeleteActivityResponse` (`serverId`, `clientActivityId`, `serverVersion`, `deletedAtUtc`, `deduplicated`).
- Tombstones are hidden from default `GET /api/v1/activities` and returned in delta sync when `includeDeleted=true`.
- Errors: `404 ACTIVITY_NOT_FOUND`, `409 VERSION_CONFLICT` (with canonical snapshot), `410 ACTIVITY_DELETED` (when already deleted with a different idempotency key), `409 IDEMPOTENCY_CONFLICT`.

---

## 5. Idempotency Implementation

- `requireIdempotencyKey()` validates UUID v4 format on `PATCH` and `DELETE`.
- `computeMutationRequestHash()` builds a canonical SHA-256 hash including `operationType`, `activityId`, `expectedVersion`, and field presence (`notes: null` hashes distinctly from omitted `notes`).
- `SyncIdempotencyRepository.reserveOrFetch()` inserts `(user_id, idempotency_key, ..., status='processing')` with `ON CONFLICT DO NOTHING` inside the **same PostgreSQL transaction** as the mutation.
- **Concurrency:** Simultaneous duplicate requests block on PostgreSQL's primary-key unique index until the first commits (replaying the completed JSON response with `deduplicated: true`) or rolls back (allowing clean execution with zero stuck rows).
- **Failure safety:** Any thrown exception (`409`, `410`, `404`, DB error) rolls back the entire transaction so no idempotency record is falsely marked `completed` or left stuck in `processing`.
- **User scoping:** PK is `(user_id, idempotency_key)`; different users can reuse identical keys independently without seeing each other's responses.
- **Logging:** Private `title`, `notes`, tokens, GPS coordinates, and raw idempotency keys are never logged.

---

## 6. Concurrency & Conflict Resolution

- Optimistic concurrency checks `version = $expectedVersion` atomically on every `UPDATE`.
- Stale versions never overwrite newer server changes; they return `409 VERSION_CONFLICT` containing `currentVersion` and the canonical `serverActivity` snapshot.
- Tombstoned activities return `410 ACTIVITY_DELETED` so offline edits cannot resurrect deleted workouts.
- Replaying an already-completed idempotency key returns the stored response (`deduplicated: true`) even after subsequent version increments.

---

## 7. Firebase Authentication & Ownership Checks

- All `/api/v1/activities` routes remain guarded by `JwtAuthGuard` (Firebase Admin SDK token verification + internal PostgreSQL `users.id` resolution).
- Firebase UID is never used as `activities.user_id`.
- Every repository query filters strictly by authenticated internal `user.id`.
- Client-supplied `userId` / `firebaseUid` fields are rejected by `ValidationPipe` (`forbidNonWhitelisted: true`).

---

## 8. Executed Test Results

| Command | Result | Details |
|---|---|---|
| `pnpm test` | **PASS (exit 0)** | **23/23 suites, 120/120 tests** (`@lft-strava/shared`: 11, `@lft-strava/api`: 31 [incl. 8 suites of Phase 2 unit tests in `activitySync.unit.spec.ts` & migration `007` discovery in `database.unit.spec.ts`], `@lft-strava/worker`: 3, mobile: 75). |
| `pnpm --filter @lft-strava/api test:integration` | **NOT RUN (Blocked)** | Docker Desktop daemon unavailable (`dockerDesktopLinuxEngine` not found); PostgreSQL `5433` offline. Live tests are written in `activitySync.integration.spec.ts` and `database.integration.spec.ts` and ready to execute once Docker Desktop is started. |

---

## 9. Build, Typecheck & Lint Results

- `pnpm build` (`shared`, `api`, `worker`) — **PASS (exit 0)** (and `pnpm --filter @lft-strava/api build` re-run after lint fix: **PASS (exit 0)**).
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`) — **PASS (exit 0)** (and `pnpm --filter @lft-strava/api typecheck` re-run after lint fix: **PASS (exit 0)**).
- `pnpm lint` (`eslint .`) — **PASS (exit 0)** (fixed 1 `no-useless-assignment` finding in `activities.repository.ts`).

---

## 10. Files Changed

- `packages/shared/src/api-contracts.ts`
- `packages/shared/src/sync-contracts.ts`
- `apps/api/database/migrations/007_sync_idempotency_keys.up.sql` *(new)*
- `apps/api/database/migrations/007_sync_idempotency_keys.down.sql` *(new)*
- `apps/api/src/common/filters/global-exception.filter.ts`
- `apps/api/src/database/repositories/activities.repository.ts`
- `apps/api/src/modules/activities/repositories/sync-idempotency.repository.ts` *(new)*
- `apps/api/src/modules/activities/dto/activity-mutation.dto.ts` *(new)*
- `apps/api/src/modules/activities/services/activity-sync.service.ts`
- `apps/api/src/modules/activities/activities.controller.ts`
- `apps/api/src/modules/activities/activities.module.ts`
- `apps/api/test/activitySync.unit.spec.ts`
- `apps/api/test/activitySync.integration.spec.ts`
- `apps/api/test/database.unit.spec.ts`
- `apps/api/test/database.integration.spec.ts`
- `planning/milestone-10/PHASE_2_COMPLETION_REPORT.md` *(new)*

---

## 11. Local Git Commits (`main`, Not Pushed)

- `d762d3c` — `feat(shared-sync): add Phase 2 pagination, update, delete, and error data contracts`
- `60f00a4` — `feat(api-db): add migration 007 sync_idempotency_keys and paginated activity queries`
- `62b1871` — `feat(api-sync): add paginated GET, idempotent PATCH/DELETE, and canonical conflict errors`
- `a68895b` — `test(api-sync): add Phase 2 unit and PostgreSQL integration tests`
- *(This report committed as `docs(m10): add Phase 2 backend sync completion report`.)*

---

## 12. Known Limitations & Deferred Work

- **Live PostgreSQL integration tests pending:** Start Docker Desktop (`docker compose --env-file infrastructure/local/.env -f infrastructure/local/docker-compose.yml up -d`) and run `pnpm --filter @lft-strava/api test:integration` to execute migration `007` apply/rollback, tied-timestamp cursor pagination, delta sync tombstones, and concurrent `PATCH`/`DELETE` idempotency against real PostgreSQL + PostGIS.
- **Phase 3 blocking prerequisite (intentionally deferred):** `AuthContext.toFallbackSummary()` falls back to `user.id = snapshot.uid` (Firebase UID) when offline before `/api/v1/auth/me` responds. Cache the last verified `{ firebaseUid, internalUserId }` mapping in Phase 3 so offline workouts and sync queue rows are always keyed by the stable internal PostgreSQL UUID.
- **Deferred beyond Phase 2:** Mobile `SyncQueueRepository` / `ActivitySyncService` `update` & `delete` wiring (Phase 3), conflict-resolution UI (Phase 5/7), route privacy masking (`masked_geom`) & BullMQ worker post-processing, and multi-row GPS batch insert optimization.

---

## 13. Remote Push Confirmation

Nothing has been pushed to any remote repository. All commits remain local on `main`.
