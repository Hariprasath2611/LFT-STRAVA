# LFT-STRAVA — Milestone 10, Phase 4.1
## Conflict Resolution & Server Reconciliation — Implementation Design

> **Status:** Proposed Design — Awaiting Owner Approval Before Phase 4.2 Implementation  
> **Branch / Baseline:** `main` @ `6be11b0`  
> **Companion Audit:** `planning/milestone-10/PHASE_4_CONFLICT_RESOLUTION_AUDIT.md`  
> **Scope Rule:** Design specification only. No application code or migrations implemented in Phase 4.1.

---

## 1. Proposed Architecture

The design preserves PostgreSQL as the server source of truth, SQLite as the offline-first mobile store, `sync_queue` as the single outbox, and Firebase UID → PostgreSQL `users.id` UUID mapping as the strict ownership boundary.

```mermaid
flowchart TD
  UI["Mobile UI (Home, History, Detail, ConflictReview)"] --> ADC["ActivityDataContext (gated on verified internalUserId)"]
  ADC --> SC["SyncCoordinator (single-flight lock)"]
  ADC --> CRS["ConflictResolutionService"]

  SC --> Push["ActivitySyncService (ordered push: create / update / delete)"]
  SC --> Pull["ActivityPullSyncService (delta GET /activities)"]

  Push --> API["ActivitySyncApi (Firebase ID Token + Idempotency-Key + If-Match)"]
  Pull --> API

  Push -->|"409 / 410"| CD["ConflictDetector & 3-Way Merger"]
  Pull -->|"dirty local + newer server"| CD

  CD -->|"no-op or safe disjoint merge"| SQR["SyncQueueRepository (sync_queue v7)"]
  CD -->|"overlapping / delete conflict"| CR["ConflictRepository (activity_conflicts)"]

  CRS --> CR
  CRS --> LAR["LocalActivityRepository (local_activities + base snapshot)"]
  CRS --> SQR

  API --> BE["NestJS ActivitiesController (JwtAuthGuard)"]
  BE --> PG["PostgreSQL + PostGIS (activities + sync_idempotency_keys)"]
```

### Key Architectural Principles
1. **Never silently overwrite local user edits:** Every server change arriving for an activity with unsettled local edits becomes an explicit `activity_conflicts` record (or a verified disjoint 3-way merge).
2. **Never loop automatically on conflicts:** Conflicts stop automated retries for that activity only; independent activities keep syncing.
3. **Preserve existing idempotency invariants:** Conflicted `sync_queue` rows keep their original `op_uuid` and `payload_json`. Resolution actions that send a new server mutation mark the old job `'cancelled'` (or link it as resolved) and enqueue a **new** `sync_queue` row with a **fresh UUID v4 `op_uuid`** and the latest `expected_server_version`.
4. **Zero duplicate outbox:** `activity_conflicts` stores comparison snapshots and resolution audit state; `sync_queue` remains the sole network execution queue.

---

## 2. Conflict Lifecycle & State Machine

```mermaid
stateDiagram-v2
  [*] --> NoConflict

  NoConflict --> Open: "409 VERSION_CONFLICT / IDEMPOTENCY_CONFLICT / 410 on update or create / dirty pull divergence"
  NoConflict --> AutoResolved: "Identical desired state (no-op) or 410 on delete (tombstone confirmed)"
  NoConflict --> AutoMerged: "Disjoint fields with valid base snapshot"

  AutoMerged --> EnqueuedPush: "New op_uuid PATCH queued at server.version"
  AutoResolved --> [*]

  Open --> Resolving: "User picks action (Keep mine / Use server / Merge / Delete anyway / Save as new / Remove local)"
  Resolving --> Resolved: "Local state updated + optional new op_uuid queued + old conflict job settled"
  Resolving --> Open: "Re-conflict on push (new conflict row linked, old preserved as superseded)"
  Open --> Superseded: "Server pull shows newer matching state OR user executes local delete override"

  Resolved --> [*]
  Superseded --> [*]
  EnqueuedPush --> [*]
```

### State Rules
- **`open`:** Active conflict requiring user attention. Blocks automated retries for that `entity_id` only.
- **`resolved`:** User explicitly confirmed a resolution strategy (`resolution_strategy`, `resolved_at_utc` recorded).
- **`superseded`:** Replaced by a newer `open` conflict (e.g., another device edited the activity again while the user was deciding) or by an explicit overriding delete.
- **Anti-loop guarantee:** If a user resolves Conflict #1 with `keep_local` and the pushed `PATCH` hits another `409 VERSION_CONFLICT` (server moved `v3 -> v4` mid-decision), the new conflict creates Conflict #2 (`open`) and marks Conflict #1 `superseded`. **It never auto-retries in a loop.**

---

## 3. Conflict Data Model

### 3.1 Shared Contracts (`packages/shared/src/sync-contracts.ts`)

```ts
export const CONFLICT_TYPES = [
  'version_conflict',
  'activity_deleted_remote',
  'delete_vs_remote_update',
  'create_vs_remote_deleted',
  'idempotency_conflict',
  'pull_divergence',
] as const;
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export const CONFLICT_STATUSES = ['open', 'resolved', 'superseded'] as const;
export type ConflictStatus = (typeof CONFLICT_STATUSES)[number];

export const CONFLICT_RESOLUTION_STRATEGIES = [
  'auto_noop',
  'auto_merge_disjoint',
  'keep_local',
  'use_server',
  'merge_fields',
  'delete_anyway',
  'save_as_new',
  'remove_local',
] as const;
export type ConflictResolutionStrategy = (typeof CONFLICT_RESOLUTION_STRATEGIES)[number];

export interface ActivityMetadataSnapshot {
  title: string;
  notes: string | null;
  visibility: ActivityVisibility;
  serverVersion: number | null;
  deletedAtUtc: string | null;
  updatedAtUtc: string;
}

export interface ConflictFieldDiff {
  field: 'title' | 'notes' | 'visibility';
  baseValue: string | null;
  localValue: string | null;
  serverValue: string | null;
  resolution: 'unchanged' | 'local_only' | 'server_only' | 'both_same' | 'conflict';
}
```

### 3.2 SQLite Migration v7 (`apps/mobile/src/services/storage/migrations/activityMigrations.ts`)

Migrations v1–v6 remain untouched. Append v7 (`007_conflict_resolution_and_delta_pull`):

1. **Extend `local_activities` (`ALTER TABLE ... ADD COLUMN`):**
   - `base_server_snapshot_json TEXT` — Last confirmed server metadata snapshot (`ActivityMetadataSnapshot`), updated on every confirmed `create`/`update` ack and clean pull. Enables 3-way field-level merge.
   - `last_synced_at_utc TEXT` — UTC timestamp of last confirmed server push or pull.
   - `deleted_source TEXT CHECK (deleted_source IS NULL OR deleted_source IN ('local', 'server'))` — Distinguishes local deletion from propagated server tombstone.

2. **Add `sync_metadata` table (per-user delta cursor):**
   ```sql
   CREATE TABLE IF NOT EXISTS sync_metadata (
     user_id                  TEXT PRIMARY KEY NOT NULL,
     activities_cursor_ts_utc TEXT,
     activities_cursor_id     TEXT,
     last_pull_at_utc         TEXT,
     updated_at_utc           TEXT NOT NULL
   );
   ```

3. **Add `activity_conflicts` table (durable, user-isolated conflict records):**
   ```sql
   CREATE TABLE IF NOT EXISTS activity_conflicts (
     conflict_id             TEXT PRIMARY KEY NOT NULL,
     user_id                 TEXT NOT NULL,
     activity_id             TEXT NOT NULL REFERENCES local_activities(id) ON DELETE CASCADE,
     op_uuid                 TEXT,
     conflict_type           TEXT NOT NULL CHECK (conflict_type IN (
                               'version_conflict',
                               'activity_deleted_remote',
                               'delete_vs_remote_update',
                               'create_vs_remote_deleted',
                               'idempotency_conflict',
                               'pull_divergence'
                             )),
     status                  TEXT NOT NULL DEFAULT 'open'
                             CHECK (status IN ('open', 'resolved', 'superseded')),
     base_snapshot_json      TEXT,
     local_snapshot_json     TEXT NOT NULL,
     server_snapshot_json    TEXT,
     conflicting_fields_json TEXT NOT NULL DEFAULT '[]',
     resolution_strategy     TEXT,
     resolved_by_op_uuid     TEXT,
     resolved_at_utc         TEXT,
     created_at_utc          TEXT NOT NULL,
     updated_at_utc          TEXT NOT NULL
   );

   CREATE INDEX IF NOT EXISTS ix_activity_conflicts_user_status
     ON activity_conflicts (user_id, status, created_at_utc DESC);

   CREATE INDEX IF NOT EXISTS ix_activity_conflicts_user_activity
     ON activity_conflicts (user_id, activity_id, status);

   CREATE UNIQUE INDEX IF NOT EXISTS ux_activity_conflicts_open_activity
     ON activity_conflicts (user_id, activity_id)
     WHERE status = 'open';
   ```
   > **Invariant:** At most **one `open` conflict per `(user_id, activity_id)`** at any moment (enforced by partial unique index). Opening a newer conflict atomically marks any prior `open` conflict `'superseded'`.

---

## 4. API Contracts

Reuse existing Phase 2 endpoints (`POST /activities/sync`, `PATCH /activities/:id`, `DELETE /activities/:id`, `GET /activities`) with **three minimal backward-compatible improvements**:

1. **Detail endpoints return `410 ACTIVITY_DELETED` when parent activity is soft-deleted:**
   - Applies to `POST /:activityId/gps/batch`, `PUT /:activityId/gym`, `PUT /:activityId/swimming`.
   - Response body matches existing `410` contract:
     `{ error: { code: 'ACTIVITY_DELETED', message: '...', data: { serverId, clientActivityId, deletedAtUtc, serverVersion } } }`
   - Foreign user IDs or non-existent UUIDs continue returning `404 Not Found` (zero existence leak).
2. **`updateActivity` / `deleteActivity` conflict race closure:**
   - When `updateWithVersionCheck` / `softDeleteWithTombstone` returns `'conflict'`, re-read with `includeDeleted: true`. If `deleted_at_utc !== null`, emit `410 ACTIVITY_DELETED` with full metadata instead of `409` missing `serverActivity`.
3. **Optional enrichment of `ActivityDeletedErrorData`:**
   - Add optional `serverId?: string` and `clientActivityId?: string` so mobile validates snapshot identity on `410` just as strictly as on `409`.

No new conflict-resolution REST endpoint is required on the backend.

---

## 5. SQLite Storage & Ownership Strategy

- **Base snapshot upkeep:** Every time `saveEnvelopeAck()`, `markSynced()` (on `create`/`update`), or clean pull reconciliation commits, refresh `local_activities.base_server_snapshot_json` with `{ title, notes, visibility, serverVersion, deletedAtUtc, updatedAtUtc }`.
- **Single-transaction guarantees:**
  - Opening a conflict updates `activity_conflicts`, `sync_queue.state = 'conflict'`, `sync_queue.server_snapshot_json`, and `local_activities.sync_status = 'conflict'` inside one `withTransactionAsync(async (tx) => ...)` block.
  - Resolving a conflict updates `activity_conflicts.status = 'resolved'`, updates `local_activities` (if changed), marks the old conflicted `sync_queue` row `'cancelled'`, and inserts any new `sync_queue` row (`attempt_count = 0`, fresh `op_uuid`) inside one transaction.
- **Query isolation:** Every method in `ConflictRepository` and `sync_metadata` requires `userId` and filters `WHERE user_id = ?`.
- **Retention policy:**
  - **Unresolved (`open`) conflicts:** Never auto-purged.
  - **Resolved/superseded conflicts:** Retain metadata for 30 days after `resolved_at_utc`/`updated_at_utc`, then prune during idle maintenance.
  - **Server `sync_idempotency_keys`:** Daily BullMQ repeatable job in `apps/worker` invoking `SyncIdempotencyRepository.pruneExpired()`.

---

## 6. Server Reconciliation Workflow (Push-Then-Pull)

```mermaid
sequenceDiagram
  participant App as SyncCoordinator
  participant Push as ActivitySyncService
  participant Pull as ActivityPullSyncService
  participant API as NestJS Backend
  participant DB as Local SQLite (v7)

  App->>App: Check verified internalUserId
  App->>DB: resetInterruptedUploads()
  App->>Push: Run ordered push pass (create/update/delete)
  Push->>API: POST/PATCH/DELETE (Idempotency-Key, If-Match)
  alt 200/201 Confirmed
    Push->>DB: markSynced() + update base_server_snapshot_json
  else 409 VERSION_CONFLICT or 410 on update/create
    Push->>DB: Run 3-way check; auto-resolve no-op / auto-merge disjoint / open activity_conflicts
  else 410 on delete
    Push->>DB: tombstone_confirmed (synced, deleted_source='server')
  end

  App->>Pull: Run incremental delta pull (if online & auth OK)
  loop While hasMore
    Pull->>API: GET /activities?limit=25&updatedSinceUtc=...&includeDeleted=true&cursor=...
    API-->>Pull: items[], nextCursor, hasMore, serverTimeUtc
    loop Each server item
      Pull->>DB: Compare with local_activities (by server_id or client_activity_id)
      alt Not present locally & not deleted
        Pull->>DB: Insert local_activities (synced) + base snapshot
      else Clean local (synced / no unsettled ops)
        Pull->>DB: Apply server update or server tombstone cleanly
      else Dirty local (pending / retry_wait / conflict / failed)
        Pull->>DB: Never overwrite; run 3-way check or open pull_divergence conflict
      end
    end
    Pull->>DB: Save cursor in sync_metadata
  end
```

### Pull Cursor Safety
- Store `{ activities_cursor_ts_utc, activities_cursor_id }` strictly **after** all rows of a page commit to SQLite.
- On the first page of a new sync pass (no mid-pagination cursor), query `updatedSinceUtc = last_pull_at_utc` using `updated_at ASC, id ASC` (already implemented in Phase 2 `listPaginated()`).
- To protect against clock skew or boundary commits, subtract a tiny overlap window (e.g., 5 seconds) when starting a fresh delta pass; processing is idempotent because comparing `server.version <= local.serverVersion` safely skips already-applied rows!
- **Note on missing remote details:** On a fresh second device, `GET /api/v1/activities` imports activity envelopes (metadata + summary metrics) immediately. Lazy detail hydration (`GET` GPS/Gym/Swim details when user opens `ActivityDetailScreen`) can be added in Phase 4.3 or Phase 5 without blocking metadata conflict resolution.

---

## 7. Conflict Resolution Rules & 3-Way Merge Matrix

Evaluated in strict order:

1. **Snapshot Validation Guard (always first):**
   Verify `server.serverId === local.serverId` (when known) OR `server.clientActivityId === local.clientActivityId`, AND `server.sportType === local.sportType`, AND `server.engineType === local.engineType`. If validation fails, refuse auto-merge and open an `idempotency_conflict` / diagnostic conflict.
2. **Delete vs Delete (`delete` + `410` or server `deletedAtUtc !== null`):**
   Auto-resolve as `tombstone_confirmed`. Mark delete job `synced`, set `local_activities.deleted_source = 'server'`.
3. **No-Op Check (identical desired state):**
   If `local.title === server.title`, `local.notes === server.notes`, and `local.visibility === server.visibility` (and neither side deleted), auto-resolve as `auto_noop`: update `local_activities.server_version = server.version`, refresh `base_server_snapshot_json`, cancel redundant job.
4. **3-Way Disjoint Field Merge (metadata only; requires non-null `base_server_snapshot_json`):**

| Field State (`base` vs `local` vs `server`) | Merge Outcome |
|---|---|
| `local === base`, `server === base` | `unchanged` |
| `local !== base`, `server === base` | `local_only` → keep `local` |
| `local === base`, `server !== base` | `server_only` → take `server` |
| `local !== base`, `server !== base`, `local === server` | `both_same` → converge |
| `local !== base`, `server !== base`, `local !== server` | **`conflict`** → escalate to manual user review |

   - If **zero** fields are `conflict` (and neither side deleted): auto-apply merged view locally, save `base_server_snapshot_json = server`, mark old job `cancelled`, enqueue **new `update` job** (fresh `op_uuid`, `expectedServerVersion = server.version`) carrying only the `local_only` changed fields (preserving explicit `notes: null`!).
   - If **any** field is `conflict`, OR `base_server_snapshot_json` is null, OR one side deleted: open manual conflict in `activity_conflicts`.
5. **User Manual Resolution Actions:**
   - **`keep_local`** (on `version_conflict` / `pull_divergence`): Keep local `title`/`notes`/`visibility`, refresh `base = server`, cancel old conflict job, enqueue new `PATCH` (`fresh op_uuid`, `expectedVersion = server.version`).
   - **`use_server`** (on `version_conflict` / `pull_divergence`): Overwrite local metadata with `server`, set `server_version = server.version`, refresh `base = server`, cancel old conflict job + any stale un-attempted edits (with explicit confirmation), mark `synced`.
   - **`merge_fields`** (on `version_conflict` / `pull_divergence`): User selects per-field value (`title`, `notes`, `visibility` from Local or Server). Saves chosen state locally, refreshes `base = server`, enqueues new `PATCH` (`fresh op_uuid`, `expectedVersion = server.version`).
   - **`delete_anyway`** (on `delete_vs_remote_update`): Cancels blocked edit/conflict, enqueues fresh `DELETE` (`fresh op_uuid`, `expectedVersion = server.version`).
   - **`remove_local`** (on `activity_deleted_remote` / `create_vs_remote_deleted`): Confirms server tombstone locally (`deleted_at_utc = server.deletedAtUtc`, `deleted_source = 'server'`), cancels blocked jobs, marks `synced`.
   - **`save_as_new`** (on `activity_deleted_remote` / `create_vs_remote_deleted`): Clones the activity (including notes, title, visibility, and local GPS/Gym/Swim child rows!) into a **new** `local_activities` row with a **fresh UUID v4 `id` and `clientActivityId`**, enqueues a new `create` job, and tombstones the old record locally so zero workout data is lost.
   - **Gym / Swimming / GPS preservation:** None of the metadata conflict actions ever modify or delete `local_gps_points`, `local_gym_exercises`, `local_gym_sets`, `local_swim_sessions`, or `local_swim_laps`.

---

## 8. UI Interaction Flow (LFT-STRAVA Design System)

Matches existing tokens strictly (`#080B09` canvas, `#39E66B` primary green, `#151C17` cards, `#28332B` borders, `#FF5A5F` error, `#FFB547` warning, `Roboto Condensed` display titles, `IBM Plex Sans` body/tabular KPIs, existing `Badge`/`Button`/`Card`/`ScreenContainer`/`ScreenHeader`/`Icon`).

1. **Discovery / Awareness:**
   - **`HomeScreen`:** Replace combined `"X pending sync"` text when `syncSummary.conflict > 0` with clear alert subtitle (e.g., `"1 conflict · needs review"`).
   - **`NotificationsScreen`:** Separate conflict alert card (`tone="error"`, `"Review"` button → `ActivityHistory` filtered to conflicts) from regular pending uploads.
   - **`ActivityHistoryScreen`:** Add `"Conflicts"` filter chip when `syncSummary.conflict > 0` (or always as a compact filter pill) and a compact top banner showing count + `"Review conflicts"`.
2. **`ActivityDetailScreen`:**
   - Query `getOpenConflictForActivity(activityId)` alongside `getLatestSyncJob(activityId)` (fixes BUG-02).
   - Replace the dead-end conflict card with an actionable red-tinted `Card`: concise explanation + **`"Review conflict"`** button navigating to `ConflictReview`.
   - *(Optional paired task)* Add Edit/Delete controls on `ActivityDetailScreen` so users can also initiate metadata edits and deletions from the UI.
3. **New Screen: `ConflictReviewScreen` (`AppStackParamList.ConflictReview: { activityId: string }`):**
   - Header: `ScreenHeader` (`eyebrow="SYNC CONFLICT"`, `title={activity.title}`).
   - Conflict type summary card (e.g., `"Updated on another device"` vs `"Deleted on another device"`).
   - Side-by-side / stacked **Local (This device)** vs **Server (Latest)** comparison cards for changed fields only (`Title`, `Notes`, `Visibility`, `Updated at`), highlighting differences clearly with accessible contrast.
   - Explicit action buttons (full-width stacked, `minHeight: 46`–`50`, `Button` component):
     - For update conflicts: **Keep my version** (primary `#39E66B`), **Use server version** (secondary dark), **Choose per field** (expands inline radio toggles + **Save merged version**).
     - For server-delete conflicts: **Save as new workout** (primary `#39E66B`), **Remove from this device** (destructive).
     - For delete vs remote-update: **Keep updated workout** (secondary dark), **Delete anyway** (destructive).
   - Zero auto-dismiss without confirmation; show inline error if resolution fails locally or hits an immediate network error (keeping local edits intact).

---

## 9. Error Handling & Retry Behavior

- **During conflict resolution write:** All SQLite mutations run in one transaction; if it throws, rollback leaves the `open` conflict intact and shows a safe error message.
- **After user resolves (`keep_local` / `merge_fields` / `delete_anyway` / `save_as_new`):**
  - If **online:** Trigger `syncNow()` immediately. If server accepts (`200`), mark `synced` and update `base_server_snapshot_json`. If server returns `409` again (concurrent edit mid-flight), open Conflict #2 (`superseded` on #1) and notify user — **never loop**.
  - If **offline:** Keep new `pending` job queued with `expectedServerVersion = server.version` from the snapshot; show `"Saved — will sync when connected"`.
- **Delta pull failures:** Offline/`401` pauses sync quietly without losing the previous cursor or showing alarming errors. `429`/`5xx` retries on next foreground/manual sync pass.
- **Malformed snapshot:** Reject safely, do not overwrite `local_activities`, keep conflict flagged for retry/support.
- **BUG-01 fix behavior:** On `410` for `delete`, confirm tombstone using `targetActivity.serverId ?? claimed.payload.serverId`.
- **BUG-04 fix behavior:** When editing an activity already in `conflict`, preserve `local_activities.sync_status = 'conflict'` (do not mask it as `'pending'`) and prompt/update the open conflict's `local_snapshot_json` on review.

---

## 10. Security Requirements

1. **Verified identity gate:** Both pull sync and conflict resolution require `status === 'authenticated' && identityStatus === 'verified' && internalUserId`.
2. **Ownership scoping:** Every SQLite query (`activity_conflicts`, `sync_metadata`, `local_activities`, `sync_queue`) filters by `user_id = activeUserId`. Every backend query scopes by `user_id = user.id` from verified Firebase ID token mapping.
3. **Cross-user account switching:** On logout or account switch, `SyncCoordinator` halts between jobs and `ConflictResolutionService` re-checks `activeUserId === conflict.userId` before applying any resolution.
4. **Snapshot validation:** Verify `serverId`/`clientActivityId`, `sportType`, and `engineType` before persisting or applying any server snapshot.
5. **No sensitive logging:** Never log Firebase tokens, `title`, `notes`, or raw GPS coordinates in conflict/pull diagnostics.
6. **No foreign existence leaks:** Backend returns `404` (not `410` or `403`) for another user's activity UUID, even if soft-deleted.
7. **Retention & cleanup:** Never delete unresolved conflicts; prune resolved/superseded conflict rows after 30 days; schedule daily `SyncIdempotencyRepository.pruneExpired()`.

---

## 11. Acceptance Criteria

Phase 4 is complete when:
1. A conflict triggered by `409 VERSION_CONFLICT` or `410 ACTIVITY_DELETED` never overwrites or loses local edits, GPS points, Gym exercises/sets/weights, or Swimming pool/laps.
2. Safe 3-way disjoint metadata edits auto-merge only when `base_server_snapshot_json` exists and fields do not overlap.
3. Overlapping edits, missing `base`, and remote deletions always create an `open` `activity_conflicts` record (at most one `open` per activity) and stop automatic retries.
4. Users can view a conflicted activity from `HomeScreen`, `NotificationsScreen`, `ActivityHistoryScreen`, or `ActivityDetailScreen` — even after making newer local edits (BUG-02 fixed).
5. All manual resolution actions (`keep_local`, `use_server`, `merge_fields`, `delete_anyway`, `remove_local`, `save_as_new`) work offline (queuing safely) and online (syncing immediately with fresh `op_uuid`).
6. `delete` hitting `410` confirms tombstone cleanly even when `serverId` came from `claimed.payload.serverId` (BUG-01 fixed).
7. Delta pull (`GET /activities?updatedSinceUtc=...&includeDeleted=true`) applies clean updates/tombstones from other devices and opens `pull_divergence` conflicts when local has unsynced edits.
8. Zero infinite conflict retry loops under repeated `409` responses.
9. Cross-user isolation verified: User A can never view, list, or resolve User B's conflicts.
10. Automated unit, SQLite integration, backend integration, and physical-device (Samsung Galaxy A35) tests pass.

---

## 12. Proposed Implementation Phases & Unresolved Decisions

| Phase | Scope | Key Deliverables |
|---|---|---|
| **Phase 4.2** | Bug Fixes, Shared Contracts, SQLite v7 & Minor Backend Fixes | Fix BUG-01, BUG-02, BUG-04, BUG-05, BUG-09, BUG-10, BUG-11, BUG-12; add shared conflict types; SQLite migration v7 (`activity_conflicts`, `base_server_snapshot_json`, `sync_metadata`); unit & integration tests. |
| **Phase 4.3** | Delta Pull Reconciliation & Conflict Resolution Engine | `ActivityPullSyncService`, `conflictMerge.ts`, `ConflictRepository`, `ConflictResolutionService`, coordinator push-then-pull integration, full test coverage. |
| **Phase 4.4** | Conflict Resolution UI & UX | `ConflictReviewScreen`, `ActivityDetailScreen` conflict banner + Edit/Delete controls (if approved), `ActivityHistoryScreen` Conflicts filter, updated `HomeScreen`/`NotificationsScreen` copy. |
| **Phase 4.5** | Multi-Device & Physical-Device Verification | Automated full suite + live Samsung Galaxy A35 tests (after fixing stale `EXPO_PUBLIC_API_BASE_URL` in `apps/mobile/.env`). |

### Decisions Approved Before Phase 4.2
1. **3-way auto-merge policy:** **APPROVED** — Strict disjoint-field auto-merge on metadata fields (`title`, `notes`, `visibility`) only when a valid base snapshot exists. GPS, Gym, and Swimming data never auto-merge.
2. **Edit & Delete UI scope:** **APPROVED** — Include in Phase 4.4.
3. **Retention policy:** **APPROVED** — Deleted activity content: 90 days; minimal tombstone metadata: durable while account exists; resolved/dismissed local conflicts: 30 days.
4. **Fresh second-device detail hydration:** **APPROVED** — Include in Phase 4.3 (not implemented in Phase 4.2).
5. **Local data on `deleteAccount()`:** **APPROVED** — Purge deleted account's local SQLite records strictly after successful server-side account deletion; never affect another account.

---

## 13. Phase 4.2 Implemented Foundation (As-Built Summary)

> **Status:** Implemented & Verified Locally (No pull-sync runner, auto-merge execution, or conflict UI yet)

### 13.1 Actual Shared Contracts (`packages/shared/src/conflict-contracts.ts`)
- **Conflict types:** `'version_conflict' | 'activity_deleted' | 'idempotency_conflict' | 'concurrent_update' | 'remote_deletion_with_local_changes'`
- **Conflict status lifecycle:** `'open' | 'resolving' | 'resolved' | 'dismissed'` (with `ALLOWED_CONFLICT_STATUS_TRANSITIONS` & `transitionConflictStatus()`).
- **Resolution actions:** `'keep_local' | 'use_server' | 'merge_fields' | 'delete_anyway' | 'remove_local' | 'save_as_new'` (validated against `ALLOWED_CONFLICT_RESOLUTION_ACTIONS`; `merge_fields` disallowed on deletion/idempotency conflicts).
- **Snapshot validator:** `validateConflictSnapshot()` enforcing `ConflictServerSnapshot` (metadata + lightweight `detailAvailability`, rejecting heavy embedded `points`, `exercises`, `sets`, `laps` arrays and mismatched sport/engine pairs).
- **Pure 3-way comparator:** `compareThreeWayMetadata()` handling missing `base`, remote/local deletions, explicit `notes: null` vs omitted `notes`, strictly disjoint auto-merge, converged edits, overlapping conflicts, and invalid metadata.
- **Retention constants:** `CONFLICT_RETENTION_DAYS = 30`, `DELETED_ACTIVITY_CONTENT_RETENTION_DAYS = 90`, `ACTIVITY_DELETED_SOURCES = ['local', 'remote']`.
- **`ActivityDomainRecord` extensions:** Optional `baseServerSnapshot`, `lastSyncedAtUtc`, and `deletedSource`.

### 13.2 Actual SQLite Migration v7 (`007_conflict_resolution_storage`)
Refinements finalized during implementation:
- `local_activities`: additive `base_server_snapshot_json TEXT`, `last_synced_at_utc TEXT`, `deleted_source TEXT CHECK (deleted_source IS NULL OR deleted_source IN ('local', 'remote'))`.
- `sync_metadata`: composite key `PRIMARY KEY (user_id, meta_key)` with `meta_value` and `updated_at_utc`.
- `activity_conflicts`: PK `id`, `user_id`, `activity_id REFERENCES local_activities(id) ON DELETE RESTRICT`, `op_uuid`, `conflict_type`, `status`, `base_snapshot_json`, `local_snapshot_json`, `server_snapshot_json`, `conflicting_fields_json`, `proposed_merge_json`, `resolution_action`, `created_at_utc`, `updated_at_utc`, `resolved_at_utc`, `expires_at_utc`.
- Partial unique index `ux_activity_conflicts_open_activity` on `(user_id, activity_id) WHERE status IN ('open', 'resolving')`, plus lookup/expiry indexes.

### 13.3 Storage Repositories & Account Cleanup
- `ConflictRepository` (`apps/mobile/src/services/storage/conflictRepository.ts`): user-scoped CRUD, lifecycle & action validation, 30-day expiry cleanup protecting `open`/`resolving`.
- `LocalActivityRepository` (`apps/mobile/src/services/storage/localActivityRepository.ts`): `recordServerSyncAcknowledgement()`, `markRemoteDeleted()`, `deleted_source = 'local'` on `softDeleteActivity()`, and `purgeUserLocalData()`.
- `purgeUserLocalData()` (`apps/mobile/src/services/storage/localAccountCleanup.ts`) wired into `AuthContext.deleteAccount()` strictly **after** successful server-side deletion.

See `planning/milestone-10/PHASE_4_2_COMPLETION_REPORT.md` for full verification and commit evidence.

---

## 14. Phase 4.4 Implemented UI & Activity Management (As-Built Summary)

> **Status:** Implemented & Unit/Contract-Verified Locally (Physical-device testing pending in Phase 4.5)

- **Navigation:** Added `ConflictReview: { activityId: string }` and optional `ActivityHistory: { initialFilter?: 'all' | 'conflicts' }` to `AppStackParamList`, `PROTECTED_ROUTES` (14 routes), and `RootNavigator`.
- **Conflict Review UI:** `ConflictReviewScreen.tsx` + pure `conflictPresentation.ts` helpers displaying conflict type/status/versions, local vs server comparison (with explicit `notes: null` handling & unavailable server labels), disjoint merge preview, protected sport-specific summaries, all 6 approved actions (`keep_local`, `use_server`, `merge_fields`, `delete_anyway`, `remove_local`, `save_as_new`) + `Dismiss` with `ConfirmDialog`, duplicate-submit guards, and full loading/empty/error/offline/feedback states.
- **BUG-02 Fix:** `ActivityDetailScreen.tsx` and `ActivityHistoryScreen.tsx` evaluate `openConflicts` / `getOpenConflictForActivity()` independently of `getLatestSyncJob()` so newer pending local edits never hide unresolved conflicts.
- **Activity Management:** Added `ActivityEditModal.tsx` (`title`, `notes` with explicit `Clear notes` preserving `null`, `visibility`) and `ConfirmDialog`-guarded deletion wired through `ActivityDataContext.updateActivityMetadata()` and `deleteActivity()`.
- **Truthful Indicators:** Updated `HomeScreen.tsx`, `NotificationsScreen.tsx`, `ActivityHistoryScreen.tsx`, and `ActivityDetailScreen.tsx` to display strictly unresolved conflict counts separately from ordinary pending uploads.

See `planning/milestone-10/PHASE_4_4_COMPLETION_REPORT.md` for full details and test evidence.
