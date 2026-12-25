# LFT-STRAVA — Offline-First & Synchronization Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval.**  
> **Core Guarantee:** Zero silent workout loss. Both **Outdoor GPS** and **Indoor Manual** activities must record, finish, save, and remain browsable **100% offline**, syncing reliably and **exactly once** upon reconnect.

---

## 1. Local Storage Engine Selection

| Storage Mechanism | Purpose | Why Used Here |
|---|---|---|
| **SQLite (`expo-sqlite` w/ WAL mode)** | Active GPS telemetry log, indoor workout drafts, completed activities, persistent **Sync Queue**, cached history/dashboard/goals/curated routes/feed page 1 | ACID transactions, crash-resilient Write-Ahead Logging, relational filtering/sorting, fast batched writes, zero extra sync-server lock-in. |
| **OS Secure Storage (`Keychain` / `Keystore`)** | Access token, refresh token, local device ID | Hardware-backed encryption; never stores workouts or GPS tracks. |
| **Lightweight Key-Value (`MMKV` / AsyncStorage)** | Tiny non-sensitive UI preferences (last-selected sport, onboarding flags) | Instant synchronous read on boot; never used for critical workout records. |

---

## 2. Local SQLite Logical Collections

*(Logical overview — no SQL schema or migration scripts created)*

1. **`local_active_session`** — At most one in-progress outdoor or indoor session (`session_uuid`, `sport`, `engine_type`, `status`, `started_at_utc`, `timezone`, `elapsed_ms`, `paused_ms`, `last_heartbeat_utc`).
2. **`local_gps_points`** — Batched GNSS fixes linked to `session_uuid` (`segment_index`, `seq_no`, `lat`, `lng`, `alt_m`, `h_acc_m`, `v_acc_m`, `speed_ms`, `recorded_at_utc`, `is_mocked`, `gap_after`).
3. **`local_indoor_drafts`** — Structured Gym sets/reps/weights/rest timer or Swimming pool length/laps/duration draft tied to `session_uuid`.
4. **`local_activities`** — Unified saved activity envelopes (synced + unsynced local), merged into `Activity History` and `Home` immediately upon save.
5. **`sync_queue`** — Persistent outbox of operations (`op_uuid` / idempotency key, `entity_type`, `entity_id`, `op_type`, `payload_ref`, `state`, `attempt_count`, `next_retry_at_utc`, `last_error_code`).
6. **`read_cache`** — Stale-while-revalidate cached server responses (`home_summary`, `curated_routes`, `goals`, `personal_records`, `feed_page_1`, `notifications`) tagged with `fetched_at_utc`.

---

## 3. GPS Sample Batching Strategy

Writing to SQLite on every raw sensor callback or serializing huge JSON arrays continuously wastes battery and risks JS-thread jank. Proposed batching:
- Hold incoming filtered fixes in a small in-memory ring buffer (max **`5–10` points** OR **`5 seconds`**, whichever fires first).
- Flush the buffer inside a **single SQLite transaction** (atomic batch insert) + update `local_active_session.last_heartbeat_utc`.
- **Critical checkpoint flushes:** Immediately flush on `Pause`, `Resume`, `GPS_LOST`, `AppState -> background`, and `Finish`.
- Maximum worst-case data loss on sudden battery pull: **`≤ 5 seconds`** of points.

---

## 4. Sync Queue State Machine & Upload Flow

```text
  [Workout Saved Locally]
            │ (atomic SQLite tx: insert local_activities + sync_queue row)
            ▼
       ┌─────────┐
       │ PENDING │◄────────────────────┐
       └────┬────┘                     │
            │ Connectivity ON +        │ Backoff timer elapsed
            │ worker claims job        │ or user taps "Retry sync"
            ▼                          │
       ┌───────────┐   transient err   │
       │ UPLOADING ├───────────────────┘ (5xx / timeout / offline)
       └─┬───────┬─┘
         │       │ permanent 4xx / max retries
         │       ▼
         │   ┌────────┐
         │   │ FAILED │──► visible badge + "Retry sync" in History & Notifications
         │   └────────┘
         │ 200 / 201 / 200(idempotent replay)
         ▼
       ┌────────┐
       │ SYNCED │──► replace temp local totals w/ canonical server summary; prune raw staging queue
       └────────┘
```

### Chunked Telemetry Upload (Large Outdoor Workouts)
For long rides/hikes (e.g., 4+ hours = 5,000–15,000 GPS points), upload in **two safe phases** to avoid huge single-request timeouts on flaky mobile networks:
1. **Create Upload Session / Activity Envelope** (`Idempotency-Key: <activity_uuid>`).
2. **Upload Compressed Trackpoint Chunks** (e.g., gzipped batches of `500` points with `chunk_index`) — if chunk #4 drops in a tunnel, only chunk #4 retries!
3. **Commit / Finalize Activity** → triggers backend worker (`recompute metrics`, `mask polyline`, `update PRs/goals/challenges`).
*(Short runs & all Gym/Swim payloads upload cleanly in a single idempotent request.)*

---

## 5. Retry Policy & Idempotency

| Error Class | Examples | Retry Behavior |
|---|---|---|
| **Offline / Network Drop** | No route, DNS failure, socket reset | Keep `PENDING`; pause queue until connectivity returns (no wasted retries!). |
| **Transient Server / Timeout** | `408`, `429`, `500`, `502`, `503`, `504` | Exponential backoff with jitter: `5 s → 15 s → 45 s → 2 min → 10 min → 30 min` (honoring `Retry-After` on `429`). |
| **Auth Expired** | `401 Unauthorized` | Attempt **single** silent token refresh; if refresh fails, pause queue **without discarding data** and prompt re-login. |
| **Permanent Client Error** | `400`, `422` validation failure | Move to `FAILED`, keep full local workout intact, surface diagnostic error + support option. **Never auto-delete user data!** |

### Idempotency & Duplicate Prevention
- Client assigns a **UUID v4 `client_activity_id`** at workout creation (plus per-operation `Idempotency-Key` header).
- Backend enforces a **UNIQUE constraint** on `(user_id, client_activity_id)` for activities and `(user_id, idempotency_key)` for mutations.
- Re-sending an already-committed activity returns **`200 OK` with the existing server record** — guaranteeing zero duplicate entries across flaky networks or double-taps.

---

## 6. Conflict Resolution & Multi-Device Consistency

| Scenario | Conflict Rule |
|---|---|
| **Offline Activity Create** | Append-only unique UUID → **zero conflicts** (merges cleanly across phones). |
| **Activity Metadata Edit (Title/Notes/Privacy) on 2 Devices** | **Last-Write-Wins (LWW) using server `version` / optimistic concurrency (`If-Match` / `updated_at_utc`)**. On `409 Conflict`, fetch latest server version and let user confirm if substantive fields differ (defaulting to **stricter privacy** if visibility conflicts!). |
| **Activity Deleted on Device A while Edited Offline on Device B** | Server tombstone wins (`410 Gone` / `404`); notify Device B cleanly instead of resurrecting deleted workout. |
| **Logout With `PENDING` / `FAILED` Queue Items** | **Hard Warning Modal (`AC-AUTH-05`):** warn user how many unsynced workouts exist (`"Sync now"` vs. `"Log out anyway — keep encrypted/clear"`). Never silently wipe unsynced activities on logout! |
| **Offline Social Mutations (`Like` / `Comment`)** | `Like`/`React` toggles may queue optimistically (idempotent set/unset); `Comments` & `Follow` show clear inline *"Posting failed — tap to retry"* if offline. |

---

## 7. Crash Recovery & Interrupted Upload Recovery

1. **Cold Launch Recovery Check:**
   - Before showing `Home`, inspect `local_active_session`.
   - If status is `ACTIVE`, `PAUSED`, or `GPS_LOST`: calculate duration up to `last_heartbeat_utc` and present a **Recovery Prompt**:
     - **`Resume workout`** *(appends new segment; does NOT count dead-app time as moving distance!)*
     - **`Review & Save`** *(jumps to `Activity summary` with all recovered telemetry)*
     - **`Discard`** *(requires destructive confirmation)*
2. **Interrupted Background Uploads:**
   - Any `sync_queue` row stuck in `UPLOADING` on cold start (app killed mid-HTTP call) resets safely to `PENDING` — idempotency guarantees the backend won't duplicate it even if the prior request actually succeeded!
3. **Storage Safety:**
   - Check available free disk space before starting long GPS sessions; prune expired `read_cache` entries first — **never** prune `local_active_session` or unsynced `sync_queue` rows!
