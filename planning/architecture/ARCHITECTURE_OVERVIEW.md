# LFT-STRAVA — Architecture Overview

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Phase:** Phase 3 — Technical Architecture & System Design *(Planning Only)*  
> **Authoritative Baseline:** [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)  
> **Status:** **Proposed Architecture — Awaiting Product-Owner Approval** *(Do not begin implementation)*

---

## 1. Architecture Vision

Design a **cost-conscious, offline-first, privacy-by-design, modular monolith** architecture that reliably powers **Android and iOS** across all **6 confirmed Hybrid MVP activities** (`Running`, `Walking`, `Cycling`, `Hiking` GPS + `Gym`, `Swimming` Manual), preserves a crisp upgrade path for `v1.1` (Health step sync, advanced leaderboards, deterministic `Performance score`, push notifications, interactive charts) and `Phase 2+` (BLE sensors, third-party watch clouds, route navigation, AI coaching), and **avoids premature microservices or heavy DevOps overhead**.

---

## 2. System Boundaries & Context

### 2.1 In-Scope System Components (`v1.0` Proposed)
- **Cross-Platform Mobile Client (Android & iOS):** Presentation layer implementing the Obsidian Black (`#080B09`) + Athletic Green (`#39E66B`) design system, two logically decoupled tracking engines (**Outdoor GPS Engine** & **Indoor Manual Engine**), local crash-resilient **SQLite** database, persistent **Offline Sync Queue**, OS secure token storage (`Keychain`/`Keystore`), and native background location / foreground-service bridges.
- **Modular Monolith Backend API (Persistent Node.js + TypeScript Server):** Single deployable HTTP/JSON service organized into clean domain modules enforcing authentication, `4` IAM roles (`guest`, `user`, `moderator`, `admin`), relationship access control, server-side route start/end masking (`200 m / 500 m / 1 km`), analytics aggregation, and moderation rules.
- **Background Worker Process (Same Codebase, Separate Worker Entrypoint):** Processes asynchronous, retryable workloads via a job queue (`Redis` + `BullMQ`): activity post-processing (polyline simplification, split/PR recalculation, anti-cheat anomaly screening), challenge progress rollups, badge awards, media thumbnail/EXIF-stripping pipeline, email dispatch, and scheduled cleanup (account deletion purge).
- **Primary Database (`PostgreSQL` + `PostGIS`):** Canonical SI storage for user identity, profiles, activities, sport-specific detail payloads (GPS tracks vs. Gym exercises vs. Swim laps), curated routes, goals, PRs, social graph, comments/reactions, basic challenges, notifications, moderation reports, and audit logs.
- **Object Storage + CDN:** Stores processed avatars (EXIF-stripped) and static route-preview snapshots / future activity photos and `v1.1` data exports.
- **External Services (Evaluated — Not Yet Procured):** Map tile/SDK provider, OAuth providers (`Google`, `Apple`), transactional email provider, crash/error monitoring, and (`v1.1`) push notification gateway (`FCM`/`APNs`).

### 2.2 Out-of-Scope Boundaries for `v1.0`
- No microservice mesh, Kubernetes cluster, or multi-region active-active replication.
- No server-side ML/LLM inference pipeline (`AI coaching` is `Phase 2+`).
- No BLE wearable ingestion gateway or third-party cloud watch webhooks (`Phase 2+`).
- No real-time WebSocket tracking/chat infrastructure (`v1.0` uses REST + pull-to-refresh; SSE/WS optional only for future live features).
- No health-platform sync daemon (`Apple Health` / `Health Connect` deferred to `v1.1`).

---

## 3. Major Architectural Pillars

| Pillar | Architectural Expression | Maps To |
|---|---|---|
| **MOVE** *(Dual Engines)* | Separate `Outdoor GPS Engine` (background service, GNSS filter, crash-safe WAL) from `Indoor Manual Engine` (zero GPS, fast form/timer state, local drafts), unifying at save time via a shared activity header contract. | `CONF-01`, `CONF-02` |
| **ANALYZE** *(SI + Pre-Aggregates)* | Store canonical SI units (`meters`, `seconds`, `kg`) plus raw Swim pool length/unit/laps; compute splits, PRs, and `Week`/`Month` summaries deterministically in backend workers; render static labeled charts (`v1.0`). | `CONF-17`, `REC-06`, `REC-07` |
| **CONNECT** *(Privacy-First Social)* | Enforce visibility (`Everyone`, `Followers only`, `Only me`), blocklists, and server-side route masking (`200 m / 500 m / 1 km`, default `500 m`) inside **one shared policy layer** called by every read surface (`Feed`, `Details`, `Explore`, `Challenges`). | `CONF-13`, `CONF-14`, `CONF-12` |
| **EVOLVE** *(Clean Extension Seams)* | Emit immutable domain events (`activity.saved`, `activity.updated`, `activity.deleted`) so `v1.1` Health sync, advanced leaderboards, deterministic `Performance score`, and `Phase 2+` AI/wearables attach without rewriting core recording. | `CONF-11`, `CONF-16` |

---

## 4. Architectural Principles

1. **Offline-First & Zero Silent Data Loss:** Every workout writes incrementally to local SQLite; completion commits atomically with a client UUID idempotency key before any network call.
2. **Modular Monolith First:** One well-structured TypeScript backend + worker process delivers strong transactional consistency, low hosting cost, fast debugging, and clean module boundaries that can be extracted later if traffic justifies it.
3. **Single Source of Privacy Truth:** Never duplicate visibility or masking logic across clients or endpoints. Clients *display* only what the server authorizes and masks.
4. **Cross-Platform Parity with Native Respect:** Shared React Native UI & business logic across Android/iOS paired with native development builds for capabilities where Expo Go falls short (background GPS, Android Foreground Service, iOS Live Activities evaluation).
5. **Graceful Degradation:** No network → offline mode; GPS lost → running timer + gap marker; denied location → indoor sports still work; older iOS → Background Location without Live Activity.
6. **Least Privilege & Low Lock-In:** Standard PostgreSQL + PostGIS, S3-compatible object storage, containerized Node.js API, and portable SQL/REST conventions prevent hard cloud vendor lock-in.

---

## 5. High-Level Architecture Document Map

| Document | Focus |
|---|---|
| [TECHNOLOGY_EVALUATION.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/TECHNOLOGY_EVALUATION.md) | Alternatives, trade-offs, lock-in, pricing caveats, recommendations |
| [MOBILE_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/MOBILE_ARCHITECTURE.md) | React Native / Expo Dev Builds, dual engines, Android/iOS platform matrix |
| [BACKEND_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/BACKEND_ARCHITECTURE.md) | Modular monolith modules, workers, domain events, scalability |
| [DATABASE_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/DATABASE_ARCHITECTURE.md) *(see `architecture/DATABASE_ARCHITECTURE.md`)* | Logical model, PostgreSQL + PostGIS, indexing, retention, backups |
| [OFFLINE_SYNC_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/OFFLINE_SYNC_ARCHITECTURE.md) | SQLite WAL, sync queue, idempotency, retries, crash recovery |
| [GPS_AND_MAPS_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/GPS_AND_MAPS_ARCHITECTURE.md) | Sampling, filtering, elevation, map SDK comparison, masking pipeline |
| [SECURITY_AND_AUTH_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/SECURITY_AND_AUTH_ARCHITECTURE.md) | Email + Google + Apple auth, tokens, 4 IAM roles, privacy, audit logs |
| [INFRASTRUCTURE_AND_DEVOPS.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/INFRASTRUCTURE_AND_DEVOPS.md) | Hosting, DB, storage, Redis/queues, monitoring, CI/CD design |
| [API_AND_INTEGRATION_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/API_AND_INTEGRATION_ARCHITECTURE.md) | REST conventions, module interfaces, 3rd-party adapters, error contract |
| [ARCHITECTURE_DIAGRAMS.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/ARCHITECTURE_DIAGRAMS.md) | All 10 required Mermaid architecture diagrams |
| [ARCHITECTURE_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/ARCHITECTURE_DECISIONS.md) | Formal ADRs separating Proposed, Rejected, and Unresolved |
| [ARCHITECTURE_VALIDATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/ARCHITECTURE_VALIDATION_REPORT.md) | Traceability, feasibility, risks, bottlenecks, cost & readiness audit |

*(Note: verify database doc link points to [DATABASE_ARCHITECTURE.md](file:///d:/WORK/LFT-STRAVA/planning/architecture/DATABASE_ARCHITECTURE.md).)*
