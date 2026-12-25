# LFT-STRAVA — Architecture Diagrams (Mermaid)

> **Status:** **Proposed Architecture — Awaiting Owner Approval.**  
> All 10 diagrams are strictly aligned with `ARCHITECTURE_OVERVIEW.md`, `MOBILE_ARCHITECTURE.md`, `BACKEND_ARCHITECTURE.md`, `DATABASE_ARCHITECTURE.md`, `OFFLINE_SYNC_ARCHITECTURE.md`, `GPS_AND_MAPS_ARCHITECTURE.md`, `SECURITY_AND_AUTH_ARCHITECTURE.md`, `API_AND_INTEGRATION_ARCHITECTURE.md`, and `INFRASTRUCTURE_AND_DEVOPS.md`.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Mobile Client (Android & iOS — RN + Expo Dev Build)"]
    UI["UI & Design System"]
    ENG["Dual Engines (Outdoor GPS + Indoor Manual)"]
    LOCAL["SQLite WAL + Sync Queue + SecureStore"]
    UI --> ENG --> LOCAL
  end

  subgraph Edge["HTTPS / TLS 1.2+ Edge"]
    LB["Load Balancer / TLS Termination"]
  end

  subgraph Backend["Modular Monolith (Node.js + TS + NestJS)"]
    API["Stateless API Server"]
    WRK["Background Worker Process"]
  end

  subgraph Data["Core Data Stores"]
    PG["PostgreSQL + PostGIS"]
    REDIS["Redis + BullMQ Queues"]
    OBJ["S3-Compatible Object Storage + CDN"]
  end

  subgraph Ext["External Services (Adapter-Isolated)"]
    OAUTH["Google & Apple OAuth"]
    MAPS["Map SDK / Vector Tiles"]
    MAIL["Transactional Email"]
    OBS["Sentry / Monitoring"]
    V11["v1.1: HealthKit / Health Connect / Push"]
  end

  LOCAL -->|"REST /api/v1 (Idempotent)"| LB --> API
  API --> PG
  API --> REDIS
  REDIS --> WRK
  WRK --> PG
  WRK --> OBJ
  API --> OBJ
  API --> OAUTH
  WRK --> MAIL
  Client --> MAPS
  Client --> OAUTH
  API --> OBS
  WRK --> OBS
  Client --> OBS
  Client -.->|"v1.1"| V11
```

---

## 2. Mobile Application Architecture

```mermaid
flowchart TD
  subgraph Pres["Presentation Layer"]
    NAV["Navigation Shell (5 Tabs + Auth/Onboarding)"]
    SCR["Screens (32 Baseline + Missing v1.0 Views)"]
    KIT["UI Kit & Tokens (#080B09 / #39E66B)"]
  end

  subgraph State["State & ViewModel Layer"]
    CACHE["Server-State Cache (SWR)"]
    WSTORE["Isolated Active Workout Store (1 Hz)"]
  end

  subgraph Domain["Domain Engines Layer"]
    GPS["Outdoor GPS Engine (Run / Walk / Cycle / Hike)"]
    IND["Indoor Manual Engine (Gym / Swim)"]
    CALC["SI Math & Unit Conversion"]
    SESS["Auth Session & Privacy Context"]
  end

  subgraph Data["Local Data & Sync Layer"]
    SQL["SQLite Repository (WAL Mode)"]
    Q["Persistent Offline Sync Queue"]
    SEC["SecureStore (Keychain / Keystore)"]
    REST["REST API Client (Retry + Idempotency)"]
  end

  subgraph Native["Adapter / Native Bridge Layer"]
    LOC["Location + Foreground Service Adapter"]
    LA["Live Activity Adapter (iOS 16.1+ per Q-18)"]
    MAP["MapAdapter (Mapbox / MapLibre)"]
    OA["OAuthAdapter (Google / Apple)"]
    NET["ConnectivityAdapter"]
    MED["Media / Share / Haptics"]
  end

  NAV --> SCR --> KIT
  SCR --> CACHE & WSTORE
  WSTORE --> GPS & IND
  GPS & IND --> CALC
  GPS & IND --> SQL --> Q --> REST
  SESS --> SEC
  CACHE --> REST
  GPS --> LOC & LA & MAP
  Q --> NET
  SCR --> OA & MED & MAP
```

---

## 3. Backend Module Architecture (Modular Monolith)

```mermaid
flowchart TB
  GW["HTTP /api/v1 Layer (Validation, Rate Limit, Auth Guard)"]

  subgraph Core["Core Shared Policy & Platform"]
    AUTH["auth"]
    PROF["profiles"]
    PRIV["privacy (PrivacyAccessPolicy)"]
    MEDIA["media"]
    OUTBOX["outbox_events Relay"]
  end

  subgraph Domain["Activity & Insights Domain"]
    ACT["activities (Unified + Dual Payloads)"]
    GEO["geo (PostGIS + Masking)"]
    ANLY["analytics (Week/Month)"]
    PR["records (Personal Records)"]
    GOAL["goals"]
    ACH["achievements"]
  end

  subgraph Social["Social, Explore & Governance"]
    SOC["social (Feed, Reactions, Comments)"]
    EXP["explore (People & Curated Routes)"]
    CHAL["challenges (Basic v1.0 / Adv v1.1)"]
    NOTIF["notifications (Inbox + v1.1 Push)"]
    MOD["moderation & audit_logs"]
  end

  subgraph Future["Deferred Stubs"]
    HLTH["health-sync (v1.1)"]
    AI["ai / wearables (Phase 2+)"]
  end

  GW --> AUTH & PROF & ACT & SOC & EXP & CHAL & GOAL & ANLY & PR & ACH & NOTIF & MOD & MEDIA
  ACT --> GEO
  ACT --> OUTBOX
  OUTBOX -->|"BullMQ"| GEO & ANLY & PR & GOAL & CHAL & ACH & NOTIF
  SOC & EXP & ACT & CHAL --> PRIV
  PROF --> MEDIA
  HLTH -.->|"v1.1"| ACT
  AI -.->|"Phase 2+"| ANLY
```

---

## 4. Database Relationship Overview (Logical ER Diagram)

```mermaid
erDiagram
  USERS ||--|| USER_PROFILES : has
  USERS ||--|| USER_PREFERENCES : has
  USERS ||--|| PRIVACY_SETTINGS : has
  USERS ||--o{ AUTH_IDENTITIES : links
  USERS ||--o{ REFRESH_SESSIONS : holds
  USERS ||--o{ ACTIVITIES : owns
  USERS ||--o{ GOALS : sets
  USERS ||--o{ PERSONAL_RECORDS : earns
  USERS ||--o{ USER_BADGES : unlocks
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ FOLLOWS : participates
  USERS ||--o{ USER_BLOCKS : blocks

  ACTIVITIES ||--o| ACTIVITY_ROUTES : "has (GPS)"
  ACTIVITIES ||--o{ GPS_TRACK_CHUNKS : "stores (GPS)"
  ACTIVITIES ||--o{ ACTIVITY_SPLITS : "splits (GPS)"
  ACTIVITIES ||--o{ GYM_SESSION_EXERCISES : "logs (Gym)"
  GYM_SESSION_EXERCISES ||--o{ GYM_SETS : contains
  EXERCISES_CATALOG ||--o{ GYM_SESSION_EXERCISES : referenced_by
  ACTIVITIES ||--o| SWIM_SESSIONS : "logs (Swim)"

  ACTIVITIES ||--o{ REACTIONS : receives
  ACTIVITIES ||--o{ COMMENTS : has
  CHALLENGES ||--o{ CHALLENGE_PARTICIPANTS : enrolls
  USERS ||--o{ CHALLENGE_PARTICIPANTS : joins
  BADGE_DEFINITIONS ||--o{ USER_BADGES : defines
  ACTIVITIES ||--o{ ACTIVITY_PERIOD_ROLLUPS : aggregates
  MODERATION_REPORTS }o--|| USERS : reported_by
```

---

## 5. Outdoor GPS Tracking Data Flow

```mermaid
flowchart LR
  GNSS["OS GNSS Location Fix"] --> ACC["Accuracy Gate"]
  ACC --> ORD["Timestamp & Mock-Flag Check"]
  ORD --> SPD["Teleport / Speed Guard"]
  SPD --> DEAD["Stationary Deadzone Filter"]
  DEAD --> SEG["Active-Segment Distance Calc"]
  SEG --> SMOOTH["Rolling Pace/Speed & Elevation Smoothing"]
  SMOOTH --> BUF["In-Memory Ring Buffer (5-10 pts / 5 s)"]
  BUF --> WAL["SQLite WAL Batch Transaction"]
  SMOOTH --> UI["Live Tracking UI (1 Hz Tabular Numerals)"]
  WAL --> UP["Chunked Upload (Idempotent)"]
  UP --> SRV["Worker: Verify, Simplify, Split & Mask"]
  SRV --> DB["PostgreSQL + PostGIS (raw_geom + masked_polyline)"]
  DB -->|"viewer != owner"| MASK["Return ONLY masked_polyline (200m / 500m / 1km)"]
  DB -->|"viewer == owner"| RAW["Return full owner route"]
```

---

## 6. Offline Synchronization Flow

```mermaid
sequenceDiagram
  actor U as Athlete
  participant App as Mobile App
  participant DB as SQLite (WAL)
  participant Q as Sync Queue
  participant Net as Connectivity
  participant API as Backend API
  participant W as Worker (BullMQ)

  U->>App: Finish & Save Workout (Offline)
  App->>DB: Atomic TX: save activity (client_activity_id)
  App->>Q: Enqueue job (state=PENDING, Idempotency-Key)
  App-->>U: Show in History ("Sync pending") + Notifications
  Net-->>Q: Network Restored
  Q->>Q: Mark state=UPLOADING
  Q->>API: POST /activities (or chunked upload + commit)
  alt Network drop / 5xx
    API-->>Q: Timeout / 5xx
    Q->>Q: Backoff timer -> state=PENDING
  else Already committed (replay)
    API-->>Q: 200 OK (existing server record)
    Q->>DB: Mark SYNCED, update canonical summary
  else First valid commit
    API->>W: Write outbox_events -> enqueue activity-processing
    API-->>Q: 201 / 202 Accepted
    Q->>DB: Mark SYNCED, update status badge
    W->>W: Recompute splits, masking, PRs, goals, challenges, badges
  end
```

---

## 7. Authentication Flow (Email, Google & Apple OAuth)

```mermaid
sequenceDiagram
  actor U as User
  participant App as Mobile App
  participant SEC as SecureStore
  participant OA as Google / Apple SDK
  participant API as Backend Auth Module
  participant DB as PostgreSQL

  alt Email + Password Login
    U->>App: Enter email & password
    App->>API: POST /auth/login
    API->>DB: Verify Argon2id hash & status
  else Google / Apple OAuth
    U->>App: Tap Continue with Google / Apple
    App->>OA: Request native ID token (+ nonce for Apple)
    OA-->>App: Provider ID token
    App->>API: POST /auth/oauth/google or /apple
    API->>API: Verify token signature via provider JWKS
    API->>DB: Match auth_identities (or safe account-link prompt)
  end

  API->>DB: Create hashed refresh_sessions record
  API-->>App: Short-lived JWT Access Token + Rotating Refresh Token
  App->>SEC: Persist tokens in Keychain / Keystore
  App-->>U: Route to Onboarding (if new) or Home

  Note over App,API: Token Refresh Rotation
  App->>API: POST /auth/refresh
  API->>DB: Validate & rotate (replay revokes session family!)
  API-->>App: New Access + New Refresh Token
```

---

## 8. Activity Recording & Processing Lifecycle

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> CHOOSE_SPORT: Tap Record / Quick Start
  CHOOSE_SPORT --> INDOOR_DRAFT: Select Gym or Swimming (Zero GPS)
  CHOOSE_SPORT --> ACQUIRING_GPS: Select Run / Walk / Cycle / Hike

  ACQUIRING_GPS --> ACTIVE_GPS: Start Workout
  ACTIVE_GPS --> PAUSED_GPS: Tap Pause
  PAUSED_GPS --> ACTIVE_GPS: Tap Resume
  ACTIVE_GPS --> GPS_LOST: Signal Degraded / Timeout
  GPS_LOST --> ACTIVE_GPS: Signal Recovered
  GPS_LOST --> PAUSED_GPS: Tap Pause

  ACTIVE_GPS --> SUMMARY: Confirm / Hold Finish
  PAUSED_GPS --> SUMMARY: Confirm / Hold Finish
  GPS_LOST --> SUMMARY: Confirm / Hold Finish
  INDOOR_DRAFT --> SUMMARY: Complete Workout

  ACTIVE_GPS --> RECOVERY_PROMPT: App Killed / Crash
  RECOVERY_PROMPT --> ACTIVE_GPS: Resume Workout
  RECOVERY_PROMPT --> SUMMARY: Review & Save
  RECOVERY_PROMPT --> DISCARDED: Confirm Discard

  SUMMARY --> DISCARDED: Confirm Discard
  SUMMARY --> SAVED_LOCAL_PENDING: Save Activity (SQLite TX)
  SAVED_LOCAL_PENDING --> UPLOADING: Online
  UPLOADING --> SAVED_LOCAL_PENDING: Transient Error (Backoff)
  UPLOADING --> FAILED_LOCAL: Permanent 4xx Error
  FAILED_LOCAL --> UPLOADING: Manual Retry
  UPLOADING --> SERVER_PROCESSING: Committed (201/202)
  SERVER_PROCESSING --> READY: Verified & Masked
  SERVER_PROCESSING --> SOFT_FLAGGED: Advisory GPS Anomaly (No Auto-Ban)
  SOFT_FLAGGED --> READY: User Fixes Sport / Review Cleared
  READY --> [*]
  DISCARDED --> [*]
```

---

## 9. Deployment Architecture (Proposed `v1.0` Cloud Topology)

```mermaid
flowchart TB
  subgraph Users["End Users"]
    AND["Android App (Play Store)"]
    IOS["iOS App (App Store)"]
  end

  subgraph CI["CI/CD (GitHub Actions + EAS Build)"]
    GHA["Tests, Lint, Docker Build, Migrations"]
    EAS["EAS Build / Submit (AAB & IPA)"]
  end

  subgraph Cloud["Single Primary Region Cloud (e.g., PaaS or AWS)"]
    TLS["HTTPS Edge / Load Balancer"]
    API1["API Container (Stateless, Auto-scalable)"]
    WRK1["Worker Container (BullMQ Consumer)"]
    PG["Managed PostgreSQL + PostGIS (Daily Backups + PITR)"]
    RED["Managed Redis (Queues + Rate Limits)"]
    S3["S3-Compatible Object Storage + CDN"]
  end

  subgraph Obs["Observability & External"]
    SEN["Sentry (Mobile + Backend)"]
    EML["Email Service (DKIM/SPF)"]
  end

  AND & IOS --> TLS --> API1
  API1 --> PG & RED & S3
  WRK1 --> RED & PG & S3 & EML
  API1 & WRK1 & AND & IOS --> SEN
  GHA -.->|"Deploy"| API1 & WRK1
  EAS -.->|"Staged Rollout"| AND & IOS
```

---

## 10. `v1.0` Integration & Dependency Architecture

```mermaid
flowchart LR
  subgraph L0["Layer 0: Foundation"]
    AUTH["AUTH"]
    PRIV["PRIV (Masking + Policy)"]
    ONB["ONB (incl. Starter Goals)"]
    PROF["PROF (SI + Mass Units)"]
  end

  subgraph L1["Layer 1: Hybrid Engines & Offline"]
    SEL["SEL (Dual Router)"]
    GPS["Outdoor GPS (Run/Walk/Cycle/Hike)"]
    IND["Indoor Manual (Gym/Swim)"]
    SYNC["SQLite + Sync Queue"]
  end

  subgraph L2["Layer 2: Records & Core Views"]
    HIST["HIST (Merged Local+Remote)"]
    DET["DET (Full Splits + Static Charts)"]
    HOME["HOME"]
    GOAL["GOAL (Onboard + Dashboard)"]
    PR["PR (incl. Longest Swim)"]
    ANLY["ANLY (Basic Week/Month)"]
    ACH["ACH (Core Milestones)"]
  end

  subgraph L3["Layer 3: Social, Explore & Basic Challenges"]
    FRD["FRD"]
    SOC["SOC (3-Button Feed + Report/Block)"]
    EXP["EXPLORE (People + Curated Routes)"]
    CHAL["CHAL (Basic Challenges)"]
    NOTIF["NOTIF (Inbox + Sync Merge)"]
  end

  AUTH --> ONB --> PROF --> SEL
  PRIV --> GPS & DET & SOC & EXP & CHAL
  SEL --> GPS & IND --> SYNC --> HIST --> DET
  HIST --> HOME & GOAL & PR & ANLY & ACH
  ONB --> GOAL
  FRD --> SOC & EXP
  CHAL --> ACH
  SYNC & SOC & GOAL & CHAL --> NOTIF
```
