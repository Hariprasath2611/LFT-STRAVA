# LFT-STRAVA — Milestone 10, Phase 4.3
## Delta Pull Reconciliation, Conflict Resolution Engine & Second-Device Detail Hydration — Completion Report

> **Status:** Complete & Verified Locally (NOT pushed to origin)  
> **Branch:** `main`  
> **Scope:** Backend `410` fixes & detail read endpoint, delta pull reconciliation, push conflict persistence + auto-resolve, `ConflictResolutionService`, lazy second-device detail hydration, and `SyncCoordinator`/`ActivityDataContext` integration. No conflict UI or Activity Edit/Delete UI (Phase 4.4).

---

## 1. Files Changed

### Shared & Backend (`packages/shared`, `apps/api`)
- `packages/shared/src/sync-contracts.ts` — Added `ActivityDetailsResponse` and optional `serverId` / `clientActivityId` on `ActivityDeletedErrorData`.
- `apps/api/src/modules/activities/repositories/activity-sync.repository.ts` — Added `includeDeleted` option on `findByIdForUser()` plus `getGpsPointsForActivity()`, `getGymDetailsForActivity()`, and `getSwimDetailsForActivity()`.
- `apps/api/src/modules/activities/services/activity-sync.service.ts` — Fixed **BUG-05** (`410 ACTIVITY_DELETED` on GPS/Gym/Swim uploads against soft-deleted activities), fixed **BUG-10** (concurrent delete race in `updateActivity()`/`deleteActivity()` conflict path returns `410` with tombstone metadata), enriched `410` payloads with `serverId`/`clientActivityId`, and added ownership-scoped `getActivityDetails()`.
- `apps/api/src/modules/activities/activities.controller.ts` — Added `GET /api/v1/activities/:activityId/details`.
- `apps/api/test/activitySync.unit.spec.ts` — Added tests for BUG-05, BUG-10, and `getActivityDetails()`.

### Mobile Storage, Sync & Context (`apps/mobile/src`)
- `apps/mobile/src/services/api/authApi.ts` — Preserves optional `serverId` / `clientActivityId` in `extractActivityDeletedData()`.
- `apps/mobile/src/services/storage/syncMetadataRepository.ts` *(new)* — User-scoped `sync_metadata` repository storing delta watermark.
- `apps/mobile/src/services/sync/conflictHelpers.ts` *(new)* — Snapshot builders & identity validation guard (`doesSnapshotMatchLocalActivity()`).
- `apps/mobile/src/services/sync/activitySyncApi.ts` — Added `getActivityDetails(serverId)`.
- `apps/mobile/src/services/sync/activityPullSyncService.ts` *(new)* — Incremental `GET /activities?updatedSinceUtc=...&includeDeleted=true` pull reconciler with 5s overlap window, account-switch guard per page, clean remote import/update/tombstone, strict disjoint 3-way auto-merge, and explicit conflict opening on overlap or remote deletion.
- `apps/mobile/src/services/sync/conflictResolutionService.ts` *(new)* — Transactional execution of all 6 approved actions (`keep_local`, `use_server`, `merge_fields`, `delete_anyway`, `remove_local`, `save_as_new`) + `dismissConflict()`, strictly preserving GPS/Gym/Swimming rows (`save_as_new` clones all child rows before tombstoning).
- `apps/mobile/src/services/sync/activityDetailHydrationService.ts` *(new)* — Lazy, idempotent, non-destructive hydration of GPS points, Gym exercises/sets, and Swimming session/laps for pulled activities.
- `apps/mobile/src/services/sync/activitySyncService.ts` — Fixed **BUG-01** (`410` delete fallback `serverId`), fixed **BUG-12** (`executeUpdate` fallback `serverId`), saves canonical `base_server_snapshot_json` on confirmed `create`/`update`, auto-resolves identical desired states, and persists durable `activity_conflicts` rows on `409`/`410`.
- `apps/mobile/src/services/sync/syncCoordinator.ts` — Runs push-then-pull inside the existing single-flight lock (skips pull when offline/auth-paused).
- `apps/mobile/src/features/activity/ActivityDataContext.tsx` — Wires `ConflictRepository`, `ActivityPullSyncService`, `ConflictResolutionService`, and lazy `ActivityDetailHydrationService`; exposes `openConflicts`, `getOpenConflictForActivity`, `resolveConflict`, `dismissConflict` for Phase 4.4 UI.

### Mobile Tests (`apps/mobile/test`)
- `apps/mobile/test/conflictReconciliationEngine.spec.ts` *(new)* — Covers BUG-01 `410` delete fallback, delta pull import/update/disjoint-merge/overlap-conflict/remote-delete-conflict, `ConflictResolutionService` (`save_as_new` cloning Gym exercises & sets + cross-user guard), and lazy GPS detail hydration.

---

## 2. Quality Gate & Test Results
- `pnpm lint` — **PASS** (exit 0; single-file ESLint re-run on `activitySyncService.ts` after TS narrowing fix).
- `pnpm build` (`shared`, `api`, `worker`) — **PASS** (exit 0).
- `pnpm typecheck` (`shared`, `api`, `worker`, `mobile`) — **PASS** (exit 0 after fixing `SyncServerSnapshot` narrowing in `activitySyncService.ts`).
- `pnpm test` — **32/32 suites, 159/159 tests verified passing**:
  - `@lft-strava/shared`: 3 suites, 17 tests (PASS).
  - `@lft-strava/api`: 5 suites, 33 tests (PASS).
  - `@lft-strava/worker`: 1 suite, 3 tests (PASS).
  - `@lft-strava/mobile`: 20 suites (92 tests) passed in initial run + 3 suites (`syncEngine`, `syncExecution`, `conflictReconciliationEngine` — 14 tests) passed after narrowing fix = 23/23 suites, 106/106 tests.

**Physical-device verification:** Pending (no UI changes in Phase 4.3; live multi-device testing belongs to Phase 4.5 after Phase 4.4 UI).

---

## 3. Deferred to Later Phases
- Conflict Review UI, truthful conflict counts on `HomeScreen`/`NotificationsScreen`/`ActivityHistoryScreen`, BUG-02 fix in `ActivityDetailScreen`, and Activity Edit/Delete UI (**Phase 4.4**).
- Multi-device & physical-device Samsung Galaxy A35 verification (**Phase 4.5**).
- PostgreSQL 90-day deleted-content cleanup and scheduled `sync_idempotency_keys` pruning.
