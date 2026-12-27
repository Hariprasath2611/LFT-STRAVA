# LFT-STRAVA — End-to-End Activity Synchronization Reference (Milestone 09)

> **Status:** Implemented locally on `main` across all six Hybrid MVP activity types (`running`, `walking`, `cycling`, `hiking`, `gym`, `swimming`).  
> **Zero Duplicate Storage:** Reuses the existing mobile `sync_queue` table (extended via SQLite migration `v5`) and existing PostgreSQL/PostGIS `activities` + `activity_routes` + `gym_*` + `swim_*` schema (extended via PostgreSQL migration `005`).

---

## 1. Architecture Summary

### Mobile Sync Engine (`apps/mobile/src/services/sync/`)
- [syncErrorClassifier.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncErrorClassifier.ts) — classifies errors into `network_unavailable`, `timeout`, `auth_expired`, `authorization_denied`, `rate_limited`, `server_unavailable`, `invalid_payload`, `idempotency_conflict`, and `permanent_validation` with safe user-facing messages (zero stack traces or tokens).
- [syncRetryPolicy.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncRetryPolicy.ts) — exponential backoff (`5s → 15s → 45s → 2m → 5m → 10m → 20m → 30m`) with `±20%` jitter, respecting server `Retry-After` headers and max retry limits.
- [syncStatusManager.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncStatusManager.ts) — honest UI state labels (`local_only`, `pending`, `syncing`, `retry_wait`, `synced`, `failed`, `conflict`).
- [syncPayloadBuilder.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncPayloadBuilder.ts) — builds envelope, accepted-only batched GPS (`<= 250` points/batch, never sending rejected points), Gym (ordered exercises/sets, original `kg`/`lb`, incomplete sets preserved), and Swimming (original `m`/`yd`, ordered laps) payloads.
- [syncQueueRepository.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncQueueRepository.ts) — ownership-scoped FIFO queue repository on `sync_queue` with atomic `uploading` claim, `sync_phase` (`envelope`/`details`/`done`), `gps_cursor_seq` resumable batching, manual retry reset, and cold-start recovery.
- [activitySyncApi.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/activitySyncApi.ts) — reuses `AuthApiClient.authenticatedRequest` (single-flight token refresh lock, `15s` timeout, `Retry-After` header parsing, zero token logging).
- [activitySyncService.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/activitySyncService.ts) — multi-phase upload: Envelope → Details → Final confirmation (`synced` only after server ack).
- [syncCoordinator.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/sync/syncCoordinator.ts) — single-flight coordinator preventing concurrent overlapping runs and enforcing strict active-account ownership before every job.

### Backend Sync API (`apps/api/src/modules/activities/`)
All routes require `JwtAuthGuard`. Ownership is derived strictly from `@CurrentUser().id` (never client-supplied user IDs).
- `POST /api/v1/activities/sync` — idempotent envelope upsert using `UNIQUE (user_id, client_activity_id)` + SHA-256 `payload_hash` conflict detection (`201` created, `200` replay, `409` conflict/deleted).
- `POST /api/v1/activities/:activityId/gps/batch` — bounded (`<= 250`) idempotent PostGIS `PointZ` batch ingestion (`ON CONFLICT DO NOTHING`) + transactional `LineStringZ` `raw_geom` update. Rejects indoor sports (`400`).
- `PUT /api/v1/activities/:activityId/gym` — transactional idempotent Gym exercise/set sync preserving order, `display_unit_hint` (`kg`/`lb`), notes, timestamps, bodyweight flags, and incomplete sets.
- `PUT /api/v1/activities/:activityId/swimming` — transactional idempotent Swimming session & lap sync preserving `m`/`yd` while deriving `poolLengthMeters`, `totalDistanceMeters`, and `avgPaceSecPer100m` server-side.
- `GET /api/v1/activities/:activityId/sync-status` — ownership-scoped acknowledgement and persisted counts.

---

## 2. Database Migrations (Existing Migrations Untouched)

- **PostgreSQL `005_activity_sync_details`:** Adds `activities.payload_hash`, `activities.gps_synced_point_count`, PostGIS `activity_gps_points` table (`UNIQUE (activity_id, segment_index, seq_no)`), `gym_session_exercises` catalog metadata (`catalog_slug`, `exercise_name`, `muscle_group`), `gym_sets.notes` & `recorded_at_utc`, `swim_laps` table, and relaxes `swim_sessions.lap_count >= 0`. Verified `up → down → up` cleanly.
- **SQLite `v5` (`005_sync_outbox_extensions`):** Rebuilds `sync_queue` preserving existing rows to support explicit `'retry_wait'` state, `sync_phase`, `gps_cursor_seq`, `max_attempts`, `last_http_status`, `error_category`, and `completed_at_utc`.

---

## 3. Security, Offline & Recovery Guarantees

- **Zero cross-account uploads:** Every queue query and job processor checks `job.userId === activeUserId`; account switching never uploads another user's pending activities.
- **No silent workout loss:** Offline failures and expired sessions pause the queue leaving local activities intact as `pending`; logout never deletes unsynced SQLite rows.
- **Interrupted uploads:** Cold-start recovery resets stuck `uploading` rows to `pending` and resumes GPS batches strictly from `gps_cursor_seq`.
- **Privacy & logging:** Raw GPS coordinates and access/refresh tokens are never logged.

---

## 4. Runtime Verification Status

- **Automated tests:** Real PostgreSQL/PostGIS integration tests (`pnpm test:db`), real Node 24 `node:sqlite` + disk close/reopen sync tests, mobile sync engine tests, backend DTO/hash unit tests.
- **Foreground triggers:** Runs on startup when authenticated, on `AppState` resume to `active`, and via manual `"Sync now"` / `"Retry sync"` controls in `ActivityHistoryScreen` and `ActivityDetailScreen`.
- **Android / iOS native background sync:** Not claimed as guaranteed; requires physical-device testing beyond this Windows host.
