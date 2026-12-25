# LFT-STRAVA — Final Approved Product Baseline

> **Product:** LFT-STRAVA  
> **Company:** LuminaryForge Tech (LFT)  
> **Tagline:** MOVE. TRACK. COMPETE. EVOLVE.  
> **Platforms:** Android & iOS (Cross-platform mobile)  
> **Brand Identity:** Obsidian Black (`#080B09`) + Athletic Green (`#39E66B`), Privacy-First, Offline-Capable  
> **Ratification Date:** 2026-12-25  
> **Status:** **APPROVED PRODUCT BASELINE — Ready for Technical Architecture Evaluation & UI Redesign Gate**  
> **Scope Notice:** Planning-only baseline. Zero application code, schemas, APIs, or dependencies have been created.

---

## 1. Purpose of This Document

This document consolidates the ratified **LFT-STRAVA** product scope, release boundaries, locked principles, and remaining unresolved technical decisions after completion of:
- **Phase 1:** UI/UX Design Audit (`6` docs, `32` PNG screens in `UI-desing/`)
- **Phase 2:** Product Requirements & Feature Specification (`7` docs)
- **Phase 2.5:** Product Validation & MVP Scope Review (`1` doc)
- **Phase 2.6:** Final Product Decision Ratification *(this baseline)*

Whenever an earlier planning document contains historical open wording, **this ratified baseline supersedes it.**

---

## 2. Ratified Product Owner Decisions (2026-12-25)

### 2.1 Ten Newly Ratified Decisions

| # | Decision Area | Approved Decision | Decision Ref |
|---:|---|---|---|
| 1 | **Fitness Goals** | Available **during onboarding AND through the dashboard** after onboarding. | `CONF-09` (`Q-02`) |
| 2 | **Authentication** | **Email authentication plus Google and Apple OAuth** (with parity across Login & Signup). | `CONF-10` (`Q-03`) |
| 3 | **Health Step Sync** | **`v1.1` (P1)** — `Apple Health` / `Health Connect` step sync deferred out of `v1.0`. | `CONF-11` (`Q-05`, `REC-08`) |
| 4 | **Challenges** | **Basic challenges in `v1.0` (P0)**; **advanced leaderboards & expanded challenge features in `v1.1` (P1)**. | `CONF-12` (`Q-06`) |
| 5 | **Route Masking** | **Default `500 m`, user-selectable `200 m`, `500 m`, or `1 km`** (enforced server-side). | `CONF-13` (`Q-11`, `REC-01`) |
| 6 | **Explore** | **People discovery and curated routes in `v1.0` (P0)**. | `CONF-14` (`Q-16`) |
| 7 | **External SDK / Cloud Stack** | **Evaluate during Technical Architecture** before selecting vendors/services. | `CONF-15` (`Q-13`) |
| 8 | **Advanced AI & Performance Intelligence** | **Beyond `v1.0`** — deterministic `Performance score` in `v1.1`; AI coaching & advanced insights in `Phase 2+`. | `CONF-16` (`REC-05`) |
| 9 | **Basic Analytics & Personal Records** | **Included in `v1.0` (P0)** — static labeled charts w/ axes & units (`v1.0`); interactive tooltips (`v1.1`); includes `Longest swim` PR. | `CONF-17` (`Q-15`) |
| 10 | **Hybrid MVP Activities** | **All six previously approved activities remain included** in `v1.0` via two logically separated engines. | `CONF-01`, `CONF-02` |

### 2.2 Prior Confirmed Foundational Decisions (`CONF-01`–`CONF-08`)
- **Hybrid MVP Dual Engines:** Outdoor GPS (`Running`, `Walking`, `Cycling`, `Hiking` w/ elevation) + Indoor Manual (`Gym`, `Swimming`), sharing a unified downstream record layer.
- **Platforms:** Cross-platform **Android** and **iOS** respecting native conventions.
- **Audience:** Everyone — Beginners (`New`), Fitness Enthusiasts (`Mid`), Competitive/Pro Athletes (`Pro`).
- **Brand:** Obsidian Black (`#080B09`) + Athletic Green (`#39E66B`), athletic, clean, modern.
- **Offline & Privacy-First:** Local-first recording, crash recovery, idempotent sync queue, server-side visibility & route masking from Day 1.
- **Fair Anti-Cheat:** **Never** automatically ban or penalize a user on a single GPS anomaly (filter/soft-review only).
- **Responsible AI:** Experimental scores/insights always display **`Experimental`** and *"Not a medical measure."*

### 2.3 Ratified Supporting Conventions
- **Authorization Model (`REC-04` refined):** **4 IAM Roles** (`guest`, `user`, `moderator`, `admin`) + non-privileged profile attribute `experience_level` (`new` / `mid` / `pro`).
- **Units (`REC-06`, `REC-07`):** Canonical SI internal storage (`meters`, `seconds`, `kg`); dynamic `km`/`mi` & `m`/`ft` display; independent Gym mass unit (`kg`/`lb`); preserve original Swim `pool_length_value`, `pool_length_unit`, and `lap_count`.
- **Workout Safety (`REC-02`):** In-app `Screen Lock` + confirm/hold-to-finish guard + destructive `Discard` confirmation.
- **Navigation Shell (`REC-03`):** Top App Bar (back + title + action), `Home` bell icon (`Notifications`), `Profile` gear icon (`Settings`), `Community` sub-tabs (`Feed`/`Friends`/`Challenges`), `Analytics` teaser on `Home`, 5-slot bottom nav (`Home`, `Explore`, `Record`, `Community`, `Profile`).
- **Rules & Governance:** Email verification soft-gate (`Q-04`), post-join challenge credit (`Q-07`), recompute badges on delete w/ modal warning (`Q-08`), `Performance score` minimum baseline `≥ 5` outdoor activities over `≥ 14` days (`Q-09`), founder/internal beta moderation w/ 24h target (`Q-14`), Data Export (`JSON`/`CSV`/`GPX`) in `v1.1` (`REC-10`).

---

## 3. Approved Release Boundaries

### `v1.0` — Core Hybrid MVP Launch (P0)
- **Auth & Account Management:** Email/password + **Google & Apple OAuth**, Forgot/Reset password, Change password, soft email verification, session refresh, logout w/ unsynced-data warning, in-app **Delete Account**, Terms & Privacy Policy.
- **Onboarding & Profile:** Fixed-contrast `Splash`, `Welcome`, `Fitness profile`, **initial `Fitness goals` setup**, `Permissions` primer + Location-denied recovery, `Profile`, `Edit profile` (w/ avatar monogram fallback), `Settings` (`km`/`mi`, `kg`/`lb`, `Reduce motion`, gear icon).
- **Home & Navigation:** Aggregated `Home` dashboard across all 6 sports, Day-1 empty state, bell icon → unified `Notifications` inbox (with local offline `Sync pending` merge).
- **Activity Selection & Dual Engines:**
  - **Outdoor GPS Engine:** **Running**, **Walking**, **Cycling**, **Hiking** (elevation) — background tracking, screen lock, `GPS signal lost` recovery, crash-resilient local log, offline save & idempotent retry queue, confirm finish/discard, summary.
  - **Indoor Manual Engine:** **Gym** (exercises, sets, reps, weights, rest timer, duration, edit/delete) & **Swimming** (pool length, laps, auto distance, pace `/100 m`, live timer or quick manual log, edit/delete) — 100% offline, zero GPS.
- **History, Details, Analytics, Goals, PRs & Achievements:** Unified `Activity History` list (merged synced + `pending`/`failed`), sport-specific `Activity Details` (full splits, static labeled charts w/ axes & units, edit/delete/privacy), **Basic `Analytics`** (`Week`/`Month` KPIs & static charts), **Core `Personal Records`** (incl. `Longest swim`), **`Goals`** (onboarding + dashboard CRUD), core milestone `Achievements`.
- **Social, Basic Challenges & Explore:**
  - `Community` feed (3 separate interactive buttons: `Like`, `Comment`, `Share`), `Comments and reactions` (`Like`/`Fire`/`Clap`), `Friends` (search, follow/following, private-profile approval), `Report` & `Block` moderation.
  - **Basic `Challenges`** (catalog, join/leave, progress w/ units, eligible-sport rules, basic standings w/ `You` highlight & privacy opt-out).
  - **`Explore`:** **People discovery and curated routes**.
- **Privacy & Security:** Server-side `Activity visibility` (`Everyone`, `Followers only` default, `Only me`), **`Hide route start and end`** (**default `500 m`, selectable `200 m / 500 m / 1 km`**), `Show on leaderboards`, `Public profile`, EXIF stripping, fair GPS anomaly filtering.

### `v1.1` — Fast-Follow Enhancements (P1)
- **Health Step Synchronization:** `Apple Health` / `Health Connect` read-only step sync, deduplication, `Daily steps` dashboard card & goal.
- **Advanced Leaderboards & Expanded Challenges:** `Friends` vs. `All` leaderboard scopes, podium/filter views, expanded challenge filters (`Active`/`Joined`/`Upcoming`/`Completed`), rules modal, daily pace chart & needed/day math.
- **Advanced Analytics & Interactive Charts:** Interactive tap-tooltip/zoom charts, sport filters, Gym volume trends, share-card preview.
- **Performance Score (`Experimental`):** Deterministic, explainable rule-based `Performance score` (with *"Not a medical measure."* disclaimer & baseline gate) + `"How is this calculated?"` sheet.
- **Platform Polish:** Remote push notifications (FCM/APNs), `Mark all read`, Data Export (`JSON`/`CSV`/`GPX`), Public/Friend Profile screen, auto-pause & audio lap cues, Gym templates & Swim stroke tags.

### `Phase 2+` — Future Ecosystem (P2 / P3)
- **AI Coaching & Advanced Training Insights** (validated, opt-in adaptive plans, multi-sport load balance, conversational coach)
- **Wearable Integrations:** BLE HR/cadence sensor pairing, third-party watch clouds (`Garmin`, `Polar`, `Coros`, `Fitbit`, `Apple Watch` / `Wear OS`), auto-rep / auto-lap detection, open-water GPS swim
- **Advanced GPS Intelligence & Route Navigation:** Turn-by-turn voice navigation, offline downloadable map tiles, route-following overlay, live safety beacon, group live tracking
- **Ecosystem Expansion:** `Year` analytics, gear tracking, private/team challenges, clubs/events, monetization

---

## 4. Remaining Unresolved Technical & Pre-Launch Decisions

| ID | Topic | Status | Notes / Required Action |
|---|---|---|---|
| **`Q-18`** | **Minimum iOS Deployment Target** *(Do NOT finalize arbitrarily)* | **Open — Technical Evaluation Required** | Compare **`iOS 15.0+`** (broader reach, standard Background Location fallback without Live Activities) vs. **`iOS 16.1+`** (native Live Activities & Dynamic Island across all supported devices). Document fallback UX explicitly before coding. |
| **`Q-13`** | **External SDK & Cloud Stack** | **Open — Technical Architecture Phase** | Evaluate Map SDK (offline dark tiles), Charting library, Push stack, Auth/Backend/DB, Storage/CDN, and Crash Reporting against cost, React Native/Expo fit, privacy, and latency. |
| **`Q-10`** | **Account Deletion Grace Period** | **Pending Legal Check** | Confirm `30-day` purge window vs. immediate purge against Apple/Google store guidance and regional laws (GDPR/DPDP). |
| **`Q-12`** | **Font Licensing & Glyph QA** | **Pending UI Redesign QA** | Verify *Barlow Condensed ExtraBold Italic* + *Inter* (SIL OFL) glyphs and `tabular-nums` alignment during UI refinement. |
| **`Q-17`** | **Copy Locale & Minimum Age Policy** | **Open — Pre-Launch / Legal** | Lock `en-GB` (`kilometres`) vs. `en-US` copy standard and minimum age (`13+` / `16+`) prior to App Store submission. |
| **`Q-01`** | **Design Folder Name (`UI-desing/`)** | **Open — Non-blocking Housekeeping** | Keep untouched during planning; optionally rename to `ui-design/` once during asset handoff. |

---

## 5. Pre-Development Design Gate (Before Writing App Code)

1. Fix `Splash.png` tagline contrast (`~1.6:1` → `≥ 4.5:1`) and `Achievements.png` bottom-edge crop artifact.
2. Design missing `v1.0` screens & states:
   - Top App Bar (back/close/actions), unified vector icon set, native Switch toggles, `Home` bell + `Profile` gear + `Community` sub-tabs
   - `Gym Logger` & `Swimming Logger` (zero GPS)
   - `Activity History` list (merged synced + `pending`/`failed`)
   - `Forgot/Reset Password`, `Change Password`, `Delete Account`, Google/Apple buttons on `Create account.png`
   - `Activity feed.png` 3 separate buttons, `Explore` people/curated route cards, `Privacy` masking radius picker (`200 m / 500 m / 1 km`)
   - Confirmation modals (`Finish`, `Discard`, `Delete`, `Log out` w/ unsynced check) & states (loading, empty, error, offline, Location denied/approximate, background tracking)

---

## 6. Complete Planning Document Index (`15` Files)

| Phase | Document | Role |
|---|---|---|
| Audit (P1) | [UI_UX_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_AUDIT.md) | Overall design audit |
| Audit (P1) | [SCREEN_INVENTORY.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_INVENTORY.md) | 32-PNG inventory (`UI-desing/`) |
| Audit (P1) | [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md) | Colors, typography, spacing, components |
| Audit (P1) | [USER_FLOWS.md](file:///d:/WORK/LFT-STRAVA/planning/USER_FLOWS.md) | Navigation & 11 user journeys |
| Audit (P1) | [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md) | P0–P3 gap ledger (36 gaps) |
| Audit (P1) | [SCREEN_TECHNICAL_MAPPING.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_TECHNICAL_MAPPING.md) | Screen-to-technical planning map |
| PRD (P2) | [PRODUCT_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_REQUIREMENTS.md) | Vision, objectives, personas, roles |
| PRD (P2) | [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md) | 20 modules, `FR-*` IDs, 32-screen mapping |
| PRD (P2) | [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md) | P0/P1/P2/P3 & release boundaries |
| PRD (P2) | [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md) | All 6 Hybrid MVP activity specs |
| PRD (P2) | [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md) | 12 NFRs, Privacy/Security/Anti-Cheat, 4 IAM roles |
| PRD (P2) | [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md) | Testable Given/When/Then criteria |
| PRD (P2) | [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md) | Full decision & question history |
| Review (P2.5) | [PRODUCT_VALIDATION_REPORT.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_VALIDATION_REPORT.md) | Consistency audit & ratification log |
| **Baseline (P2.6)** | **[FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)** | **Consolidated approved product baseline** |
