# LFT-STRAVA — Backend Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval.**  
> **Architecture Pattern:** **Modular Monolith + Background Worker Process** (Node.js LTS + TypeScript + NestJS + Redis/BullMQ + PostgreSQL/PostGIS).  
> **Why Not Microservices:** A small launch team gains zero value from distributed tracing, network serialization, eventual-consistency sagas, and multi-deploy overhead. Strict internal module boundaries preserve an easy future extraction path (e.g., pulling out `gps-processing` or `ai-coaching` if traffic warrants it).

---

## 1. Runtime Topology (Two Entrypoints, One Codebase)

1. **`api` Process (Stateless HTTP/JSON Server):** Handles REST requests, authentication guards, RBAC + relationship access control, validation, fast transactional writes, and reads from pre-aggregated tables + masked polylines. Horizontally scalable behind a load balancer.
2. **`worker` Process (Dedicated Background Job Runner):** Consumes `Redis` + `BullMQ` queues (retryable, idempotent, dead-lettered) for heavy or non-blocking work: GPS trackpoint verification, polyline simplification & **privacy masking**, split/elevation recalculation, PR/Goal/Challenge/Achievement rollups, image processing/EXIF stripping, anti-cheat anomaly screening, email dispatch, and scheduled account-deletion purges.

---

## 2. Backend Module Boundaries (`v1.0` vs. `v1.1+` Extension Seams)

| Module | Release | Responsibilities | Owns / Calls |
|---|---|---|---|
| **`auth`** | `v1.0` | Email/password signup & login, Google & Apple OAuth token verification, JWT + rotating refresh tokens, password reset/change, logout/revocation, account deletion initiation. | `users`, `auth_identities`, `refresh_sessions`, `deletion_requests` |
| **`profiles`** | `v1.0` | Profile CRUD, unique `@username`, `experience_level` (`new`/`mid`/`pro`), `km`/`mi` & `kg`/`lb` units, avatar upload orchestration. | `user_profiles`, `user_preferences`, `media` |
| **`privacy`** *(Shared Core Policy)* | `v1.0` | **Single source of truth** for `Activity visibility`, `Public profile`, `Block` lists, `Show on leaderboards`, and **route masking radius (`200 m / 500 m / 1 km`, default `500 m`)**. Exports `PrivacyAccessPolicy` guard/service consumed by **every** read module. | `privacy_settings`, `user_blocks` |
| **`activities`** | `v1.0` | Unified activity envelope CRUD, idempotent single/chunked uploads, canonical status (`processing`/`ready`/`soft_flagged`/`deleted`), sport-specific payload handlers (`GPS`, `Gym`, `Swim`), edit/delete lifecycle. | `activities`, `gps_track_chunks`, `gym_sessions`, `swim_sessions`, `activity_splits` |
| **`geo`** | `v1.0` | PostGIS geospatial utilities: geodesic distance, elevation smoothing, polyline simplification, **start/end masking generator**, curated route storage & bounds. | `activity_routes`, `curated_routes` |
| **`analytics`** | `v1.0` / `v1.1` | `v1.0`: `Week`/`Month` KPIs & static chart buckets across all 6 sports. `v1.1`: Advanced analytics, Gym volume trends, sport filters, rule-based `Performance score` *(behind feature flag)*. | `activity_period_rollups` |
| **`records`** | `v1.0` | Automatic PR detection & deletion-safe recomputation (`1 km`, `5 km`, `10 km`, longest run/walk/ride/hike/**swim**); `v1.1` Gym exercise PRs. | `personal_records` |
| **`goals`** | `v1.0` | Goals CRUD (onboarding + dashboard), progress recomputation on activity events (`v1.1`: `Daily steps` hook). | `goals` |
| **`social`** | `v1.0` | Follow graph & private-profile approval, people search, paginated feed (strictly calling `PrivacyAccessPolicy`), reactions (`Like`/`Fire`/`Clap`), comments, own-comment delete. | `follows`, `reactions`, `comments` |
| **`explore`** | `v1.0` | **People discovery** (delegating to `social`/`profiles` w/ block filtering) + **curated routes** catalog (`CONF-14`). | reads `curated_routes`, `user_profiles` |
| **`challenges`** | `v1.0` / `v1.1` | `v1.0`: Basic challenge catalog, join/leave, eligible-sport rollups (post-join only, `Q-07`), basic standings w/ privacy opt-out. `v1.1`: Advanced leaderboards (`Friends`/`All`, podium filters) & expanded challenge rules. | `challenges`, `challenge_participants` |
| **`achievements`** | `v1.0` | Deterministic idempotent badge award engine (`First workout`, `First 5 km`, `100 km`, basic milestones) + recompute on delete. | `badge_definitions`, `user_badges` |
| **`notifications`** | `v1.0` / `v1.1` | `v1.0`: In-app inbox, unread counts, safe deep links, read toggles. `v1.1`: `PushAdapter` (`Expo Push` / `FCM`+`APNs`). | `notifications`, `push_tokens` |
| **`moderation`** | `v1.0` | User `Report` intake, soft-flagged GPS anomaly review queue (`CONF-07` — never auto-penalize single anomaly!), `moderator`/`admin` actions + immutable audit logs. | `moderation_reports`, `audit_logs` |
| **`media`** | `v1.0` | Signed upload URL generation, MIME/size validation, async **EXIF/GPS metadata stripping** & avatar thumbnail generation. | `media_assets` |
| **`health-sync`** *(Stub)* | `v1.1` | `Apple Health` / `Health Connect` step ingestion & source-ID deduplication. **Not active in `v1.0`.** | *(deferred)* |
| **`integrations`** *(Stub)* | `Phase 2+` | External wearable clouds (`Garmin`/`Polar`/`Coros`) & AI coaching adapters. **Not built in `v1.0`.** | *(deferred)* |

---

## 3. Domain Events & Asynchronous Worker Pipelines

Instead of coupling `activities` synchronously to 7 downstream modules (`DR-01`), mutations use the **Transactional Outbox Pattern**: write the activity update + outbox event inside the **same PostgreSQL transaction**, then relay to `Redis/BullMQ`.

### Core Queues & Jobs

| Queue | Trigger Event | Job Actions (Idempotent!) |
|---|---|---|
| `activity-processing` | `activity.committed` | Recompute server-side metrics/splits from raw GPS (or validate Gym/Swim totals) → generate simplified display polyline & **server-masked polyline** → run advisory GPS anomaly screening → mark `ready` (or `soft_flagged` w/ private owner note). |
| `rollups` | `activity.ready` / `activity.updated` / `activity.deleted` | Update `activity_period_rollups` (`Week`/`Month` UTC+local TZ), `personal_records`, `goals`, `challenge_participants`, and `user_badges` cleanly. |
| `privacy-remask` | `privacy.mask_settings_changed` | Regenerate `masked_polyline` for the user's non-private GPS activities immediately whenever `Hide route start and end` or `200 m/500 m/1 km` changes. |
| `media` | `media.uploaded` | Validate image signature, **strip EXIF/GPS tags**, resize avatar sizes, update `media_assets` status, purge raw temp upload. |
| `notifications` | `social.*`, `goal.*`, `challenge.*`, `moderation.*` | Deduplicate rapid triggers (e.g., burst likes), persist inbox row, (`v1.1`) enqueue push delivery. |
| `email` | `auth.reset_requested`, `auth.verify_requested`, `account.deletion_requested` | Dispatch transactional emails via `EmailAdapter` w/ retries. |
| `account-lifecycle` | Scheduled daily cron | Permanently purge accounts past the approved grace period (`Q-10`), cascade/anonymize social references, delete object-storage files. |

---

## 4. Service Communication & Boundary Rules

- **External clients → Backend:** HTTPS REST/JSON only (`TLS 1.2+`).
- **Internal module calls:** Explicit exported **service interfaces** inside NestJS (no module may reach directly into another module's private tables!).
- **Privacy invariant:** Any module returning another user's activity, route, or profile **must** call `PrivacyAccessPolicy.authorizeAndProject(...)` — enforced via integration tests & code review.
- **No direct client-to-DB access:** Mobile never talks to PostgreSQL, Redis, or private Object Storage buckets directly (signed URLs only for uploads).

---

## 5. Scalability Strategy

| Growth Stage | Strategy |
|---|---|
| **`v1.0` Launch (`0 – 10k` users)** | Single managed `api` container + single `worker` container + managed `PostgreSQL/PostGIS` + small `Redis`. Pre-aggregated rollups keep reads fast (`≤ 400 ms` target). |
| **Early Growth (`10k – 100k` users)** | Autoscale stateless `api` replicas (`2–4`), add `PgBouncer` connection pooling, scale `worker` concurrency, add read replica for heavy `Analytics`/`Explore`/leaderboard reads, cache public curated routes at CDN/Redis. |
| **Scale (`100k+` users)** | Partition `gps_track_points` by month/quarter, archive old raw high-freq tracks to cold object storage while keeping simplified routes hot, extract CPU-heavy `geo`/`analytics` workers if needed — **zero rewrite of client contracts.** |

---

## 6. Operational Health & Graceful Shutdown
- Expose `/health/live` (process up) and `/health/ready` (DB + Redis reachable).
- Graceful `SIGTERM` draining: stop accepting new HTTP/BullMQ jobs, finish in-flight transactions cleanly before container exit.
- Every job handler must be **safe to retry** (idempotent writes, guarded version checks).
