# LFT-STRAVA — Architecture Decision Records (ADRs)

> **Status Legend:**
> - **Product Constraint (Confirmed):** Locked by ratified Product Baseline (`CONF-01`–`CONF-17`).
> - **Proposed (Awaiting Owner Approval):** Recommended technical decision — **NOT yet owner-approved**.
> - **Unresolved / Requires Evaluation:** Intentionally open pending technical benchmarking, vendor pricing check, or legal review.
> - **Rejected:** Explicitly considered and ruled out for documented reasons.

---

### ADR-001: Mobile Runtime — React Native + Expo Development Builds (CNG)
- **Status:** **Proposed (Awaiting Owner Approval)**
- **Context:** Must support Android & iOS from Day 1 with background GPS, Android Foreground Service (`location`), custom Map SDK, OAuth, SQLite, and future `HealthKit`/`Health Connect`/Live Activities.
- **Decision:** Use **React Native + TypeScript + Expo Development Builds (CNG / Prebuild)**.
- **Rejected Alternatives:**
  - *Expo Go:* Rejected — lacks custom native binaries, Foreground Service notification actions, native Map SDKs, and Live Activity extensions.
  - *Pure Native Swift + Kotlin:* Rejected — doubles engineering/QA cost for MVP.
  - *Flutter:* Rejected — introduces Dart language split vs. TypeScript backend.
- **Consequences:** Single TS codebase with clean native escape hatch; requires EAS Build or macOS Xcode for iOS builds.

### ADR-002: Backend Style — Modular Monolith + Separate Worker Process
- **Status:** **Proposed (Awaiting Owner Approval)**
- **Context:** 20 product domains (`auth`, `activities`, `geo`, `social`, `challenges`, `moderation`, etc.) plus async heavy tasks (masking, splits, rollups, EXIF strip, account purge).
- **Decision:** **Node.js (LTS) + TypeScript + NestJS** as a **modular monolith (`api`)** paired with a **separate `worker` process** consuming `Redis` + `BullMQ` jobs via a transactional outbox.
- **Rejected Alternatives:**
  - *Microservices:* Rejected — unnecessary distributed complexity & hosting cost for initial launch.
  - *Pure Serverless (`Vercel` functions):* Rejected as sole backend — poor fit for persistent `BullMQ` workers, pooled PostGIS access, and heavy chunked GPS processing.
  - *Unstructured Express.js:* Rejected — weaker guardrails for modular boundaries & privacy policy enforcement.
- **Consequences:** Simple deployment, strong ACID transactions, easy future extraction of `geo`/`ai` workers if scale demands.

### ADR-003: Primary Database — PostgreSQL + PostGIS (Portable Managed Instance)
- **Status:** **Proposed (Awaiting Owner Approval)**
- **Context:** Relational accounts/social/challenges + exact geodesic route masking + spatial route indexes + structured Gym/Swim logs.
- **Decision:** **PostgreSQL + PostGIS** using standard SQL/ORM migrations (`SRID 4326`), canonical SI storage (`m`, `s`, `kg`), plus preserved Swim `pool_length_value`/`pool_length_unit`/`lap_count`.
- **Rejected Alternatives:**
  - *MongoDB / NoSQL:* Rejected — weak multi-table ACID consistency & geospatial masking ergonomics.
  - *Plain Postgres without PostGIS:* Rejected — forces brittle hand-rolled route trimming & loses spatial GiST indexing.
  - *Deep Proprietary BaaS Auth/RLS Coupling:* Rejected as hard dependency — Supabase may be used **strictly as Postgres+PostGIS host** if verified cost-effective.
- **Consequences:** Low vendor lock-in, exact server-side masking, easy migration across AWS/GCP/PaaS.

### ADR-004: Dual-Engine Logical Separation & Unified Activity Envelope
- **Status:** **Product Constraint (`CONF-01`, `CONF-02`) + Proposed Implementation**
- **Decision:** Separate **Outdoor GPS Engine** (`Running`, `Walking`, `Cycling`, `Hiking`) from **Indoor Manual Engine** (`Gym`, `Swimming`) on mobile and payload tables, unified behind one `activities` envelope.
- **Consequences:** Zero GPS permission prompts or bloat for indoor users; clean extensibility for future sports.

### ADR-005: Offline-First Storage & Idempotent Sync — SQLite (WAL) + Outbox Queue
- **Status:** **Proposed (Awaiting Owner Approval)**
- **Context:** Must guarantee zero silent data loss offline/across crashes (`CONF-06`).
- **Decision:** **SQLite (`expo-sqlite` w/ WAL mode)** with batched writes (`5–10` pts / `5 s` + lifecycle flushes), persistent `sync_queue` (`PENDING` / `UPLOADING` / `FAILED` / `SYNCED`), UUID v4 `client_activity_id` idempotency keys, chunked GPS uploads for long sessions, and crash-recovery prompt on cold start.
- **Rejected Alternatives:**
  - *AsyncStorage / MMKV for workouts:* Rejected — non-transactional, unsuited for thousands of GPS rows.
  - *Third-party sync engine (PowerSync/WatermelonDB sync):* Rejected — adds external coupling unnecessary for append-only workout telemetry.
- **Consequences:** Reliable offline recording & replay-safe sync; requires disciplined local schema migrations.

### ADR-006: GPS Storage — Compressed Track Chunks (`v1.0`) Over Row-per-Second
- **Status:** **Proposed (Awaiting Owner Approval)**
- **Decision:** Store raw high-frequency GPS fixes inside compressed ordered `gps_track_chunks` rows in Postgres (paired with simplified/masked `activity_routes` polylines + `activity_splits`), reserving S3/R2 cold archival for `Phase 2+` scale.
- **Consequences:** ~1,000× fewer Postgres index rows vs. one row per GPS second; drastically lowers `v1.0` DB RAM/storage cost.

### ADR-007: Single Server-Side Privacy & Route Masking Policy Layer
- **Status:** **Product Constraint (`CONF-13`) + Proposed Architecture**
- **Decision:** Centralize visibility, blocking, and route masking (`200 m / 500 m / 1 km`, default `500 m`) in **`PrivacyAccessPolicy`**. Never return `raw_geom` to any viewer ≠ owner; null out geometry for short routes completely inside the privacy zone; regenerate `masked_polyline` via `privacy-remask` worker on settings change.
- **Consequences:** Eliminates accidental coordinate leaks across `Feed`, `Details`, `Explore`, and `Challenges`.

### ADR-008: Authentication & 4-Role IAM Model
- **Status:** **Product Constraint (`CONF-10`, `REC-04`) + Proposed Architecture**
- **Decision:** Support **Email/Password (`Argon2id`) + Google OAuth + Apple OAuth** across Login & Signup, short-lived JWT access tokens (`15 min`), rotating hashed refresh tokens (`30 days`) with replay revocation, OS `Keychain`/`Keystore` storage, soft email verification (`Q-04`), and strictly **4 IAM roles** (`guest`, `user`, `moderator`, `admin`) separate from non-privileged `experience_level` (`new`/`mid`/`pro`).
- **Consequences:** Strong mobile session security and simple authorization code.

### ADR-009: Mapping Provider Strategy (`MapAdapter`)
- **Status:** **Unresolved — Pending Current Pricing & Prototype (`CONF-15`, `Q-13`)**
- **Context:** Dark athletic vector map needed across `Live tracking`, `Activity details`, and `Explore` curated routes; offline maps planned for `Phase 2+`.
- **Proposed Path:** Abstract behind `MapAdapter`; evaluate **Mapbox GL** vs. **MapLibre GL + managed OSM vector tiles** after verifying current pricing/licensing; render lightweight **SVG polylines** on `Activity feed` cards in `v1.0` to minimize map-load costs.
- **Rejected:** *Apple Maps as sole provider* (no Android SDK).

### ADR-010: Minimum iOS Deployment Target (`iOS 15.0+` vs. `iOS 16.1+`)
- **Status:** **Unresolved — Requires Technical Evaluation (`Q-18`)**
- **Context:** Live Activities & Dynamic Island require **`iOS 16.1+`**. Raising `minOS` drops devices stuck on iOS 15; supporting `iOS 15.0+` requires dual lock-screen UX & runtime fallback.
- **Decision Status:** **Intentionally NOT finalized here.** Evaluate target-market iOS version share and selected Expo SDK baseline before initializing the mobile project. Documented fallback for `iOS 15.0–16.0`: standard Background Location indicator (no Live Activity).

### ADR-011: Cloud Hosting & Managed Services
- **Status:** **Unresolved — Pending Current Pricing Verification (`CONF-15`, `Q-13`)**
- **Proposed Path:** `v1.0` on **Docker-based managed container PaaS (`Render`/`Railway`/`Fly.io`)** + managed **PostgreSQL/PostGIS** *(optionally Supabase Postgres-only)* + managed **Redis** + **S3-compatible Object Storage (`Cloudflare R2` / `S3`) + CDN** + **Sentry** + **Resend/Postmark**, keeping portability to **AWS/GCP** later.
- **Note:** Primary cloud region to be selected based on initial beta user geography & data-residency needs (e.g., `ap-south-1` India / EU / US).

### ADR-012: Anti-Cheat Policy — Advisory Screening Only
- **Status:** **Product Constraint (`CONF-07`) + Proposed Pipeline**
- **Decision:** Run server-side point filtering + advisory anomaly checks in `activity-processing` worker. Isolated spikes are smoothed/excluded; whole-session implausibility sets `soft_flagged` (temporarily excludes from public podiums + privately prompts user). **Never auto-ban or permanently penalize on a single GPS anomaly.**

### ADR-013: Deferred Integrations (`v1.1` / `Phase 2+`)
- **Status:** **Product Constraint (`CONF-11`, `CONF-12`, `CONF-16`)**
- **Decision:** Stub interfaces only — do **not** implement `health-sync` (`Apple Health`/`Health Connect`), advanced leaderboards, `Performance score`, push gateway, BLE sensors, watch clouds, or AI coaching inside `v1.0`.

### ADR-014: Password Hashing Implementation — `scrypt` Behind `PasswordHasher` Interface (`Milestone 03`)
- **Status:** **Proposed (Implemented in Milestone 03 — Awaiting Owner Review)**
- **Context:** `ADR-008` recommends `Argon2id` (preferred) or `bcrypt`. Native C++ password-hashing addons (`argon2`, `bcrypt`) add cross-platform native compilation failures on Windows developer machines and CI images without build tools.
- **Decision:** Use Node.js built-in memory-hard **`crypto.scrypt`** (RFC 7914; `N=16384, r=8, p=1, keylen=64`, random 16-byte salt, `timingSafeEqual` verification) behind the pluggable `PasswordHasher` interface and `needsRehash()` check. Store self-describing encoded hashes (`scrypt$<N>$<r>$<p>$<salt>$<hash>`).
- **Migration Path:** Swap `PASSWORD_HASHER` provider to an `Argon2id` implementation once production Linux container builds are finalized; `needsRehash()` will transparently upgrade hashes on user login with zero downtime.
- **Consequences:** Zero extra dependencies or native build friction on Windows/macOS/Linux; strong memory-hard hashing with a clean upgrade path to `Argon2id`.
