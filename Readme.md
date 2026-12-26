# LFT-STRAVA — LuminaryForge Tech

> **MOVE. TRACK. COMPETE. EVOLVE.**  
> Cross-platform fitness ecosystem supporting **Running**, **Walking**, **Cycling**, **Hiking** (Outdoor GPS Engine) and **Gym**, **Swimming** (Indoor Manual Engine).

**Current Phase:** Phase 4, Milestone 01 — *Project Foundation & Monorepo Setup* (no GPS tracking, authentication, feature screens, or production database schemas implemented yet).

---

## Repository Structure

```text
LFT-STRAVA/
├── apps/
│   ├── mobile/                # React Native + TypeScript + Expo Development Builds (CNG)
│   ├── api/                   # NestJS modular monolith REST API (v1, 15 module boundaries)
│   └── worker/                # Separate Redis + BullMQ background worker foundation
├── packages/
│   ├── shared/                # Shared domain constants, API/error contracts, SI utilities
│   └── config/                # Shared TypeScript configurations
├── infrastructure/
│   └── local/                 # Local Docker Compose for PostgreSQL+PostGIS & Redis
├── planning/                  # Product baseline, PRD, UI/UX audit & technical architecture
├── UI-desing/                 # 32 exported UI design PNG mockups (intact baseline)
└── .github/workflows/ci.yml   # Future CI verification workflow (typecheck, lint, test, build)
```

> *Note:* Empty legacy directories `backend/` and `mobile/` (present before Milestone 01) are unused and superseded by `apps/api` and `apps/mobile`.

---

## Prerequisites

- **Node.js:** `>= 22.12.0` (verified locally on `v24.14.0`)
- **pnpm:** `12.x` (`npm install -g pnpm` or Corepack)
- **Docker Desktop** *(required to run local PostgreSQL/PostGIS and Redis containers)*
- **Android Development Builds:** Android Studio / Android SDK + JDK 17 (`ANDROID_HOME` configured)
- **iOS Development Builds:** macOS with Xcode *(cannot compile natively on Windows; use EAS Build or macOS)*

---

## Quick Start

### 1. Install dependencies

```bash
pnpm install
```

### 2. Copy local environment files

```bash
cp infrastructure/local/.env.example infrastructure/local/.env
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
cp apps/mobile/.env.example apps/mobile/.env
```

### 3. Start local PostgreSQL (PostGIS) & Redis

```bash
pnpm infra:up
```

Verify health:

```bash
docker compose -f infrastructure/local/docker-compose.yml ps
```

### 4. Build shared package & start services

```bash
pnpm build:shared
pnpm dev:api       # http://localhost:3000/api/v1/health and /api/v1/ready
pnpm dev:worker    # http://localhost:3001/health and /ready
```

### 5. Run Mobile (Expo Development Build — NOT Expo Go)

```bash
pnpm dev:mobile
# Or generate native Android/iOS folders and build Android dev client:
pnpm --filter @lft-strava/mobile prebuild
pnpm --filter @lft-strava/mobile android
```

> **iOS Minimum Deployment Target (`Q-18` / `ADR-010`):** Not prematurely hardcoded in `apps/mobile/app.config.ts`. Resolve Live Activities (`iOS 16.1+`) compatibility & fallback behavior during platform compatibility verification before store release.

---

## Common Scripts

| Script | Description |
|---|---|
| `pnpm build` | Builds `@lft-strava/shared`, `@lft-strava/api`, and `@lft-strava/worker` |
| `pnpm typecheck` | Runs TypeScript checks across all workspace packages |
| `pnpm lint` | Runs ESLint across monorepo |
| `pnpm format:check` | Checks Prettier formatting |
| `pnpm test` | Runs unit tests for `shared`, `api`, and `worker` |
| `pnpm infra:up` / `infra:down` | Starts / stops local Docker Compose stack |
