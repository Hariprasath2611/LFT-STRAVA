# LFT-STRAVA — Milestone 10, Phase 3A
## Mobile Synchronization Audit & Identity Foundation

> **Status:** Complete & Unit-Verified — Ready for Review Before Phase 3B  
> **Branch:** `main` (not pushed)  
> **Scope Boundary:** Phase 3A audit + verified identity foundation only. No update/delete queue processing, conflict UI, or Phase 3B implementation started. Phase 2 backend untouched.

---

## 1. Existing Mobile Sync Architecture (Inspected)

| Component | Path | Responsibility |
|---|---|---|
| Firebase Auth & Context | `apps/mobile/src/features/auth/AuthContext.tsx` | Sole Firebase JS SDK auth state, `/api/v1/auth/me` mapping, verified identity cache integration. |
| Identity Mapping Store *(new)* | `apps/mobile/src/services/auth/identityMappingStore.ts` | Hardware-backed SecureStore cache for `{ firebaseUid, internalUserId }` (no tokens/secrets). |
| Authenticated HTTP Client | `apps/mobile/src/services/api/authApi.ts` | Attaches short-lived Firebase ID token, single-flight forced refresh on `401`, revocation callback on persistent `401`. |
| SQLite Schema (v1–v5) | `apps/mobile/src/services/storage/migrations/activityMigrations.ts` | `local_activities`, `local_active_session`, `local_gps_points`, `local_gym_exercises`, `local_gym_sets`, `local_swim_sessions`, `local_swim_laps`, single `sync_queue` (v5 extended). |
| Local Activity Repo | `apps/mobile/src/services/storage/localActivityRepository.ts` | Offline CRUD, lifecycle transitions, version checks, `updateActivity()`, `softDeleteActivity()`, `enqueueSyncOp()`. |
| Sync Queue Repo | `apps/mobile/src/services/sync/syncQueueRepository.ts` | Ownership-scoped outbox operations, atomic claiming, GPS cursor advancement, retry scheduling, interrupted-upload recovery. |
| Sync API Adapter | `apps/mobile/src/services/sync/activitySyncApi.ts` | Calls envelope, GPS batch, Gym, Swimming, and status endpoints via `AuthApiClient`. |
| Sync Runner | `apps/mobile/src/services/sync/activitySyncService.ts` | Multi-phase `envelope -> details -> done` runner with error classification & backoff. |
| Coordinator | `apps/mobile/src/services/sync/syncCoordinator.ts` | Single-flight `inflight` lock per app instance + per-job active user re-check. |
| Retry & Error Policies | `syncRetryPolicy.ts`, `syncErrorClassifier.ts`, `syncStatusManager.ts` | Backoff ladder (`5 s → 30 min`) with `±20%` jitter, `Retry-After`, UI display states. |
| Context Consumers | `ActivityDataContext.tsx`, `GpsTrackingContext.tsx`, `IndoorActivityContext.tsx` | Now strictly gated on `identityStatus === 'verified' && internalUserId`. |

---

## 2. Verified Identity Mapping Flow (Implemented in Phase 3A)

```text
Firebase onAuthStateChanged(snapshot)
        │
        ▼
GET /api/v1/auth/me (Bearer <Firebase_ID_Token>)
   ├── 200 OK -> validateBackendIdentityResponse(me, snapshot.uid)
   │      ├── invalid UUID / UID mismatch / id === firebaseUid
   │      │      -> clear cache, identityStatus='unavailable', internalUserId=null
   │      └── valid PostgreSQL UUID
   │             -> SecureStore.setItem(VERIFIED_IDENTITY_STORAGE_KEY)
   │             -> identityStatus='verified', internalUserId=me.id
   ├── 401 / 403 -> clear cache, sign out unauthenticated
   └── offline / transient error -> readForFirebaseUid(snapshot.uid)
          ├── valid cached mapping matching snapshot.uid
          │      -> identityStatus='verified', internalUserId=cached.internalUserId
          └── missing / mismatched / corrupted
                 -> clear stale entry, identityStatus='unavailable', internalUserId=null
                 -> NEVER substitutes snapshot.uid as local activity owner ID!
```

- **Storage key:** `lft_strava.auth.verified_identity_mapping` (`expo-secure-store`).
- **Stored fields:** `firebaseUid`, `internalUserId`, `verifiedAtUtc`, `source`, `email`, `displayName`, `username`, `emailVerified` — **never** ID tokens, refresh tokens, passwords, or secrets.
- **Validation:** RFC-4122 UUID regex, strict non-equality with `firebaseUid`, strict match between cached `firebaseUid` and active `snapshot.uid`, safe cleanup on corrupt JSON / invalid date / invalid UUID.
- **Lifecycle cleanup:** Cleared on `logout()`, `logoutAll()`, `deleteAccount()`, `handleSessionRevoked()`, and when `onAuthStateChanged(null)` fires.
- **SQLite migration impact:** **None.** Zero schema changes; all existing local activity data preserved.

---

## 3. Verified Sync Pipeline Audit (Current Code Evidence)

| Sync Capability | Current Status | Verified Evidence & Gaps |
|---|---|---|
| **Create activity** | **Working** | `SyncQueueRepository.listEligibleJobs()` selects `op_type = 'create'`. `ActivitySyncService` uploads envelope → persists `serverId`/`serverVersion` → uploads details → marks `synced`. |
| **Update activity** | **Gap (Phase 3B)** | `LocalActivityRepository.updateActivity()` (line 410) enqueues `op_type = 'update'`, **but only includes `{ version, title }` (drops `notes`, `visibility`, and `expectedServerVersion`)**. `SyncQueueRepository.listEligibleJobs()` (line 101) filters **`AND op_type = 'create'`**, so queued updates never run. `ActivitySyncApi` has no `PATCH` method. |
| **Delete activity** | **Gap (Phase 3B)** | `LocalActivityRepository.softDeleteActivity()` (line 604) enqueues `op_type = 'delete'` only when `server_id IS NOT NULL`, **does NOT cancel pending `create` jobs when deleting a `local_only` activity**, leaving an orphaned job that fails with `ACTIVITY_NOT_SYNCABLE`. `listEligibleJobs()` ignores `'delete'`, `ActivitySyncService` passes `includeDeleted: false` (line 69), and `ActivitySyncApi` has no `DELETE` method. |
| **GPS batch upload** | **Working** | Accepted points sliced into `MAX_GPS_BATCH_SIZE: 250` batches in `(segmentIndex, sequenceNo)` order; resumes from persisted `gps_cursor_seq`. |
| **Gym workout upload** | **Working** | Transactional `PUT /:activityId/gym` preserving `kg`/`lb`, exercise order, set order, rest seconds, notes, and completion state. |
| **Swimming session upload** | **Working** | Transactional `PUT /:activityId/swimming` preserving `m`/`yd` pool length, `entryMode`, ordered laps, and `0`-lap sessions. |
| **Idempotency keys** | **Partial** | Stable `op_uuid` already persisted in `sync_queue` across retries, **but `ActivitySyncApi` does NOT yet send `Idempotency-Key: <opUuid>` header** on mutating requests (required for Phase 2 `PATCH`/`DELETE`). |
| **Expected-version handling** | **Gap (Phase 3B)** | Mobile stores `server_version` on `local_activities`, but queued `update`/`delete` payloads store local `version` instead of canonical `server_version`. |
| **Retry & backoff** | **Working** | `syncRetryPolicy.ts` implements `5, 15, 45, 120, 300, 600, 1200, 1800` s with `±20%` jitter and `Retry-After` support. |
| **Token refresh** | **Working** | `AuthApiClient.refreshIdTokenSingleFlight()` performs exactly one forced Firebase token refresh on `401`, triggering `onSessionRevoked` only if the retry also returns `401`. |
| **Duplicate job prevention** | **Working** | `SyncCoordinator.inflight` single-flight lock + atomic `claimJob()` `WHERE state IN ('pending', 'retry_wait')`. Note minor UI flicker gap: `ActivityDataContext.retrySyncForActivity()` does not share `syncNowPromiseRef` (though `SyncCoordinator` still serializes execution). |
| **Conflict & tombstone handling** | **Partial** | `syncErrorClassifier.ts` treats `409` as `isConflict: true` (stops retrying, preserves local edits). **Does NOT yet classify `410 ACTIVITY_DELETED` as tombstone/conflict** (currently falls through to `invalid_payload` / `failed`!). No conflict resolution UI or canonical `serverActivity` snapshot persistence yet. |
| **Account switching & offline recovery** | **Fixed (Identity) / Ready** | **Fixed in Phase 3A:** offline Firebase UID fallback eliminated; `ActivityDataContext`, `GpsTrackingContext`, and `IndoorActivityContext` now strictly require verified `internalUserId`. `SyncCoordinator` re-checks active user before each job. |

---

## 4. Security & Account Isolation

- Internal PostgreSQL UUID (`internalUserId`) is accepted **only** from a validated authenticated `/api/v1/auth/me` response or a previously verified SecureStore entry matching the current `firebaseUid`.
- Cached mapping never stores auth tokens, passwords, or secrets.
- Cross-account switch offline (User A cache → User B login) immediately clears the mismatched cache and returns `identityStatus = 'unavailable'`, `internalUserId = null`.
- `ActivityDataContext`, `GpsTrackingContext`, and `IndoorActivityContext` refuse to read, record, or sync workouts without a verified `internalUserId`.
- Existing local SQLite activity rows are never wiped on logout or account switch.

---

## 5. Changes Made in Phase 3A

- `apps/mobile/src/services/auth/identityMappingStore.ts` *(new)*
- `apps/mobile/src/features/auth/AuthContext.tsx` *(replaced `toFallbackSummary` Firebase UID fallback with verified `identityStore` cache + `internalUserId`, `identityStatus`, `identityError`)*
- `apps/mobile/src/features/activity/ActivityDataContext.tsx` *(gated all SQLite reads, recovery, and sync on verified `internalUserId`)*
- `apps/mobile/src/features/gps/GpsTrackingContext.tsx` *(gated GPS recording on verified `internalUserId`)*
- `apps/mobile/src/features/indoor/IndoorActivityContext.tsx` *(gated Gym/Swimming recording on verified `internalUserId`)*
- `apps/mobile/test/identityMapping.spec.ts` *(new — 5 comprehensive test groups)*
- `planning/milestone-10/PHASE_3A_MOBILE_SYNC_AUDIT.md` *(this document)*

---

## 6. Executed Validation Results

| Command | Result | Details |
|---|---|---|
| `pnpm test` | **PASS (exit 0)** | **24/24 suites, 125/125 tests** (`@lft-strava/shared`: 11, `@lft-strava/api`: 31, `@lft-strava/worker`: 3, mobile: 80 incl. 5 new tests in `identityMapping.spec.ts`). |
| `pnpm typecheck` | **PASS (exit 0)** | `shared`, `api`, `worker`, `mobile`. |
| `pnpm lint` | **PASS (exit 0)** | `eslint .` |
| `pnpm build` | **PASS (exit 0)** | `shared`, `api`, `worker`. |

---

## 7. Remaining Phase 3B Implementation Tasks

1. Extend `ActivitySyncApi` with `Idempotency-Key: <opUuid>` header on mutating requests, plus `updateActivity()` (`PATCH`), `deleteActivity()` (`DELETE`), and `listActivities()` (`GET`).
2. Update `LocalActivityRepository.updateActivity()` to enqueue full `{ title, notes, visibility, expectedServerVersion }` and preserve `notes: null` clearing semantics.
3. Update `LocalActivityRepository.softDeleteActivity()` to cancel/mark superseded any un-uploaded `create` job when deleting a `local_only` (`server_id IS NULL`) activity.
4. Update `SyncQueueRepository.listEligibleJobs()` to process `create`, `update`, and `delete` jobs in strict per-activity dependency order (`create` before `update`/`delete`).
5. Update `ActivitySyncService.processJob()` to dispatch `update` and `delete` flows (including `includeDeleted: true` lookup for `delete`).
6. Update `syncErrorClassifier.ts` to classify `410 ACTIVITY_DELETED` explicitly as tombstone/conflict (`isConflict` or tombstone acceptance on `delete`).
7. Persist `serverActivity` snapshot from `409 VERSION_CONFLICT` (`error.data.serverActivity`) and implement honest `"Needs attention"` status grouping / conflict resolution actions.
8. Add `syncNowPromiseRef` sharing for `retrySyncForActivity()` to eliminate `isSyncing` flicker.

---

## 8. Known Limitations

- **First-ever offline login:** A brand-new user who signs in with Firebase while offline (before `/api/v1/auth/me` has ever succeeded once) sees `identityStatus = 'unavailable'` and cannot record/sync workouts until online once to obtain their verified PostgreSQL UUID. This is intentional to guarantee zero wrong-owner SQLite writes.
- **No physical-device run in Phase 3A:** Unit tests and typecheck/lint/build verified; full on-device testing of offline cold restart with cached identity mapping will run alongside Phase 3B/9 when the Samsung Galaxy A35 is connected.
- **Legacy pre-existing auth note:** `AuthContext.logoutAll()` still does not invoke `resolvedGoogleAdapter.signOutNative()`, and `nitroGoogleOAuthAdapter.signOutNative()` skips native sign-out when `!configured` after app restart. Kept unchanged outside Phase 3A scope.
