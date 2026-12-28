# LFT-STRAVA — Milestone 10: Synchronization API Contracts

> **Status:** Phase 1 Contract Proposal — Awaiting Owner Review Before Phase 2  
> **Base Path:** `/api/v1/activities`  
> **Authentication:** `Authorization: Bearer <Firebase_ID_Token>` required on all endpoints.  
> **Ownership Rule:** Server derives `user_id` strictly from the verified Firebase UID → PostgreSQL `users.id` mapping. Client-supplied `userId` / `firebaseUid` fields are **rejected or ignored**.

---

## 1. Common Headers, Identifiers & Semantics

| Concept | Rule |
|---|---|
| `Authorization` | `Bearer <Firebase_ID_Token>` (verified via Firebase Admin SDK with `FIREBASE_CHECK_REVOKED`). Never logged or persisted in `sync_queue`. |
| `Idempotency-Key` | Client-generated UUID v4 (`sync_queue.op_uuid`) sent on all mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`). Required for idempotent replay on `update` and `delete`. |
| `If-Match` *(optional alias)* | Optional ETag/version header matching `expectedVersion` (e.g., `"2"`). If both header and body provide a version and they disagree, return `400 Bad Request`. |
| `serverId` (`id`) | Server-assigned PostgreSQL UUID v4 primary key (`activities.id`). |
| `clientActivityId` | Client-assigned stable UUID v4 generated when the workout starts (`UNIQUE (user_id, client_activity_id)`). |
| `version` | Strictly monotonically increasing integer starting at `1`. Incremented on every committed server mutation (`update` or tombstone `delete`). |
| Timestamps | ISO-8601 UTC strings ending in `Z` (e.g., `2026-12-28T05:30:00.000Z`). `localTimezone` preserves IANA zone for local-date reporting. |
| `sportType` / `engineType` | Strictly paired: `running` / `walking` / `cycling` / `hiking` → `outdoor_gps`; `gym` / `swimming` → `indoor_manual`. |
| `visibility` | `'only_me' \| 'followers_only' \| 'everyone'` (default `'followers_only'`). |
| `processingStatus` | `'uploading' \| 'processing' \| 'ready' \| 'soft_flagged'`. |
| Tombstone (`deletedAtUtc`) | `null` when active; ISO-8601 UTC timestamp when soft-deleted. Tombstoned activities remain hidden from standard `GET` queries unless `includeDeleted=true` is passed for delta sync. |
| `syncState` *(mobile local only)* | `'local_only' \| 'pending' \| 'uploading' \| 'retry_wait' \| 'synced' \| 'failed' \| 'conflict'`. Never authoritative on server. |

---

## 2. Canonical Error Envelope

All non-2xx responses use a consistent JSON error structure (no stack traces, tokens, or raw SQL):

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "Activity has been modified on another device.",
    "details": {
      "currentVersion": 3,
      "serverActivity": { ... }
    },
    "requestId": "req-9c2f..."
  }
}
```

| HTTP Status | `error.code` | Retry Policy | Meaning |
|---|---|---|---|
| `400` | `VALIDATION_ERROR` | Permanent (no retry) | Invalid DTO, sport/engine mismatch, bad coordinates, negative duration. |
| `401` | `UNAUTHORIZED` | Single token refresh, then pause queue | Missing, expired, malformed, or revoked Firebase ID token. |
| `403` | `FORBIDDEN` | Permanent (no retry) | Authenticated account suspended, pending deletion, or forbidden. |
| `404` | `ACTIVITY_NOT_FOUND` | Permanent (no retry) | Activity does not exist or belongs to another user (no existence leak). |
| `409` | `VERSION_CONFLICT` | Conflict (stop retry; preserve local) | `expectedVersion !== current server version`. Includes `serverActivity` snapshot. |
| `409` | `IDEMPOTENCY_CONFLICT` | Conflict (stop retry; preserve local) | Same `clientActivityId` or `Idempotency-Key` reused with a different payload. |
| `410` | `ACTIVITY_DELETED` | Conflict/Tombstone (stop retry) | Target activity was already soft-deleted on the server (`deletedAtUtc !== null`). |
| `429` | `RATE_LIMITED` | Retry honoring `Retry-After` | Request rate limit exceeded. |
| `500`–`504` | `SERVER_ERROR` / `SERVICE_UNAVAILABLE` | Exponential backoff + jitter | Transient server, database, or Firebase Admin outage. |

> **Compatibility note:** Existing `POST /api/v1/activities/sync` currently throws `409 ACTIVITY_DELETED` when replaying a create against a tombstoned `clientActivityId`. In Phase 2, standardize tombstone responses to `410 ACTIVITY_DELETED` (or keep `isConflict` matching both `409` and `410` in mobile `syncErrorClassifier.ts`).

---

## 3. Endpoint Contracts

### 3.1 Create Activity Envelope (Idempotent) — `EXISTING`
`POST /api/v1/activities/sync`  
Headers: `Authorization`, `Idempotency-Key: <op_uuid>`

**Request:**
```json
{
  "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
  "sportType": "running",
  "engineType": "outdoor_gps",
  "title": "Morning Tempo Run",
  "notes": "Felt steady on the final lap.",
  "startedAtUtc": "2026-12-28T01:00:00.000Z",
  "endedAtUtc": "2026-12-28T01:32:15.000Z",
  "localTimezone": "Asia/Kolkata",
  "durationSeconds": 1935,
  "movingSeconds": 1900,
  "distanceMeters": 6120.4,
  "elevationGainMeters": 48.5,
  "avgSpeedMps": 3.16,
  "visibility": "followers_only",
  "clientVersion": 1
}
```

**Response (`201 Created` on insert, `200 OK` on idempotent replay):**
```json
{
  "serverId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
  "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
  "sportType": "running",
  "engineType": "outdoor_gps",
  "serverVersion": 1,
  "processingStatus": "uploading",
  "deduplicated": false,
  "gpsSyncedPointCount": 0,
  "updatedAtUtc": "2026-12-28T01:33:01.214Z"
}
```
*Identity rule:* Canonical hash = `SHA-256(sportType | engineType | ISO(startedAtUtc))`. Re-sending the same `clientActivityId` with matching hash returns `200 OK` (`deduplicated: true`) even after a network timeout. Re-sending with a different hash returns `409 IDEMPOTENCY_CONFLICT`.

---

### 3.2 Retrieve Single Activity — `EXISTING`
`GET /api/v1/activities/:activityId`

**Response (`200 OK`):** Full canonical activity envelope (plus `deletedAtUtc`, `processingStatus`, `version`, `updatedAtUtc`). Returns `404` if missing or owned by another user.

---

### 3.3 List Activities (Paginated + Delta Sync) — `NEW / UPGRADE`
`GET /api/v1/activities?limit=25&cursor=<opaque>&sportType=running&updatedSinceUtc=<iso>&includeDeleted=false`

**Query Parameters:**
- `limit`: integer `1..100` (default `25`).
- `cursor`: opaque base64url cursor encoding `(sortTimestamp, id)`.
- `sportType`: optional filter (`running | walking | cycling | hiking | gym | swimming`).
- `updatedSinceUtc`: optional ISO-8601 UTC timestamp for incremental delta sync.
- `includeDeleted`: optional boolean (default `false`); set `true` with `updatedSinceUtc` to receive tombstones.

**Response (`200 OK`):**
```json
{
  "items": [
    {
      "serverId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
      "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
      "sportType": "running",
      "engineType": "outdoor_gps",
      "title": "Morning Tempo Run",
      "notes": "Felt steady on the final lap.",
      "startedAtUtc": "2026-12-28T01:00:00.000Z",
      "endedAtUtc": "2026-12-28T01:32:15.000Z",
      "localTimezone": "Asia/Kolkata",
      "elapsedSeconds": 1935,
      "movingSeconds": 1900,
      "distanceMeters": 6120.4,
      "elevationGainMeters": 48.5,
      "visibility": "followers_only",
      "processingStatus": "ready",
      "version": 1,
      "deletedAtUtc": null,
      "updatedAtUtc": "2026-12-28T01:33:01.214Z"
    }
  ],
  "nextCursor": "MjAyNi0xMi0yOFQwMTowMDowMC4wMDBafDBiOGY0ZDFlLTJjM2EtNGY1Yi05ZTZkLTdjOGI5YTBmMWUyZA",
  "hasMore": true,
  "serverTimeUtc": "2026-12-28T02:00:00.000Z"
}
```
> **Backward compatibility:** Verify no existing client expects a raw array from `GET /api/v1/activities`; currently `ActivitySyncApi` does not call `GET /api/v1/activities` at all.

---

### 3.4 Update Activity (Optimistic Concurrency + Idempotent) — `NEW`
`PATCH /api/v1/activities/:activityId`  
Headers: `Authorization`, `Idempotency-Key: <op_uuid>`, optional `If-Match: "<expectedVersion>"`

**Request:**
```json
{
  "expectedVersion": 1,
  "title": "Morning Tempo Run — Park Loop",
  "notes": "Negative split on km 4–6.",
  "visibility": "everyone"
}
```
*(Allowed mutable fields in Milestone 10: `title`, `notes`, `visibility`. Immutable identity fields `sportType`, `engineType`, `clientActivityId`, `startedAtUtc` cannot be changed via `PATCH`.)*

**Response (`200 OK`):**
```json
{
  "serverId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
  "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
  "title": "Morning Tempo Run — Park Loop",
  "notes": "Negative split on km 4–6.",
  "visibility": "everyone",
  "serverVersion": 2,
  "deduplicated": false,
  "updatedAtUtc": "2026-12-28T02:10:00.512Z"
}
```

**Conflict Responses:**
- `409 VERSION_CONFLICT`: includes `details.currentVersion` and `details.serverActivity` so mobile can persist the server snapshot without losing local edits.
- `410 ACTIVITY_DELETED`: activity has a server tombstone (`deletedAtUtc !== null`).
- `409 IDEMPOTENCY_CONFLICT`: same `Idempotency-Key` reused with a different request body hash.
- Replay of the exact same `Idempotency-Key` + payload hash returns `200 OK` with `deduplicated: true` and the original stored response (even if the version has since incremented!).

---

### 3.5 Delete Activity (Tombstone + Idempotent) — `NEW`
`DELETE /api/v1/activities/:activityId?expectedVersion=2`  
Headers: `Authorization`, `Idempotency-Key: <op_uuid>`, optional `If-Match: "2"`

**Response (`200 OK`):**
```json
{
  "serverId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
  "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
  "serverVersion": 3,
  "deletedAtUtc": "2026-12-28T02:15:00.000Z",
  "deduplicated": false
}
```

**Idempotent & Conflict Rules:**
- Replay of same `Idempotency-Key` returns `200 OK` (`deduplicated: true`).
- Deleting an already-tombstoned activity with a **different** `Idempotency-Key` returns `410 ACTIVITY_DELETED` (or `200 OK` with `deletedAtUtc` if client accepts tombstone idempotency — **recommended:** `410 ACTIVITY_DELETED` including `deletedAtUtc` so client marks its local tombstone cleanly without throwing an error!).
- Version mismatch on an active (non-deleted) activity returns `409 VERSION_CONFLICT`.

---

### 3.6 Synchronize GPS Trackpoint Batch — `EXISTING`
`POST /api/v1/activities/:activityId/gps/batch`  
Headers: `Authorization`, `Idempotency-Key: <op_uuid>` (batch deduplication enforced via `UNIQUE (activity_id, segment_index, seq_no)` and `UNIQUE (activity_id, point_id)`).  
Constraints: `outdoor_gps` only; `points.length <= 250`; finite lat `[-90, 90]`, lng `[-180, 180]`, valid ISO UTC `recordedAtUtc`.

**Request:**
```json
{
  "points": [
    {
      "pointId": "pt-0001",
      "segmentIndex": 0,
      "sequenceNo": 1,
      "latitude": 12.9716,
      "longitude": 77.5946,
      "altitudeMeters": 920.2,
      "horizontalAccuracyMeters": 4.8,
      "verticalAccuracyMeters": 6.2,
      "speedMps": 3.12,
      "headingDeg": 88.0,
      "recordedAtUtc": "2026-12-28T01:00:05.000Z",
      "isMocked": false,
      "gapAfter": false
    }
  ],
  "isFinalBatch": true,
  "avgHorizontalAccuracyMeters": 5.1,
  "gpsGapCount": 0
}
```

**Response (`200 OK`):**
```json
{
  "activityId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
  "receivedCount": 250,
  "insertedCount": 250,
  "duplicateCount": 0,
  "totalSyncedPoints": 1250,
  "rawLengthMeters": 6124.83,
  "processingStatus": "ready"
}
```

---

### 3.7 Synchronize Gym Workout Details — `EXISTING`
`PUT /api/v1/activities/:activityId/gym`  
Constraints: `sportType === 'gym'`; max `60` exercises, max `50` sets/exercise; unique `exerciseOrder` and `setOrder`; completed sets require `reps >= 1`; `weightUnit` preserves `'kg' | 'lb'`.

**Request:**
```json
{
  "exercises": [
    {
      "exerciseCatalogId": "barbell_back_squat",
      "exerciseName": "Barbell Back Squat",
      "category": "Legs",
      "exerciseOrder": 1,
      "restSeconds": 120,
      "notes": "Controlled eccentric",
      "sets": [
        {
          "setOrder": 1,
          "reps": 8,
          "weightKg": 60,
          "weightUnit": "kg",
          "isBodyweight": false,
          "completed": true,
          "notes": null,
          "recordedAtUtc": "2026-12-28T06:05:10.000Z"
        }
      ]
    }
  ]
}
```

**Response (`200 OK`):**
```json
{
  "activityId": "9a1e...",
  "sportType": "gym",
  "processingStatus": "ready",
  "persistedCount": 1,
  "updatedAtUtc": "2026-12-28T06:45:00.000Z"
}
```

---

### 3.8 Synchronize Swimming Session & Laps — `EXISTING`
`PUT /api/v1/activities/:activityId/swimming`  
Constraints: `sportType === 'swimming'`; `poolLengthValue` in `5..100`; `poolLengthUnit` `'m' | 'yd'` preserved verbatim; max `500` unique `lapNumber`s; `0` laps permitted.

**Request:**
```json
{
  "poolLengthValue": 25,
  "poolLengthUnit": "m",
  "entryMode": "live_timer",
  "laps": [
    { "lapNumber": 1, "lapDurationSeconds": 24, "recordedAtUtc": "2026-12-28T07:00:24.000Z" },
    { "lapNumber": 2, "lapDurationSeconds": 26, "recordedAtUtc": "2026-12-28T07:00:50.000Z" }
  ]
}
```

**Response (`200 OK`):**
```json
{
  "activityId": "c2f8...",
  "sportType": "swimming",
  "processingStatus": "ready",
  "persistedCount": 2,
  "derivedDistanceMeters": 50,
  "derivedAvgPaceSecPer100m": 100,
  "updatedAtUtc": "2026-12-28T07:30:00.000Z"
}
```

---

### 3.9 Sync Status Check — `EXISTING`
`GET /api/v1/activities/:activityId/sync-status`

**Response (`200 OK`):**
```json
{
  "serverId": "0b8f4d1e-2c3a-4f5b-9e6d-7c8b9a0f1e2d",
  "clientActivityId": "f3a1b7c2-9d4e-4b6a-8e2c-1a2b3c4d5e6f",
  "sportType": "running",
  "engineType": "outdoor_gps",
  "serverVersion": 1,
  "processingStatus": "ready",
  "gpsSyncedPointCount": 1250,
  "gymExerciseCount": 0,
  "swimLapCount": 0,
  "updatedAtUtc": "2026-12-28T01:33:05.000Z"
}
```

---

## 4. Proposed Additive Database Migration (`007_sync_idempotency_keys`)

Needed in Phase 2 to support idempotent replay of `PATCH` (`update`) and `DELETE` (`delete`) operations across timeouts and restarts without mutating existing migrations `001`–`006`:

```sql
CREATE TABLE IF NOT EXISTS sync_idempotency_keys (
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key  UUID NOT NULL,
  operation_type   TEXT NOT NULL CHECK (operation_type IN ('create', 'update', 'delete')),
  entity_id        UUID,
  request_hash     TEXT NOT NULL,
  response_status  INTEGER NOT NULL,
  response_body    JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  PRIMARY KEY (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS ix_sync_idempotency_keys_expires
  ON sync_idempotency_keys (expires_at);
```

---

## 5. Mobile Sync Queue Operation Ordering & Conflict Rules

| Operation | Prerequisite | On `200`/`201` | On `409 VERSION_CONFLICT` | On `410 ACTIVITY_DELETED` |
|---|---|---|---|---|
| `create` | Local activity `completed` | Save `serverId` + `serverVersion`, upload details from cursor, mark `synced`. | Mark `conflict` (`Needs attention`); preserve local data. | Mark tombstone/conflict; never silently resurrect. |
| `update` | `serverId !== null` (wait if `create` still pending) | Update `serverVersion`, mark `synced`. | Persist `serverActivity` snapshot in queue metadata, mark `conflict` (`Needs attention`); preserve local edits. | Mark `conflict` (`Needs attention`) with deleted-on-server explanation; never resurrect. |
| `delete` | If `serverId === null`, cancel pending `create` locally & skip network call. Otherwise wait for `create`. | Confirm local tombstone & mark `synced`. | Save latest server version/record, mark `conflict` (`Needs attention`). | Accept server tombstone cleanly, mark `synced`. |

### Privacy Tie-Breaker on Conflict
When resolving a visibility conflict between two devices, the recommended default presented to the user is the **stricter** privacy level (`only_me` > `followers_only` > `everyone`).

---

## 6. Security Requirements

- Never store raw Firebase ID tokens or refresh tokens in `local_activities`, `sync_queue`, or `payload_json`.
- Never log raw GPS coordinates (`lat`, `lng`), ID tokens, or service-account credentials.
- Every SQL query scopes by authenticated internal `user_id`.
- Offline session restoration must never fall back to storing workouts under a raw Firebase UID once an internal PostgreSQL UUID is known.
