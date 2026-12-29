# LFT-STRAVA — Milestone 10, Phase 4.2
## Conflict Data Model & Storage Foundation — Completion Report

> **Status:** Complete & Verified Locally (NOT pushed to origin)  
> **Branch:** `main`  
> **Scope:** Shared conflict contracts, SQLite migration v7, `ConflictRepository`, `LocalActivityRepository` snapshot/deletion-source support, and transactional account-scoped local cleanup.

---

## 1. Files Changed

### Shared Package (`packages/shared`)
- `packages/shared/src/conflict-contracts.ts` *(new)* — Conflict categories, lifecycle statuses & transition guards, resolution action compatibility matrix, retention constants (`30`/`90` days), `ConflictServerSnapshot` & `ActivityDetailAvailability`, runtime `validateConflictSnapshot()`, and pure `compareThreeWayMetadata()`.
- `packages/shared/src/index.ts` — Re-exports `./conflict-contracts`.
- `packages/shared/src/activity-contracts.ts` — Adds optional `baseServerSnapshot`, `lastSyncedAtUtc`, and `deletedSource` on `ActivityDomainRecord`.
- `packages/shared/test/conflictContracts.spec.ts` *(new)* — Unit tests for conflict contracts, transitions, action compatibility, snapshot validation, 30-day expiry, and 3-way metadata comparison.

### Mobile Storage & Auth (`apps/mobile`)
- `apps/mobile/src/services/storage/migrations/activityMigrations.ts` — Appends additive SQLite migration `v7` (`007_conflict_resolution_storage`). Migrations v1–v6 untouched.
- `apps/mobile/src/services/storage/conflictRepository.ts` *(new)* — User-scoped `ConflictRepository` with CRUD, snapshot/proposed-merge updates, lifecycle transitions, action validation, and 30-day expiry cleanup.
- `apps/mobile/src/services/storage/localAccountCleanup.ts` *(new)* — Transactional `purgeUserLocalData(db, userId)` deleting all local records strictly owned by `userId`.
- `apps/mobile/src/services/storage/localActivityRepository.ts` — Maps v7 columns, sets `deleted_source = 'local'` in `softDeleteActivity()`, adds `recordServerSyncAcknowledgement()`, `markRemoteDeleted()`, and `purgeUserLocalData()`.
- `apps/mobile/src/features/auth/AuthContext.tsx` — Wires `purgeUserLocalData()` (or optional `onAccountDeleted` callback) into `deleteAccount()` strictly **after** server-side account deletion succeeds.

### Tests (`apps/mobile/test`)
- `apps/mobile/test/conflictStorageFoundation.spec.ts` *(new)* — Tests v6→v7 migration on a populated file-backed DB (preserving activities, `sync_queue`, GPS, Gym, Swimming), reopen idempotency, CHECK constraints, `sync_metadata` PK, partial unique open/resolving conflict index, and FK `RESTRICT`.
- `apps/mobile/test/conflictRepository.spec.ts` *(new)* — Tests CRUD, user isolation, snapshot validation, lifecycle & action guards, proposed merge, 30-day expiry cleanup preserving open conflicts, and transaction rollback.
- `apps/mobile/test/localSnapshotAndCleanup.spec.ts` *(new)* — Tests `recordServerSyncAcknowledgement()` (without overwriting local edits), `local` vs `remote` `deletedSource`, and cross-user safe `purgeUserLocalData()`.
- `apps/mobile/test/localActivityRepository.spec.ts` — Updated expected migration version to `7`.
- `apps/mobile/test/syncStorageFoundation.spec.ts` — Updated v5 upgrade expectation to `[6, 7]` / version `7`.

### Documentation
- `planning/milestone-10/PHASE_4_CONFLICT_RESOLUTION_DESIGN.md` — Recorded approved decisions and Section 13 as-built Phase 4.2 summary.
- `planning/milestone-10/PHASE_4_2_COMPLETION_REPORT.md` *(new)* — This report.

---

## 2. Implemented Capabilities vs Deferred Phases

### Implemented in Phase 4.2
- Strongly typed & runtime-validated conflict contracts (`version_conflict`, `activity_deleted`, `idempotency_conflict`, `concurrent_update`, `remote_deletion_with_local_changes`).
- Conflict lifecycle (`open`, `resolving`, `resolved`, `dismissed`) and action compatibility matrix (`keep_local`, `use_server`, `merge_fields`, `delete_anyway`, `remove_local`, `save_as_new`).
- Pure 3-way metadata comparison (`title`, `notes`, `visibility` only; explicit `notes: null` vs omitted; missing base / deletions / invalid values block auto-merge; zero heavy arrays allowed inside snapshots).
- Additive SQLite migration `v7` (`local_activities` columns, `sync_metadata`, `activity_conflicts` with `ON DELETE RESTRICT` and partial unique index on `status IN ('open', 'resolving')`).
- User-scoped `ConflictRepository` with 30-day expiry cleanup strictly restricted to `resolved`/`dismissed`.
- `LocalActivityRepository` server snapshot / sync timestamp / deletion-source helpers.
- Transactional `purgeUserLocalData()` integrated into `AuthContext.deleteAccount()` strictly after server deletion succeeds.

### Deferred (Not Implemented in Phase 4.2)
- Pull-sync runner & delta reconciliation workflow (`Phase 4.3`).
- Automatic 3-way merge execution in `ActivitySyncService` (`Phase 4.3`).
- Second-device GPS/Gym/Swimming detail hydration (`Phase 4.3`).
- Conflict-resolution UI & Activity Edit/Delete UI (`Phase 4.4`).
- PostgreSQL 90-day deleted-content cleanup job & daily `pruneExpired()` worker schedule.
- Existing Phase 4.1 bug fixes outside storage foundation (BUG-01, BUG-02, BUG-04, BUG-05, BUG-10, BUG-11, BUG-12) remain queued for Phase 4.3/4.4.

---

## 3. Quality Gate & Test Results

All quality gates ran locally in standard sandbox mode and passed with **exit code 0**:
- `pnpm lint` — **PASS** (0 errors, 0 warnings).
- `pnpm build` — **PASS** (`@lft-strava/shared`, `@lft-strava/api`, `@lft-strava/worker`).
- `pnpm typecheck` — **PASS** (`shared`, `api`, `worker`, `mobile`).
- `pnpm test` — **PASS: 31/31 test suites, 152/152 tests**:
  - `@lft-strava/shared`: 3 suites, 17 tests (incl. `conflictContracts.spec.ts`).
  - `@lft-strava/api`: 5 suites, 31 tests.
  - `@lft-strava/worker`: 1 suite, 3 tests.
  - `@lft-strava/mobile`: 22 suites, 101 tests (incl. `conflictStorageFoundation.spec.ts`, `conflictRepository.spec.ts`, `localSnapshotAndCleanup.spec.ts`).

**Physical-device verification:** Not run in Phase 4.2 (no UI or network sync execution changes).

---

## 4. Known Risks & Limitations
- Current `ActivitySyncService` push acknowledgements (`POST /activities/sync`, `PATCH /activities/:id`) return partial ack fields rather than a full canonical snapshot; Phase 4.3 will compose/fetch canonical snapshots safely before invoking `recordServerSyncAcknowledgement()`.
- If `purgeUserLocalData()` throws after server-side `deleteAccount()` already succeeded, the error is logged safely without leaving the deleted session authenticated.
- `apps/mobile/src/features/auth/AuthContext.tsx` now imports `openLocalDatabase` for default `deleteAccount()` cleanup; unit tests can pass `onAccountDeleted` directly to avoid opening native SQLite.
- PostgreSQL `sync_idempotency_keys` pruning and 90-day deleted-content retention are not scheduled yet.

---

## 5. Git Commits (Branch `main`, Local Only, Not Pushed)
1. `601b052` — `feat(shared-sync): add conflict contracts, validators, and 3-way metadata comparator`
2. `a7b54e9` — `feat(mobile-db): add SQLite migration v7 for conflict storage and sync metadata`
3. `fd8c8cb` — `feat(mobile-db): implement user-scoped ConflictRepository with 30-day retention`
4. `525da39` — `feat(mobile-db): add base snapshot tracking and post-delete account cleanup`
5. `c3e0f36` — `test(m10): add conflict storage tests and Phase 4.2 documentation`
