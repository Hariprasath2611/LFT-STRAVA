# LFT-STRAVA — Technology Evaluation & Stack Recommendations

> **Status:** **Recommendations Only — Awaiting Owner Approval (`CONF-15` / `Q-13`).**  
> **Pricing Disclaimer:** Exact vendor prices change frequently. **No pricing numbers are invented here.** All cost tiers are qualitative (`Low`, `Moderate`, `Variable / Usage-based`) and **require current verification** on official vendor pricing pages prior to procurement.

---

## 1. Mobile Framework & Runtime

### Problem
Deliver Android and iOS apps sharing UI/business logic while supporting reliable **background GPS**, **Android Foreground Service**, **iOS Background Location / Live Activities evaluation**, **crash-resilient SQLite**, **Google/Apple OAuth**, and **offline maps**.

### Alternatives Compared

| Option | Strengths | Weaknesses | Op Complexity | Lock-In | 6-Activity & iOS/Android Fit |
|---|---|---|---|---|---|
| **React Native + Expo Development Builds (Prebuild / CNG)** *(Recommended)* | Fast TS ecosystem, single UI codebase, official modules (`expo-location`, `expo-sqlite`, `expo-secure-store`, `expo-task-manager`), clean EAS/local native builds, easy custom Swift/Kotlin modules when needed. | **Expo Go is NOT sufficient** (no custom background native config, custom Mapbox native SDK, Live Activities, or full foreground-service customization). Requires macOS/EAS for iOS builds. | Low–Moderate | Low (standard RN + native escape hatch) | **Excellent** across all 6 sports & both OSes via custom dev builds. |
| **Bare React Native CLI** | Direct access to Xcode/Gradle from Day 1, zero Expo tooling dependency. | Slower upgrades, more boilerplate native patching, manual config maintenance across RN releases. | Moderate–High | Very Low | Excellent, but slower solo/small-team velocity. |
| **Flutter (Dart)** | Strong rendering consistency & performant charts/animations. | Separate language (Dart) from TS backend (no shared validation/types); smaller background-GPS / Expo-equivalent plugin ergonomics for LFT's JS/TS context. | Moderate | Low–Moderate | Good, higher context-switching cost if backend is TS. |
| **Pure Native (Swift + Kotlin)** | Maximum OS access for Live Activities, HealthKit, Health Connect, battery tuning. | **2× codebase, 2× feature development & QA cost** — unsustainable for lean MVP launch. | Very High | Platform-native | Best raw control, prohibitive MVP cost. |

### Recommendation *(Awaiting Owner Approval)*
- **Recommended:** **React Native with Expo Development Builds (Custom Native Dev Client + CNG/Prebuild)** using TypeScript.
- **Why Expo Go is explicitly rejected:** Expo Go cannot register custom native background location foreground-service notifications, Apple Live Activity WidgetKit extensions, native Map SDKs (e.g., Mapbox), or `HealthKit` / `Health Connect` native entitlements (`v1.1`).
- **Uncertainties:** Confirm iOS Live Activity native plugin compatibility against the final Expo SDK version and minimum iOS target (`Q-18`).

---

## 2. Backend Framework (Modular Monolith + Workers)

### Problem
Serve REST APIs for mobile clients, enforce strict auth/RBAC/route-masking rules, run async post-processing (polyline simplification, splits, PRs, challenge rollups, email, account deletion purge), and share TypeScript types cleanly with mobile.

### Alternatives Compared

| Option | Strengths | Weaknesses | Op Complexity | Lock-In | Fit |
|---|---|---|---|---|---|
| **Node.js + TypeScript + NestJS** *(Recommended)* | Strong built-in modularity (domain modules, DI, guards for `4` IAM roles, interceptors, OpenAPI generation, clean `BullMQ` worker integration), enforces consistent structure as team grows. | Slightly steeper initial boilerplate than Express; opinionated decorators. | Low–Moderate | Very Low | **Best fit** for 20-module modular monolith + worker process. |
| **Node.js + TypeScript + Express.js** | Minimal, familiar, huge ecosystem. | Unopinionated — easy to drift into spaghetti controllers, manual DI/validation/RBAC wiring, inconsistent error handling across 20 modules. | Low (early), High (at scale) | Very Low | Viable for tiny APIs; weaker structure for privacy-critical fitness platform. |
| **Node.js + TypeScript + Fastify** | Very fast HTTP throughput, built-in schema validation. | Smaller batteries-included module/guard ecosystem than NestJS (more manual plumbing). | Moderate | Very Low | Good runner-up; NestJS can even run Fastify adapter if needed. |
| **Go / Python (FastAPI)** | Strong raw concurrency (Go) or future ML tooling (Python). | Breaks end-to-end TypeScript type/validation sharing with React Native; slower MVP iteration across social/CRUD modules. | Moderate | Very Low | Revisit only for future isolated ML/AI coaching workers (`Phase 2+`). |

### Recommendation *(Awaiting Owner Approval)*
- **Recommended:** **Node.js (LTS) + TypeScript + NestJS** structured as a **Modular Monolith** with a separate **Worker Process** (same repo, sharing domain services). *(Fastify HTTP adapter optional inside NestJS for extra throughput.)*

---

## 3. Primary Database & Geospatial Engine

### Problem
Store relational social/account data, structured nested Gym/Swim workouts, high-volume GPS route telemetry, curated routes, privacy-masked polylines, and time-bucketed aggregations reliably with ACID consistency.

### Alternatives Compared

| Option | Strengths | Weaknesses | Op Complexity | Lock-In | Fit |
|---|---|---|---|---|---|
| **PostgreSQL + PostGIS** *(Recommended)* | Industry gold standard for relational + geospatial fitness data (`ST_Distance`, `ST_LineSubstring` for **exact server-side masking**, GiST spatial indexes, JSONB flexibility for Swim/Gym details or normalized child tables, strong ACID). | Slightly heavier RAM/extension requirement than plain Postgres; high-volume raw GPS points require partitioning/downsampling strategy over time. | Low–Moderate (managed) | **Very Low** (portable SQL + PostGIS everywhere) | **Best fit** for LFT-STRAVA. |
| **Plain PostgreSQL (No PostGIS)** | Supported on every cheap DB tier. | Forces app-layer math for route trimming, spatial bounding boxes, and future nearby-route search (`v1.1`/`Phase 2+`). | Low | Very Low | Adequate only if zero spatial queries ever planned — short-sighted for a GPS app. |
| **Supabase (Managed Postgres + PostGIS + Auth + Storage)** | Fastest MVP setup; includes PostGIS extension, managed backups, Storage, and Auth out-of-the-box. | Using Supabase Auth/RLS deeply increases lock-in & complicates custom Apple/Google + 4-role + offline-sync idempotency rules; pricing/compute limits scale fast (*verify current pricing*). | **Very Low** | Moderate *(if using proprietary Auth/RLS heavily; Low if using Postgres-only)* | Strong **hosting option for Postgres + PostGIS**, cautious about adopting all proprietary services together. |
| **MongoDB / NoSQL Document DB** | Flexible documents for Gym/Swim logs. | Weak multi-table transactional consistency for PR/Challenge/Delete recomputations & social graph; weaker geospatial route-trimming tooling than PostGIS. | Moderate | Low–Moderate | Poor fit for relational challenges, privacy rules, and exact route masking. |

### Recommendation *(Awaiting Owner Approval)*
- **Recommended:** **PostgreSQL + PostGIS** (managed instance, standard SQL/ORM migrations — **do NOT bind domain auth/masking exclusively to proprietary BaaS features**). *(Using Supabase purely as a managed Postgres+PostGIS host is viable if verified cost-effective.)*

---

## 4. Mobile Local Database (Offline-First)

| Option | Strengths | Weaknesses | Fit |
|---|---|---|---|
| **SQLite (`expo-sqlite` w/ WAL mode)** *(Recommended)* | ACID transactions, crash-resilient Write-Ahead Logging, relational queries (history filtering, pending sync queue, Gym sets/reps), built into OS, zero extra runtime bloat. | Requires structured local schema migrations; raw JS serialization overhead if writing unbatched rows every ms (solved via batching). | **Best fit** for GPS WAL, workout drafts, sync queue, cached history. |
| **WatermelonDB / PowerSync** | Built-in sync primitives / reactive observables. | Extra abstraction & sync-server coupling; harder to customize exact idempotent workout + GPS chunk uploads. | Revisit only if multi-device live collaboration grows complex. |
| **AsyncStorage / MMKV** | Extremely fast simple key-value storage. | Not transactional/queryable; poor fit for thousands of GPS trackpoints or multi-table Gym logs. | Use **only** for tiny UI preferences (`MMKV` optional); **never** for workout telemetry! |
| **SecureStore (`Keychain`/`Keystore`)** | Hardware-backed encryption for secrets. | Tiny size limit; slow for large blobs. | **Mandatory** strictly for **auth tokens / device keys**. |

### Recommendation *(Awaiting Owner Approval)*
- **Recommended:** **SQLite (WAL mode)** for telemetry, workout drafts, sync queue, and local caches + **OS Secure Storage (`Keychain`/`Keystore`)** exclusively for tokens.

---

## 5. Mapping Provider & Route Rendering

| Option | SDK Support (RN/Expo) | Offline Capability | Dark Theme Styling | Pricing / Licensing *(Verify Current!)* | Fit |
|---|---|---|---|---|---|
| **Mapbox GL (`@rnmapbox/maps`)** *(Recommended candidate)* | Strong custom native RN SDK (requires Expo Dev Build). | **Strong** offline tile pack support (`Phase 2+` ready). | **Excellent** custom dark + `#39E66B` athletic route styling. | Usage-based MAU/loads free tier + metered *(verify current pricing & terms)*. | **Strongest product & visual fit** for dark athletic GPS app. |
| **Google Maps SDK** | Mature RN support (`react-native-maps`). | Limited offline caching restrictions under Google ToS. | Supported via custom dark JSON style. | Usage-based Maps SDK loads *(verify current pricing & ToS)*. | Strong POI coverage, stricter offline/caching rules for hiking/trails. |
| **Apple Maps (MapKit)** | Native on iOS only (`react-native-maps`). | OS-managed limited offline. | Good native iOS dark mode. | Free on iOS only; **no native Android SDK**. | Insufficient as sole provider (Android parity required!). |
| **OpenStreetMap / MapLibre GL** | Open-source native RN SDK (MapLibre). | Full offline control (depends on tile host). | Full custom vector styling. | Free SDK; self-hosted or 3rd-party tile server cost *(verify provider pricing)*. | **Strong low-lock-in alternative** if Mapbox metered costs grow. |

### Recommendation *(Awaiting Owner Approval)*
- **Primary candidate to prototype/price-check:** **Mapbox** (best dark styling + offline trail roadmap) **vs. MapLibre + managed OSM vector tiles** (best long-term cost control & zero lock-in). Isolate behind a mobile `MapAdapter` interface so switching providers does not rewrite tracking/details screens.
- *Verify current pricing, attribution rules, and offline-tile licensing before signing any contract.*

---

## 6. Cloud Infrastructure, Object Storage, Queues & Push

| Layer | Evaluated Options | Recommended Path *(Awaiting Approval)* | Why Not Alternatives? |
|---|---|---|---|
| **Backend + Worker Hosting** | AWS (`ECS Fargate`/`EC2`/`App Runner`), GCP (`Cloud Run` + VM), Azure (`Container Apps`), **Railway / Render / Fly.io** *(PaaS)*, **Vercel** | **MVP:** Managed container PaaS (`Render` / `Railway` / `Fly.io`) **or** `AWS ECS Fargate` / `GCP Cloud Run` *(with dedicated persistent worker service)*. | **Vercel serverless is NOT ideal** as sole backend: lacks persistent long-running `BullMQ` workers, connection-pooled PostGIS efficiency, and predictable processing of heavy GPS payloads. |
| **PostgreSQL + PostGIS Host** | Managed Postgres (`RDS Postgres`, `Cloud SQL`, `Supabase`, `Neon`*, `DigitalOcean`) | Managed **PostgreSQL + PostGIS** with automated daily backups & PITR (single region close to initial launch users). | Verify PostGIS version support, connection pooling (`PgBouncer`), and egress fees (*verify current pricing*). |
| **Redis & Job Queues** | `Upstash Redis`, `Redis Cloud`, `AWS ElastiCache`, managed Redis on PaaS | **Redis + `BullMQ`** (low-memory managed Redis close to backend/worker). | Avoids polling Postgres manually and enables clean retries, backoff, delays, and dead-letter queues. |
| **Object Storage + CDN** | `AWS S3` + `CloudFront`, **`Cloudflare R2`**, `GCS`, `Supabase Storage` | **S3-compatible Object Storage + CDN** (e.g., `Cloudflare R2` or `AWS S3` + CDN) — *verify current egress pricing*. | Portable S3 API avoids lock-in; zero/low egress helps image-heavy social feeds. |
| **Push Notifications (`v1.1`)** | `FCM` + `APNs` direct vs. **Expo Push Service** | **Expo Push Service** *(fastest `v1.1` start, built on FCM/APNs)* **behind a `PushAdapter`**, with option to move direct to **FCM + APNs** at scale. | Minimal initial ops; verify payload limits & reliability SLAs before scale. |
| **Monitoring / Crash Reporting** | **`Sentry`** (RN + Node), `Firebase Crashlytics`, `Datadog` | **`Sentry`** (unified mobile + backend TypeScript error/crash/perf tracing) + structured JSON logs. | Avoids heavy enterprise cost of Datadog during launch (*verify current Sentry free/team tiers*). |
| **Transactional Email** | `Resend`, `Postmark`, `AWS SES` | **`Resend` / `Postmark`** (MVP simplicity & deliverability) or **`AWS SES`** (high volume low cost) behind `EmailAdapter`. | Verify current pricing & domain DKIM/SPF setup. |
| **CI/CD & Mobile Builds** | **GitHub Actions** + **EAS Build** (or self-hosted/Fastlane) | **GitHub Actions** (lint, typecheck, unit/integration tests, backend deploy) + **EAS Build / Submit** (Android AAB + iOS IPA). | Avoids maintaining local Mac CI hardware for solo/small teams (*verify current EAS build pricing*). |

---

## 7. Summary of Uncertainties Requiring Verification Before Procurement
1. **Current pricing & free tiers** for Mapbox vs. MapLibre tile hosts, managed Postgres+PostGIS, Redis, S3/R2, Sentry, EAS Build, and transactional email.
2. **Primary cloud region** based on initial beta user geography (e.g., India `ap-south-1` / Mumbai for low latency & DPDP alignment vs. EU/US).
3. **Final Expo SDK & native plugin compatibility** for background location, Live Activities (`Q-18`), and (`v1.1`) `HealthKit` / `Health Connect`.
