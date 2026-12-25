# LFT-STRAVA — API & Third-Party Integration Architecture

> **Status:** **Proposed Contract Design — Awaiting Owner Approval.**  
> **Scope Notice:** Planning-level conventions and module interfaces — **NO OpenAPI implementation, route code, or SDK integration code is created.**

---

## 1. REST API Conventions

- **Base Path & Versioning:** `/api/v1/...` (explicit major version path for safe mobile backward compatibility — users update phones slowly!).
- **Data Format:** `application/json` (UTF-8); compressed (`gzip`/`brotli`) for larger GPS payloads.
- **Units & Time:** All physical fields in **canonical SI** (`distance_m`, `elevation_m`, `duration_s`, `weight_kg`, `speed_mps`); timestamps in **ISO-8601 UTC** (`...Z`) plus explicit IANA `local_timezone` (e.g., `Asia/Kolkata`). Original Swim `pool_length_value` & `pool_length_unit` preserved alongside `pool_length_m`.
- **Idempotency:** Required `Idempotency-Key` header (UUID v4) on workout creation, chunk commits, challenge joins, and report submissions.
- **Optimistic Concurrency:** Editable resources (`activities`, `goals`, `profiles`, `privacy`) return `version` (or `ETag`); updates accept `If-Match` / `expected_version` and return `409 Conflict` on stale writes.
- **Pagination:** **Cursor-based pagination** (`?limit=20&cursor=<opaque>`) for `Activity History`, `Activity feed`, `Comments`, `Friends`, `Notifications`, `Explore`, and `Leaderboard` (stable under inserts/deletes!).
- **Standard Error Envelope:**
  ```json
  {
    "error": {
      "code": "ROUTE_VALIDATION_FAILED",
      "message": "Human-readable safe summary.",
      "details": [{ "field": "duration_s", "issue": "must be >= 1" }],
      "request_id": "req_01J..."
    }
  }
  ```
- **HTTP Status Discipline:** `200`/`201` success · `202` accepted async processing · `400`/`422` validation · `401` auth required · `403` forbidden · `404` not found/blocked/private *(avoid leaking existence!)* · `409` concurrency/duplicate conflict · `429` rate limited (`Retry-After`) · `500`/`503` transient server error (safe to retry).

---

## 2. Module Interface Overview (`v1.0` vs. `v1.1+`)

| Domain Group | Key Conceptual Endpoints *(Illustrative Resource Paths)* | Release | Auth / Guard |
|---|---|---|---|
| **Auth** | `POST /auth/register`, `/auth/login`, `/auth/oauth/google`, `/auth/oauth/apple`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/change-password`, `/auth/verify-email` | `v1.0` | Public (`guest`) / Auth (`user`) + strict rate limits |
| **Account & Deletion** | `DELETE /account` (re-auth + initiates grace purge), `GET /account/export` (`v1.1`) | `v1.0` / `v1.1` | `user` (re-auth req.) |
| **Profile & Prefs** | `GET/PATCH /me/profile`, `GET/PATCH /me/preferences`, `GET/PATCH /me/privacy` *(visibility + `200`/`500`/`1000 m`)*, `GET /users/:username` | `v1.0` | `user` + `PrivacyAccessPolicy` |
| **Media** | `POST /media/upload-url`, `POST /media/:id/confirm` | `v1.0` | `user` (MIME/size gated) |
| **Activities (Dual Engine)** | `POST /activities` *(single idempotent for Gym/Swim/short GPS)*, `POST /activities/uploads` + `PUT .../chunks/:n` + `POST .../commit` *(large GPS)*, `GET /activities` *(History + filters)*, `GET/PATCH/DELETE /activities/:id`, `GET /exercises` *(Gym catalog + custom)* | `v1.0` | `user` + `PrivacyAccessPolicy` |
| **Home, Analytics, PRs, Goals, Badges** | `GET /home/summary`, `GET /analytics/summary?period=week|month`, `GET /records`, `GET/POST/PATCH/DELETE /goals`, `GET /achievements` | `v1.0` | `user` (own data) |
| **Social & Friends** | `GET /feed`, `POST/DELETE /activities/:id/reactions`, `GET/POST/DELETE /activities/:id/comments`, `GET /friends/following`, `/friends/followers`, `POST/DELETE /users/:id/follow`, `POST /follow-requests/:id/respond`, `POST/DELETE /users/:id/block` | `v1.0` | `user` (verified email for public actions) |
| **Explore** | `GET /explore/people?q=`, `GET /explore/routes`, `GET /explore/routes/:id` | `v1.0` | `user` (`CONF-14`) |
| **Challenges** | `GET /challenges`, `GET /challenges/:id`, `POST/DELETE /challenges/:id/membership`, `GET /challenges/:id/progress`, `GET /challenges/:id/standings` *(basic `v1.0`; advanced filters/scopes `v1.1`)* | `v1.0` / `v1.1` | `user` + leaderboard opt-out |
| **Notifications** | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` (`v1.1`), `POST/DELETE /devices/push-token` (`v1.1`) | `v1.0` / `v1.1` | `user` |
| **Moderation & Admin** | `POST /reports` (`user`); `GET /mod/reports`, `POST /mod/reports/:id/resolve`, `GET /mod/flagged-activities` (`moderator`/`admin`); `POST /admin/challenges`, `GET /admin/audit-logs` (`admin`) | `v1.0` | RBAC (`moderator`/`admin`) |
| **Health Sync & AI** | `POST /health/steps/sync` (`v1.1`), `GET /performance/score` (`v1.1`), `Phase 2+` wearable/AI routes | `v1.1` / `P2+` | Feature-flagged |

---

## 3. Third-Party Integration Adapter Pattern

To prevent vendor lock-in (`CONF-15`, `Q-13`), isolate **every** external provider behind a thin internal interface:

| Adapter Interface | Candidate Providers *(To Select Before Phase 4)* | Failure / Degradation Behavior |
|---|---|---|
| **`MapAdapter`** *(Mobile)* | Mapbox GL · MapLibre + OSM vector tiles | Offline / tile failure degrades cleanly to dark-grid polyline preview (never blocks tracking!). |
| **`OAuthVerifierAdapter`** *(Backend)* | Google Identity JWKS · Apple Identity JWKS | Reject invalid/expired tokens cleanly; retry JWKS fetch w/ cache on transient outage. |
| **`StorageAdapter`** *(Backend)* | Cloudflare R2 · AWS S3 · GCS (all S3-compatible!) | Client retries failed image upload independently; avatar falls back to monogram `"H"`. |
| **`EmailAdapter`** *(Backend)* | Resend · Postmark · AWS SES | Async `BullMQ` retries w/ backoff; dead-letter alert if provider outage persists. |
| **`CrashMonitoringAdapter`** | Sentry · Firebase Crashlytics | Non-blocking async reporting; strip PII/tokens/raw GPS coordinates in `beforeSend` hook! |
| **`PushAdapter`** *(`v1.1`)* | Expo Push Service · FCM + APNs direct | In-app inbox remains source of truth even if push token invalidates or delivery drops. |
| **`HealthAdapter`** *(`v1.1`, Mobile)* | Apple HealthKit · Android Health Connect | Permission revocation degrades cleanly; `Daily steps` prompts reconnect without affecting core workouts. |

---

## 4. Compatibility & Webhook Readiness (`Phase 2+`)
- Reserve `source_type` and `external_source_id` fields on activities so future `Garmin` / `Polar` / `Coros` / `Fitbit` cloud webhooks or `HealthKit`/`Health Connect` imports plug in with zero schema overhaul.
- Maintain a **minimum supported app version header** (`X-App-Version`) so legacy mobile builds receive graceful *"Update required"* messaging only on rare breaking security changes.
