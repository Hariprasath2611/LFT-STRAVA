# LFT-STRAVA — Product Validation & MVP Scope Review

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Tagline:** MOVE. TRACK. COMPETE. EVOLVE.  
> **Review Role:** Senior Product Architect & Technical Product Manager  
> **Reviewed Baseline:** 6 UI/UX Audit documents + 7 PRD documents (`13` Markdown files total) + `32` PNG mockups in `UI-desing/`  
> **Review Date:** 2026-12-25  
> **Document Status:** **Ratified by Product Owner (2026-12-25)** — *Historical findings preserved below; see [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md) for the consolidated baseline.*  
> **Strict Rules Applied:** Historical validation findings preserved · All 6 Hybrid MVP activities preserved · iOS minimum deployment target intentionally kept open for technical evaluation · Zero application code written.

---

## Executive Summary

Overall, the **LFT-STRAVA** planning suite (`13` documents, `104` `FR-*` IDs, `47` `NFR-*` IDs, `47` `AC-*` IDs, `36` cataloged UI/UX gaps, `8` confirmed decisions, `10` recommended decisions, and `15` open questions) is **exceptionally coherent, traceability-rich, and grounded in real design inspection**. All `32/32` PNG screens in `UI-desing/` are accounted for across inventory, feature mapping, and technical mapping with **zero broken internal document links**.

However, **this validation audit uncovered 11 concrete cross-document inconsistencies and scope risks** that should be resolved *before* technical architecture begins:

1. **MVP Scope Bloat Risk (High):** Although framed as a focused Hybrid MVP, the current `P0` column pulls in **19 of 20 modules** (including full social feed/comments/private follow requests, Challenges/Leaderboards, HealthKit/Health Connect sync, PRs, Goals CRUD, and Achievements). Splitting `v1.0 Core Launch` from `v1.1 Fast-Follow` — while keeping **all 6 confirmed Hybrid MVP activities** — will dramatically reduce launch risk.
2. **Missing Module for Bottom-Nav Tab #2 — `Explore / Routes` (High):** `Explore.png` occupies Slot #2 of the bottom navigation bar, yet **no `Explore / Routes` module exists** in the 20-module PRD list, and `Explore` is omitted from both the *Included* and *Excluded* MVP lists in `MVP_SCOPE.md`.
3. **iOS Version vs. Live Activity Conflict (High):** `REC-09` & `NFR-PLAT-01` propose **`iOS 15+`**, while tracking requirements reference **iOS Live Activity / Dynamic Island**, which requires **`iOS 16.1+`**.
4. **Multiple P0/P1 & Open-Question Contradictions (Medium–High):** `Health Step Sync` (P0 vs. P1 vs. `Q-05`), `Challenges` & `Suggested challenge` (P0 vs. P1 vs. `Q-06`), `Activity details` charts (`AC-DET-01` = `[P0]` vs. `MVP_SCOPE.md` = `P1`), `Longest swim` PR (`MVP_SCOPE.md` = P0 vs. `Q-15` = open), and `500 m` masking radius (`AC-PRIV-01/02` hardcoded vs. `Q-11` = open).
5. **Personas vs. Authorization Roles Blurring (Medium):** `Registered User (New)`, `Fitness Enthusiast (Mid)`, and `Athlete (Pro)` are **experience tiers**, not IAM authorization roles; separating them cleanly prevents unnecessary RBAC complexity in architecture.
6. **Missing Policy Items & AC Gaps (Medium):** Age-gating/minimum-age policy (for GPS & UGC), data retention periods, unit-spelling standard (British `kilometres` vs. US), and explicit `AC-*` coverage for `Explore`, `Friends` block/search, `Edit profile` avatar/email re-verification, `Settings` unit conversions, and `Short-workout` warning.

**Readiness Verdict:** **CONDITIONAL PASS — Ready for Technical Architecture *after* Product Owner resolves the P0 decision gates listed in Section 9 (estimated 1 short review session).**

---

## Validation Method & Automated Checks Performed

Read-only verification checks executed across all `13` files in `planning/` and `UI-desing/` (no files altered):

| Check | Result | Evidence |
|---|---|---|
| Total Markdown planning docs | **13 / 13 present** | 6 Phase 1 Audit + 7 Phase 2 PRD |
| Internal `file:///` cross-document links | **0 broken links** | Regex audit across all 13 `.md` files |
| `UI-desing/` PNG count vs. docs | **32 / 32 mapped** | 0 missing in `SCREEN_INVENTORY.md`, `FEATURE_SPECIFICATION.md`, `SCREEN_TECHNICAL_MAPPING.md` |
| Unique requirement & decision IDs | Verified | `8` `CONF`, `10` `REC`, `15` `Q`, `104` `FR`, `47` `NFR`, `47` `AC` |
| UI/UX gap ledger counts | **Matches summary** | `C=9`, `H=13`, `M=10`, `L=4` (total `36`) |
| Confirmed Hybrid MVP integrity | **Verified** | Running, Walking, Cycling, Hiking (GPS) + Gym, Swimming (Manual) present in every PRD doc |
| Prior docs / design assets modified | **None** | Verified via `git diff` / `git status` |

---

## 1. Documentation Consistency Review

### 1.1 Confirmed Consistent Elements *(Facts)*
- **Brand identity & palette:** `#080B09` Obsidian Black, `#39E66B` Athletic Green, `#151C17` cards, `#28332B` borders, `#FFB547` experimental accent, tagline *"MOVE. TRACK. COMPETE. EVOLVE."* match verbatim across audit, design spec, and PRD.
- **Hybrid MVP scope:** All 7 PRD documents consistently describe 4 Outdoor GPS activities (`Running`, `Walking`, `Cycling`, `Hiking`) and 2 Indoor Manual activities (`Gym`, `Swimming`) using two logically separated tracking engines.
- **Offline & privacy-first posture:** `Notifications.png` (*"Sync pending"*), `Privacy.png` (*"Hide route start and end"*), and all PRD/NFR/AC docs consistently mandate local-first saving, idempotent sync, and server-side coordinate masking.
- **Ethical AI & anti-cheat rules:** Every document consistently states **`Experimental` + *"Not a medical measure."*** and **never auto-penalize users on a single GPS anomaly**.
- **UI/UX baseline separation:** `FEATURE_SPECIFICATION.md` cleanly keeps the `32` approved screens separate from the missing/proposed screens flagged in `UI_UX_GAP_ANALYSIS.md`.

### 1.2 Inconsistencies & Gaps Found Across Documents

| # | Severity | Issue Type | Documents / IDs in Conflict | Exact Finding | Recommended Resolution |
|---|---|---|---|---|---|
| **IC-01** | **High** | Missing Module & Scope Omission | `SCREEN_INVENTORY.md` (`Explore.png`) vs. `PRODUCT_REQUIREMENTS.md` §6.2 & `MVP_SCOPE.md` | `Explore.png` is **bottom-nav Tab #2**, yet **no `Explore / Routes` module** exists among the 20 PRD modules (folded under `SOC`/`ACT-OUT` in mapping). `Explore` is also missing from both *Included* and *Excluded* MVP lists in `MVP_SCOPE.md`. | Add explicit scope decision for `Explore` in v1.0 (e.g., *minimal People + Curated/Public Route Discovery placeholder or P1 full map search*) without dropping it silently. |
| **IC-02** | **High** | Platform Version Conflict | `NON_FUNCTIONAL_REQUIREMENTS.md` (`NFR-PLAT-01`) & `PRODUCT_DECISIONS.md` (`REC-09`) vs. `ACTIVITY_REQUIREMENTS.md`, `MVP_SCOPE.md`, `FEATURE_SPECIFICATION.md` | `iOS 15+` is proposed, but **iOS Live Activity / Dynamic Island** requires **`iOS 16.1+`**. | Keep `iOS 15+` baseline with **graceful fallback**: Background Location mode on iOS 15.0–16.0; Live Activity on `iOS 16.1+`. |
| **IC-03** | **High** | Priority Contradiction | `MVP_SCOPE.md` (`HOME` & `GOAL` vs. `DEV`) & `PRODUCT_ACCEPTANCE_CRITERIA.md` (`AC-DEV-01`) vs. `PRODUCT_DECISIONS.md` (`Q-05`) | `Health step sync` (`DEV`) is listed in **P0** (*"(or clean P1)"*), `AC-DEV-01` says `[P0/P1]`, while `Daily steps card` (`HOME`) and `Daily steps goal` (`GOAL`) are **P1**. | Align all three rows to the same target (`P0` or `P1` — owner decides via `Q-05`). |
| **IC-04** | **High** | Priority / Open-Q Conflict | `MVP_SCOPE.md` (`HOME`, `CHAL`) vs. `PRODUCT_DECISIONS.md` (`Q-06`) | `CHAL` basic flow is in **P0**, `Suggested challenge` card on `Home` is in **P1**, yet `Q-06` asks whether Challenges belongs in P0 or P1. | Resolve `Q-06` explicitly so `HOME`, `CHAL`, `AC-CHAL-*`, and `MVP_SCOPE.md` align. |
| **IC-05** | **Medium** | Priority Conflict | `PRODUCT_ACCEPTANCE_CRITERIA.md` (`AC-DET-01 [P0]`) vs. `MVP_SCOPE.md` (`DET` `P1`) | `AC-DET-01` requires *"charts with units/axes"* as **`[P0]`**, while `MVP_SCOPE.md` assigns *"Interactive pace/elevation charts w/ axes & tooltips"* to **`P1`**. | Clarify: **P0** = simple static charts *with* labeled units/axes (never blank/unlabeled); **P1** = interactive zoom/tap tooltips. |
| **IC-06** | **Medium** | Hardcoded Unapproved Value | `PRODUCT_ACCEPTANCE_CRITERIA.md` (`AC-PRIV-01`, `AC-PRIV-02`) vs. `PRODUCT_DECISIONS.md` (`REC-01`, `Q-11`) | `AC-PRIV-01/02` hardcode **`500 m`**, even though `Q-11` leaves default masking radius open (`500 m` vs. `200 m` vs. configurable). | Parameterize `AC-PRIV-01/02` as *"`R` (owner-approved masking radius)"* until `Q-11` is decided. |
| **IC-07** | **Medium** | Open-Q vs. P0 Conflict | `MVP_SCOPE.md` (`PR` `P0`) vs. `PRODUCT_DECISIONS.md` (`Q-15`) | `MVP_SCOPE.md` marks `longest swim` PR as **P0**, while `Q-15` asks whether `Longest swim` (`1.2 km`) is P0. | Owner confirms `Q-15`; update `MVP_SCOPE.md` accordingly in next revision. |
| **IC-08** | **Medium** | Numeric Target Mismatch | `PRODUCT_REQUIREMENTS.md` (`OBJ-01`) vs. `NON_FUNCTIONAL_REQUIREMENTS.md` (`NFR-REL-01`) | `OBJ-01` targets **`≥ 99.5%`** outdoor sessions completing without crash/loss; `NFR-REL-01` targets **`≥ 99.8%`** crash-free during active recording (`99.5%` overall). | Both are reasonable, just label `OBJ-01` as end-to-end launch KPI and `NFR-REL-01` as stricter engineering target. |
| **IC-09** | **Medium** | Feature-Flag Clarity | `MVP_SCOPE.md` (`AI`) vs. `FEATURE_SPECIFICATION.md` (`Performance intelligence.png`) | `MVP_SCOPE.md` marks `Experimental` disclaimer P0 *"only if `Performance` screen ships in MVP"*, leaving ambiguous whether the screen is hidden or shown in v1.0. | Explicitly confirm: **hide `Performance intelligence.png` behind feature flag in v1.0** (ship in v1.1 with deterministic rule-based score). |
| **IC-10** | **Low** | Missing AC Coverage | `PRODUCT_ACCEPTANCE_CRITERIA.md` vs. `FEATURE_SPECIFICATION.md` | No explicit `AC-*` yet for: `Explore`, `Friends` search & block/unblock, `Edit profile` avatar upload / email re-verification, `Settings` `km`/`mi` & `kg`/`lb` conversions, `Notifications` `Mark all read`, and `< 50 m` short-workout warning. | Add those `AC-*` cases during pre-QA test-plan authoring once scope freezes. |
| **IC-11** | **Low** | Policy & Copy Gaps | `NON_FUNCTIONAL_REQUIREMENTS.md` & `DESIGN_SYSTEM_SPEC.md` | (1) No explicit **minimum age / minor safety policy** (important for GPS sharing & social UGC). (2) No explicit **data retention schedule** for logs/backups/deleted comments. (3) Spelling mix (`kilometres` in UI PNGs vs. `km` shorthand in PRD). | Add Legal/Age-Gating + Retention policy before App Store submission, and pick `en-GB` (`kilometres`) or `en-US` (`kilometers`) copy standard. |

---

## 2. 20-Module Review & Hybrid MVP Validation

### 2.1 Hybrid MVP Activity Scope Validation *(Unchanged — Confirmed `CONF-01`, `CONF-02`)*

All **6 confirmed Hybrid MVP activities** remain intact and properly separated into two tracking engines:

| Engine | Confirmed MVP Activities | Architectural Soundness | Key Validation Finding |
|---|---|---|---|
| **Outdoor GPS Engine** | `Running`, `Walking`, `Cycling`, `Hiking` (with elevation) | **Sound** — shares location acquisition, pause/resume, recovery, foreground service, offline WAL, and server-side route masking. | Add explicit **`iOS 15.0–16.0` fallback** (no Live Activity) alongside `iOS 16.1+` Live Activity. Ensure phone-altitude smoothing is specified for `Hiking` so raw GPS noise doesn't inflate elevation gain. |
| **Indoor Manual Engine** | `Gym` (sets/reps/weights), `Swimming` (pool length/laps/distance) | **Sound** — completely decouples zero-GPS manual entry from location permissions, minimizing failure modes and battery usage. | Both screens (`Gym Logger`, `Swimming Logger`) are **missing from `UI-desing/`** and must be designed before mobile development starts. Keep `kg`/`lb` mass units independent of `km`/`mi` distance units (`REC-07`). |

### 2.2 Quick Audit of All 20 Product Modules (+ Missing `Explore` Module)

| # | Module | PRD Coverage Quality | Current `MVP_SCOPE` Weight | Validation Note |
|---:|---|---|---|---|
| 1 | `AUTH` — Authentication & Identity | Complete | Heavy P0 | Essential; `Delete Account` & `Forgot/Change Password` are mandatory. |
| 2 | `ONB` — User Onboarding | Complete | Medium P0 | Fix `Splash.png` contrast & resolve `Fitness goals.png` placement (`Q-02`). |
| 3 | `PROF` — Fitness Profile | Complete | Light P0 | Solid; ensure `Settings` gear icon is added on `Profile.png`. |
| 4 | `HOME` — Home Dashboard | Complete | Medium P0 | Must aggregate all 6 sports cleanly; resolve `Daily steps` & `Suggested challenge` P0/P1 mismatch. |
| 5 | `SEL` — Activity Selection | Complete | Light P0 | Strong dual-engine router; zero GPS prompt for `Gym`/`Swimming`. |
| 6 | `ACT-OUT` — Outdoor GPS Tracking | Complete | **Very Heavy P0** | Core moat — **never cut reliability, offline save, crash recovery, or finish safety**. |
| 7 | `ACT-IN` — Indoor Workout Tracking | Complete | Medium–Heavy P0 | Core Hybrid MVP differentiator; keep MVP Gym/Swim strictly manual. |
| 8 | `HIST` — Activity History | Complete | Light–Medium P0 | Missing screen in `UI-desing/`; mandatory to make saved workouts accessible. |
| 9 | `DET` — Activity Details | Complete | Medium P0 | Clarify static labeled charts (P0) vs. interactive tooltip charts (P1) (`IC-05`). |
| 10 | `ANLY` — Performance Analytics | Complete | Light P0 / Rich P1 | Good split; ensure `"Workouts"`/`"Activities"` replaces run-only `"Runs"`. |
| 11 | `PR` — Personal Records | Complete | Medium P0 | **Candidate trim:** auto-detect Running/Longest PRs in v1.0; confirm `Longest swim` (`Q-15`). |
| 12 | `GOAL` — Goals & Progress | Complete | Medium P0 | Basic Goals CRUD is manageable; keep `Daily steps` synced w/ `DEV` decision (`Q-05`). |
| 13 | `SOC` — Community & Social Feed | Complete | **Heavy P0** | Split the 3 action buttons (`C-02`) + Report/Block (App Store mandate). *Candidate for lean v1.0 slicing.* |
| 14 | `FRD` — Friends & Following | Complete | **Medium–Heavy P0** | Search + basic follow works; `Private profile` approval queue adds extra states/notifications. |
| 15 | `CHAL` — Challenges & Leaderboards | Complete | **Heavy P0** | **Biggest non-core scope risk** — requires eligibility rules, rollups, anti-cheat review queue, and privacy filtering (`Q-06`). |
| 16 | `ACH` — Achievements & Rewards | Complete | Light–Medium P0 | Simple milestone badges are low-risk; **defer** streak-timezone edge logic if tight. |
| 17 | `NOTIF` — Notifications | Complete | Medium P0 | Local `Sync pending` inbox merge is vital; **push infra (FCM/APNs)** can safely sit in `P1` if needed. |
| 18 | `DEV` — Connected Devices | Complete | Ambiguous (`P0`/`P1`) | **Resolve `Q-05`!** HealthKit/Health Connect deduplication adds native QA overhead. |
| 19 | `PRIV` — Privacy & Security | Complete | Essential P0 | Non-negotiable launch requirement (masking, visibility, Terms/Privacy, Delete Account). |
| 20 | `AI` — AI Fitness Intelligence | Complete | Safely Deferred (`P1`–`P3`) | **Well disciplined.** Keep `Performance intelligence.png` behind feature flag in v1.0 (`IC-09`). |
| **+** | **`Explore / Routes` *(Gap!)*** | **Missing Module** | **Unspecified** | **Flagged (`IC-01`):** Exists as Bottom-Nav Tab #2 (`Explore.png`), yet has no PRD module ID or MVP boundary. Needs explicit owner choice before architecture. |

---

## 3. MVP Feasibility & Scope-Bloat Assessment

### 3.1 Honest Feasibility Critique of Current `P0`
**Current `P0` is NOT a lean MVP — it resembles a full v1.5 consumer launch.** Because the confirmed **Hybrid MVP** already commits engineering to *two* tracking engines (plus offline SQLite/sync, crash recovery, background location on both OSes, and server-side route privacy masking), layering full social graphs, private follow approvals, challenges, leaderboards, anti-cheat moderation, achievements, HealthKit/Health Connect, and multi-sport PRs all into **one simultaneous v1.0 release** creates serious schedule, QA, and defect risk.

> **Note:** All trims suggested below are **RECOMMENDATIONS ONLY** — no confirmed decision is modified and **all 6 Hybrid MVP activities remain in v1.0.**

### 3.2 Features Making MVP Unnecessarily Large *(Recommended Candidates to Shift from `P0` → `P1`)*

| Feature Currently in `P0` | Why It Inflates MVP | Recommended Target | Risk If Deferred to `v1.1` |
|---|---|---|---|
| **1. `CHAL` — Full Challenges & Leaderboards** (`join/leave`, eligibility filters, podium anti-cheat review, tie-breaking, privacy opt-out rankings) | Adds server rollup jobs, moderator review tooling, anti-cheat state machine, and retroactive-credit edge cases (`Q-07`). | **`v1.1` Fast-Follow** *(keep `Home` clean without unfinished challenge tab)* | **Low** — users still track workouts, hit personal goals, and share with friends in v1.0. *(Requires owner approval via `Q-06`.)* |
| **2. `DEV` — Apple Health / Health Connect Step Sync** | Requires two distinct native SDK integrations, permission revocations, older-Android Health Connect installs, and **deduplication logic**. | **`v1.1` Fast-Follow** *(hide `Daily steps` until enabled)* | **Low–Medium** — slightly reduces beginner hook on Day 1, saves 1–2+ weeks of native QA. *(Requires owner approval via `Q-05`.)* |
| **3. `FRD` — Full Private-Account Follow-Request Workflow** (`Requested` state, approve/reject queue) | Multiplies authz checks, notification types, and profile UI states. *Simpler v1.0 alternative:* allow `Only me` / `Followers only` with manual-public toggle, OR defer full follow-approval UX slightly if social starts light. | **Option A:** Keep simple in `v1.0` if social ships in `v1.0` · **Option B:** Defer full social feed+friends to `v1.1` | Only pick **Option B** if launching v1.0 as *Personal Tracker First*. |
| **4. `DET` — Rich Interactive Charts** | Building zoomable/tooltip native charts across 4 sports slows delivery. | **`v1.0`:** Simple labeled static bar charts (`units + axes`) · **`v1.1`:** Interactive tooltips/zoom | **Zero** — aligns `AC-DET-01` and `MVP_SCOPE.md` (`IC-05`). |
| **5. `ACH` — Multi-Sport Streak / Finisher Badges** | Challenge finisher badges depend on `CHAL`; streak badges require timezone-safe retroactive recomputation on delete (`Q-08`). | **`v1.0`:** Basic milestone counts (`First workout`, `First 5 km`, `100 km total`) · **`v1.1`:** Finisher & streak badges | **Very Low** — keeps celebration reward without fragile edge logic. |
| **6. `AUTH` — Custom Google + Apple OAuth on Day 1 (if team is small)** | Adds Apple Developer/Google Cloud setup, token linking, and iOS HIG parity rules. | **Keep in `v1.0`** if social login is desired *(required: if Google ships on iOS, Apple **must** ship on iOS)*; otherwise Email+Password only for internal alpha. | Deferring *both* OAuth providers temporarily is acceptable only for closed alpha. |
| **7. `Explore` Tab (Unscoped Tab #2)** | Full geospatial nearby-route search/creation engine is a **major** backend + map-tiles feature. | **`v1.0`:** Minimal **People Search + Read-Only Curated Sample Routes** (or static `"Routes coming soon"` state if owner prefers) · **`v1.1`:** Live nearby route discovery & Route Detail | Prevents a massive hidden scope creep item (`IC-01`). |
| **8. `NOTIF` — Remote Push Delivery (FCM/APNs)** | `MVP_SCOPE` already placed push delivery in `P1`, while in-app inbox + `Sync pending` is `P0`. **Keep that split!** | Confirm **P0 = In-app inbox + local `Sync pending`**, **P1 = Remote Push** | **Low** — keeps core offline sync visible immediately. |

### 3.3 Non-Negotiable `v1.0` Core *(Do NOT Cut)*
Even in the leanest release, these items **must stay P0**:
1. All **6 Hybrid MVP activities** via **dual engines** (`Running`, `Walking`, `Cycling`, `Hiking` + `Gym`, `Swimming`).
2. **Offline-first recording, crash recovery, idempotent sync queue, and `Sync pending` visibility.**
3. **Workout safety:** `Screen Lock`, `Finish` confirmation/hold, and `Discard` confirmation.
4. **Navigation chrome & gap fixes:** Back buttons, `Settings` gear icon, `Notifications` bell icon, fixed `Splash.png` contrast, fixed `Achievements.png` crop, separated `Activity feed` buttons *(if Feed ships in v1.0)*.
5. **Privacy & store compliance:** Server-side visibility enforcement, start/end route masking, in-app `Delete Account`, `Terms & Privacy Policy`, `Report` & `Block` *(mandatory whenever any UGC/social ships)*.

---

## 4. User Roles, Personas & Authorization Review

### 4.1 Critical Architectural Clarification
The existing PRD lists 6 roles in `PRODUCT_REQUIREMENTS.md` §7 and `NON_FUNCTIONAL_REQUIREMENTS.md` §3 (`Guest`, `Registered User`, `Fitness Enthusiast`, `Athlete`, `Community Moderator`, `Platform Administrator`). While functionally harmless because the PRD already notes the three athlete tiers share identical security boundaries, **combining UX personas/tiers with IAM authorization roles in the same table creates avoidable confusion for backend architecture.**

**Recommended Separation (Three Clean Concepts):**

| Concept | Purpose | Values | Stored / Enforced As |
|---|---|---|---|
| **1. UX Personas** *(Design & Product)* | Human archetypes guiding UX, copy, and testing | `Ananya` (Beginner), `Hari` (Multi-Sport), `Priya` (Competitive), `Karthik` (Privacy Explorer) | Documentation only — **never** stored in backend auth |
| **2. Profile Experience Tier** *(Personalization)* | Reflects `Fitness profile.png` selector (`Level: New / Mid / Pro`) | `new` (`Registered User` label), `mid` (`Fitness Enthusiast`), `pro` (`Athlete`) | Editable **user profile attribute** (affects UX hints/widgets only, **zero** security privilege) |
| **3. Authorization Roles (IAM)** *(Security)* | Controls who can access/mutate APIs and internal tools | **`guest`** (unauthenticated) · **`user`** (standard account) · **`moderator`** (UGC & flagged-entry triage) · **`admin`** (catalog, config, appeals, account lifecycle) | Server-enforced **RBAC / JWT claim** + ownership & privacy-policy checks |

### 4.2 Why This Distinction Matters
- Prevents developers from building redundant RBAC checks for `Fitness Enthusiast` vs. `Athlete`.
- Prevents privilege escalation if a user changes their profile experience level from `New` to `Pro` inside `Fitness profile` / `Edit profile`.
- Keeps **resource-level authorization** (`owner` vs. `approved follower` vs. `blocked` vs. `public`) cleanly separated from **role-based authorization** (`user` vs. `moderator` vs. `admin`).

### 4.3 Minor Role Gaps Identified
1. **Owner vs. Viewer vs. Blocked User:** The RBAC table should explicitly be complemented by a **Relationship Access Rule** (`owner`, `follower`, `non-follower`, `blocked`) for activity details, masked routes, and comments.
2. **Moderator Scope Safety:** Confirm **neither `moderator` nor `admin`** can browse users' unmasked `Hide route start and end` home coordinates in routine moderation views (only minimal flagged anomaly metadata / distance / sport / timestamps).
3. **Self-Service Moderator Conflict:** A `moderator` must not adjudicate reports/flags on their **own** activities or leaderboard entries.

---

## 5. Module Dependency & Critical-Path Review

### 5.1 Layered Module Dependency Graph

```mermaid
flowchart TD
  subgraph L0["Layer 0 — Foundation (Build First)"]
    AUTH["AUTH (Identity & Tokens)"]
    PRIV["PRIV (Visibility & Masking)"]
    ONB["ONB (Onboarding & Permissions)"]
    PROF["PROF (Profile & Units)"]
  end

  subgraph L1["Layer 1 — Core Hybrid Tracking Engines"]
    SEL["SEL (Dual-Engine Router)"]
    GPS["ACT-OUT (Outdoor GPS Engine)"]
    IND["ACT-IN (Indoor Manual Engine)"]
    SYNC["Offline Local Log & Sync Queue"]
  end

  subgraph L2["Layer 2 — Unified Record & Insights"]
    HIST["HIST (Activity History)"]
    DET["DET (Activity Details)"]
    HOME["HOME (Dashboard)"]
    GOAL["GOAL (Goals)"]
    PR["PR (Personal Records)"]
    ANLY["ANLY (Analytics)"]
    ACH["ACH (Achievements)"]
  end

  subgraph L3["Layer 3 — Social & Competition (v1.0/v1.1)"]
    FRD["FRD (Friends & Graph)"]
    SOC["SOC (Feed, Comments, Moderation)"]
    EXP["EXPLORE (Gap Module — Routes/People)"]
    CHAL["CHAL (Challenges & Leaderboards)"]
  end

  subgraph L4["Layer 4 — Integrations, Alerts & Intelligence"]
    NOTIF["NOTIF (Inbox & Sync Merge)"]
    DEV["DEV (HealthKit/Connect, P2 BLE)"]
    AI["AI (Performance Score — P1/P2/P3)"]
  end

  AUTH --> ONB --> PROF --> SEL
  PRIV --> GPS & DET & SOC & CHAL
  SEL --> GPS & IND
  GPS & IND --> SYNC --> HIST --> DET
  HIST --> HOME & GOAL & PR & ANLY & ACH
  DEV -.-> HOME & GOAL
  FRD --> SOC & EXP
  DET --> SOC
  HIST --> CHAL --> ACH
  PR --> ACH
  SYNC --> NOTIF
  SOC & GOAL & CHAL --> NOTIF
  ANLY & PR --> AI
```

### 5.2 Key Dependency Risks & Coupling Warnings

| # | Dependency Risk | Modules Involved | Impact | Architectural Guidance |
|---|---|---|---|---|
| **DR-01** | **Activity Save Side-Effects Fan-Out** | `ACT-OUT`/`ACT-IN` → `HOME`, `GOAL`, `PR`, `ACH`, `CHAL`, `ANLY`, `NOTIF` | Synchronous recalculation of 7 downstream modules on every workout save slows uploads and risks partial failures. | Emit a single immutable **"Activity Saved / Updated / Deleted"** domain event; let derived aggregates update transactionally/idempotently (or via background workers). |
| **DR-02** | **Circular Reference: `HOME` ↔ `NOTIF` ↔ `SYNC`** | `HOME`, `NOTIF`, `SYNC` | `HOME` needs unread count + sync badge; `NOTIF` merges local queue count; `AUTH` logout checks queue count. | Expose the **Offline Sync Queue** as an independent local core service consumed read-only by `HOME`, `HIST`, `NOTIF`, and `AUTH`. |
| **DR-03** | **Privacy Policy Drift Across Read Surfaces** | `PRIV` → `DET`, `SOC`, `EXP`, `CHAL`, `FRD` | Implementing route masking or visibility checks separately inside each module risks leaks (e.g., masked in `Feed` but leaked in `Details` or `Search`!). | Centralize visibility + route-masking in **one shared server-side access-control layer** called by *every* read path. |
| **DR-04** | **Circular Reference: `CHAL` ↔ `ACH` ↔ `PR`** | `CHAL`, `ACH`, `PR` | Deleting an activity mutates PRs, Challenge progress, and Finisher/Milestone badges simultaneously. | Keep ownership one-directional: `Activity` → `PR` & `CHAL` → `ACH` (recomputation triggered downward from activity events). |
| **DR-05** | **Dual-Engine Schema Coupling** | `ACT-OUT`, `ACT-IN`, `HIST`, `DET` | Forcing Gym sets/reps or Swim laps into flat GPS fields causes messy nullable columns everywhere. | Use a **shared activity header contract** (sport, timestamps, duration, title, privacy, sync state) + **sport-specific detail payloads** (GPS telemetry vs. Gym exercises vs. Swim pool laps). |
| **DR-06** | **Health Sync Double-Counting** | `DEV` ↔ `HOME`, `GOAL`, `ACT-OUT` | Native LFT-STRAVA runs also written to HealthKit/Health Connect can re-import as duplicates. | Keep strict source-ID tagging (`native` vs. `apple_health` vs. `health_connect`) and time-window deduplication rules *before* enabling Health sync (`Q-05`). |
| **DR-07** | **Critical Path Bottleneck** | `PRIV` + `ACT-OUT` + `SYNC` | Neither `HIST`, `DET`, `SOC`, nor `CHAL` can be end-to-end QA'd until the unified activity contract, offline queue, and privacy layer exist. | Sequence architecture & build strictly **Layer 0 → Layer 1 → Layer 2 → Layer 3 → Layer 4**. |

---

## 6. Evaluation of Recommended Decisions (`REC-01`–`REC-10`)

> **Status Notice:** Every `REC-*` item below remains **Pending Product-Owner Approval**. None are auto-approved.

| ID | Proposed Decision | Architect Evaluation | Caveats / Conflicts Caught | Verdict |
|---|---|---|---|---|
| **REC-01** | Default `Followers only` + `Hide route start and end: On` (`500 m`) | **Strongly Agree (Product + Safety).** Protects home/work locations immediately and matches `Privacy.png` (`Followers only`, masking `On`). | **Conflict (`IC-06`):** `AC-PRIV-01/02` already hardcoded `500 m` while `Q-11` leaves radius open. Also note: users recording short `1 km` neighborhood walks may wonder why the map preview is blank unless copy clearly explains masking. | **Endorse pending `Q-11`** |
| **REC-02** | `Finish` confirmation + optional Press & Hold + `Screen Lock` | **Strongly Agree.** Directly prevents catastrophic mid-run accidental stops (`C-03`) with negligible implementation cost. | Don't stack *both* hold-to-finish *and* a modal simultaneously — pick **one** primary guard (recommend **Modal Confirm on tap + `Screen Lock` toggle**, or **Press & Hold** with instant haptic progress ring). | **Endorse w/ simplification** |
| **REC-03** | Top App Bar + Bell (`Home`) + Gear (`Profile`) + Sub-tabs (`Community`) + Analytics teaser (`Home`) | **Strongly Agree.** Fixes every orphaned screen (`C-01`) while keeping the clean 5-slot bottom nav bar. | Add **`Explore` tab decision (`IC-01`)** to this shell sign-off so Tab #2 has clear MVP behavior. Also avoid keeping `Quick start activity` green button duplicating the center `Record` pill on `Home.png`. | **Endorse w/ `Explore` + CTA note** |
| **REC-04** | 6 roles where `New`/`Mid`/`Pro` share identical permissions | **Endorse Intent — Refine Terminology.** Security model is right, but **rename table cleanly** into `4` IAM roles (`guest`, `user`, `moderator`, `admin`) + profile attribute `experience_level` (`new`/`mid`/`pro`). | See Section 4. Prevents future RBAC drift. | **Endorse w/ refinement** |
| **REC-05** | Deterministic rule-based `Performance score` in P1; AI coaching in P2/P3 | **Strongly Agree.** Avoids unvalidated health claims, hallucination risk, and unnecessary ML infra cost during MVP. | Clarify that `Performance intelligence.png` stays **hidden behind a feature flag in v1.0** (`IC-09`) until the rule-based formula is validated. | **Endorse pending `IC-09`** |
| **REC-06** | Canonical SI storage (`meters`, `seconds`, `kg`) + dynamic display conversion | **Strongly Agree.** Industry standard — prevents rounding drift across `km`/`mi`, `m`/`ft`, `kg`/`lb`, and simplifies analytics/leaderboards. | For `Swimming`, **also preserve original `pool_length_value` + `pool_length_unit` + `lap_count`** so a `25 yd` pool doesn't show `22.86 m` rounding quirks when edited! | **Endorse w/ pool-unit addendum** |
| **REC-07** | Separate Gym mass unit (`kg`/`lb`) from distance unit (`km`/`mi`) | **Strongly Agree.** Very cheap to store (one extra preference flag) and matches real-world athlete habits (e.g., `km` running + `lb` dumbbells or vice versa). | Add `kg`/`lb` toggle to `Settings.png` design pass + an explicit `AC-*` test. | **Endorse** |
| **REC-08** | Read-only step sync (`Apple Health` / `Health Connect`) in P0 or P1; BLE in P2 | **Agree on BLE → P2; Clarify Step Sync.** Deferring BLE HR straps saves weeks of hardware QA. However, **pick definitively between P0 and P1 for step sync** (`IC-03` / `Q-05`). | Recommend **P1** for a leaner, faster v1.0 launch (hide `Daily steps` until v1.1). | **Needs `Q-05` decision** |
| **REC-09** | Minimum OS: `iOS 15+` and `Android 10 (API 29)+` | **Agree w/ Required Correction (`IC-02`).** Great device coverage + scoped background location support (`API 29+`). | **Bug caught:** iOS Live Activity / Dynamic Island requires **`iOS 16.1+`**. Must specify graceful fallback on `iOS 15.0–16.0` (standard Background Location only). | **Endorse w/ `iOS 16.1+` Live Activity note** |
| **REC-10** | Data Export (`JSON` + `CSV` + `GPX`) in P1 | **Strongly Agree.** Meets GDPR/DPDP portability expectations and gives competitive athletes confidence they own their data (no lock-in). | Strip internal system metadata/tokens from export; ensure `Gym`/`Swim` export cleanly in JSON/CSV (GPX applies to outdoor GPS only). | **Endorse** |

---

## 7. Recommended Answers for All 15 Open Questions (`Q-01`–`Q-15`)

> **Status Notice:** Every item below is a **Recommended Answer + Reasoning** — **NOT** approved until explicitly confirmed by the Product Owner.

| ID | Open Question | Recommended Answer | Technical & Product Reasoning | Needs Owner Approval? |
|---|---|---|---|---|
| **Q-01** | Design folder name (`UI-desing/` vs. `ui-design/`) | **Keep `UI-desing/` temporarily OR rename once to `ui-design/` at start of Architecture phase** *(lean: **rename once** in a dedicated cleanup commit)* | A clean name avoids repeated confusion for new contributors and automated paths, *but* doing it right after PRD sign-off means updating doc references only once (don't touch it until approved!). | **Yes** |
| **Q-02** | `Fitness goals.png` placement | **(B) Dual-use: Blank starter goal picker during Onboarding (skippable) + Populated `Goals` dashboard post-login** *(or (A) Dashboard-only if keeping onboarding super fast)* — *lean: **(A) Dashboard-only for v1.0**.* | Fewer onboarding steps = higher Day-1 activation; `Fitness profile.png` already collects `Your goal`, so showing populated `Goals` post-login removes contradiction. | **Yes (Blocking UI redesign)** |
| **Q-03** | OAuth parity on `Create account.png` | **(A) Add `Continue with Google` & `Continue with Apple` to `Create account.png`** *(with official logos)* | Eliminates confusing asymmetry with `Log in.png`, cuts registration friction dramatically, and keeps iOS Sign in with Apple parity clean across auth screens. | **Yes (Blocking UI redesign)** |
| **Q-04** | Email verification requirement | **(A) Soft-gate: allow offline/personal tracking immediately; require verified email before posting to `Community`, following, or appearing on public `Leaderboards`** | Maximizes Day-1 activation (zero friction before first run/workout!) while stopping spam/fake social & leaderboard accounts. | **Yes** |
| **Q-05** | Health step sync timing (v1.0 vs. v1.1) | **(B) Defer to v1.1 (P1)** — hide `Daily steps` card on `Home` & `Goals` until enabled *(if you want `Daily steps` on Day 1, move it AND `DEV` together to P0)* | Removes two native SDK integrations + older-Android Health Connect setup + workout deduplication QA from the v1.0 critical path, directly solving `IC-03`. | **Yes (Blocking MVP freeze)** |
| **Q-06** | Challenges & Leaderboards timing (v1.0 vs. v1.1) | **(B) Defer full `Challenges` & `Leaderboards` to v1.1 (P1)** — OR keep a *minimal single-challenge read-only preview* if launch marketing relies on it. *(Lean: **P1** for lean v1.0.)* | Cuts rollup jobs, anti-cheat podium triage, tie-breaking, and retroactive-credit complexity from v1.0 so GPS + Indoor tracking launch rock-solid. Resolves `IC-04`. | **Yes (Blocking MVP freeze)** |
| **Q-07** | Retroactive challenge credit when joining mid-month | **(B) Count only qualifying activities recorded *after* joining** *(clearly stated on `Challenge details` rules)* — unless product explicitly wants catch-up motivation *(A)*. | **Technical win:** simpler, fairer, zero leaderboard jumps when a high-mileage athlete joins on day 29 and instantly steals #1! | **Yes (Needed if/when `CHAL` ships)** |
| **Q-08** | Badge revocation if triggering activity is deleted | **(A) Recompute & revoke** for pure *distance/PR/challenge* totals; *(optional UX softener: warn user inside the `Delete activity?` confirmation modal that badge/PR will update!)* | Preserves single-source-of-truth integrity and stops "log fake run → earn badge → delete run" exploits. | **Yes** |
| **Q-09** | Minimum baseline for `Performance score` | **Require `≥ 5` qualifying outdoor activities across `≥ 14` distinct days** before showing the `74` score (show encouraging progress bar like *"3 of 5 workouts recorded to unlock your Experimental score"* meanwhile). | Prevents wild/misleading Day-1 scores from 1 outlier jog and builds anticipation transparently. | **Yes (P1)** |
| **Q-10** | Account deletion grace period | **(A) Immediate deactivation & invisibility + `30-day` permanent purge window** *(with clear email confirmation + cancel-by-logging-in option)* | Prevents irreversible accidental loss or hijacked-account destruction while meeting Apple App Store & Google Play Store compliance (ensure zero active processing during the 30 days and hard purge at day 30!). | **Yes (Confirm w/ legal)** |
| **Q-11** | Default route masking radius | **(B) Default `500 m`, user-selectable `200 m / 500 m / 1 km`** *(with v1.0 option to ship fixed **`500 m`** first and add selector in v1.1)* | `500 m` protects suburban/urban home blocks well while remaining practical; offering `200 m` later serves dense city short-loop walkers. Resolves `IC-06`. | **Yes (Blocking privacy spec)** |
| **Q-12** | Exact font pairing & licensing | **Use SIL Open Font License (free, commercial-safe) pairing:** *Barlow Condensed ExtraBold Italic* (display/metrics) + *Inter* (UI/body) *(verify glyphs & tabular numerals!)* | Visually matches the exported PNGs closely, zero licensing fees across iOS/Android/Web, and supports `tabular-nums`. | **Yes (Design lock)** |
| **Q-13** | External SDK & cloud stack choices | **Defer final vendor lock-in to the upcoming *System Architecture & Tech Design* phase** with explicit evaluation criteria (offline dark map tiles, cost at 10k/100k MAU, Expo/RN compatibility, Indian/global latency & data residency, push reliability). | Keeps PRD vendor-neutral as intended; prevents premature lock-in before budget/team-skill review. | **Yes (Next phase gate)** |
| **Q-14** | Beta community moderation staffing | **Founder / internal LFT team handles `moderator` queue during beta** (with simple automated profanity/spam rate-limiting + 24-hour triage target) | Satisfies Apple App Store Guideline 1.2 UGC obligations without over-hiring before scale. | **Yes (Pre-launch)** |
| **Q-15** | Indoor `Swimming`/`Gym` PRs & Challenge eligibility | **Yes to `Longest swim` as a P0 PR** (tiny computation: `max(distance)`) + **`Gym` counts toward *general active-time/workout/streak* challenges, NOT GPS distance challenges**. | Delivers real value to both Hybrid MVP indoor sports without corrupting distance leaderboards. Resolves `IC-07`. | **Yes** |

### Additional Decision Needed *(Discovered by This Validation — Recommend Adding as `Q-16` & `Q-17`)*
- **`Q-16` — `Explore` Tab #2 in `v1.0`:** Confirm whether Tab #2 ships as *(A) People Search + static/curated sample routes*, *(B) Full interactive nearby route discovery*, or *(C) Temporarily merged/labeled `"Routes (Coming soon)"`*. *(Recommend **(A)** for clean launch without geospatial discovery bloat — fixes `IC-01`.)*
- **`Q-17` — Copy Language & Minimum Age Policy:** Confirm English locale (`en-GB` **`kilometres`** matching mockups vs. `en-US` `kilometers`) and minimum user age (e.g., **`13+`** or **`16+`** for social/GPS sharing — legal check required for store submission!).

---

## 8. Recommended MVP Release Boundaries *(Pending Owner Approval)*

> **Important:** The **Confirmed Hybrid MVP (all 6 activities)** is preserved **100% intact** across every option below. This recommended phasing simply trims non-core surrounding features out of `v1.0` so the two core engines launch reliably and on schedule.

| Release Phase | Goal | Included Scope | Key Deferred Items |
|---|---|---|---|
| **`v1.0` — Lean Hybrid MVP Launch** *(Recommended P0)* | **Bulletproof 6-sport tracking, offline safety, privacy-by-default & essential social** | • `AUTH` (Email/Password, Google & Apple OAuth if desired, Reset/Change Password, Account Deletion, Soft Email Verification)<br>• `ONB` (Fixed `Splash`, `Welcome`, `Fitness profile`, `Permissions` + denied recovery)<br>• `PROF` & `Settings` (`km`/`mi`, independent `kg`/`lb`, `Reduce motion`, Terms/Privacy, gear icon)<br>• `HOME` (All 6 sports aggregated, Day-1 empty state, bell icon, History entry)<br>• `SEL` (Dual-engine router, zero GPS for indoor)<br>• **`ACT-OUT`:** Running, Walking, Cycling, Hiking (background w/ iOS 15 fallback & iOS 16.1+ Live Activity, screen lock, confirm finish/discard, GPS recovery, crash recovery, offline WAL + retry queue)<br>• **`ACT-IN`:** Gym (manual sets/reps/weights/rest timer) & Swimming (pool length/laps/distance/pace `/100 m`) — 100% offline<br>• `HIST` + `DET` (sport-specific, full splits, static labeled charts w/ axes & units, edit/delete/privacy)<br>• Basic `ANLY` (`Week`/`Month` KPIs, labeled `Workouts`), core `PR` (incl. `Longest swim`), basic `GOAL` CRUD (w/o Health steps if `Q-05` = P1), core `ACH` (non-challenge milestones)<br>• Core `SOC` (Feed w/ **3 separate buttons**, comments/reactions, Report/Block) + `FRD` (search, Follow/Following) + minimal `Explore` (`Q-16` Option A)<br>• `NOTIF` (In-app inbox + local `Sync pending` merge)<br>• `PRIV` (Server-side visibility + start/end masking, default `Followers only`) | Health step sync (`Q-05`), full Challenges/Leaderboards (`Q-06`), remote push (FCM/APNs), interactive tooltip charts, `Performance score`, Data Export |
| **`v1.1` — Fast-Follow Enhancement** *(Recommended P1)* | **Retention, health integration, competition & transparent insights** | • `CHAL` (Challenges catalog, join/leave, eligibility, Friends/All Leaderboard, anti-cheat review queue, finisher badges)<br>• `DEV` (`Apple Health` / `Health Connect` read-only daily step sync + deduplication + `Daily steps` goal/card)<br>• `NOTIF` (Remote push FCM/APNs, `Mark all read`, category prefs)<br>• `AI` (Explainable deterministic rule-based `Performance score · Experimental` + `"How is this calculated?"` + baseline gate)<br>• `DET`/`ANLY` (Interactive tap-tooltip charts, Gym volume trends, share card preview)<br>• `PRIV` (Data Export JSON/CSV/GPX, user-selectable masking radius, *"Preview masked route"*)<br>• `FRD` (Public/Friend Profile screen, suggested friends) · `ACT-OUT` (auto-pause, audio lap cues) · `ACT-IN` (Gym templates, Swim stroke tags) | BLE sensors, offline maps, route navigation, AI plans |
| **`Phase 2`** *(P2)* | **Hardware, deeper training & community scale** | BLE HR/cadence sensor pairing, live safety beacon, offline map tiles & route-following, `Year` analytics & load zones, Gym supersets/1RM/plate calc, private friend challenges, multi-sport load balance insights, biometric unlock, gear tracking | Watch clouds, AI chat coach, clubs/monetization |
| **`Future`** *(P3)* | **Ecosystem & intelligent coaching** | Wearable auto-lap/auto-rep detection, open-water GPS swim, Garmin/Polar/Coros/Fitbit/Watch sync, turn-by-turn voice navigation, validated adaptive AI training plans & coach, clubs/events/subscriptions | — |

---

## 9. Product-Owner Final Approval Checklist *(Ratified 2026-12-25 — History Preserved)*

> **Ratification Summary:** Product owner reviewed and approved the baseline on `2026-12-25` with explicit choices recorded below (consolidated in [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)).

### A. Confirmed Baseline *(Ratified)*
- [x] `CONF-01` — Hybrid MVP keeps **all 6 activities** (Running, Walking, Cycling, Hiking, Gym, Swimming).
- [x] `CONF-02` — Dual logically separated tracking engines (Outdoor GPS vs. Indoor Manual).
- [x] `CONF-03`–`CONF-08` — Android + iOS, Beginner-to-Pro audience, Black + Athletic Green brand, Privacy-first + Offline-capable, No auto-penalty on single GPS anomaly, Experimental/non-medical AI disclaimer.

### B. Blocking Decisions *(Resolved 2026-12-25, Except Technical Evaluations)*
- [x] **`Q-02`:** `Fitness goals.png` → **Both during onboarding AND through the dashboard** after onboarding (`CONF-09`).
- [x] **`Q-03`:** Authentication → **Email authentication plus Google and Apple OAuth** (`CONF-10`).
- [x] **`Q-05`:** Health step sync (`Apple Health` / `Health Connect`) → **`v1.1` (P1)** (`CONF-11`).
- [x] **`Q-06`:** Challenges → **Basic challenges in `v1.0` (P0); advanced leaderboards & expanded challenge features in `v1.1` (P1)** (`CONF-12`).
- [x] **`Q-11`:** Route masking radius → **Default `500 m`, user-selectable `200 m`, `500 m`, or `1 km`** (`CONF-13`).
- [x] **`Q-16`:** `Explore` Tab #2 in `v1.0` → **People discovery and curated routes in `v1.0` (P0)** (`CONF-14`).
- [ ] **`Q-13`:** External SDK & cloud stack → **To be evaluated during Technical Architecture before selecting** (`CONF-15`).
- [ ] **`Q-18`:** Minimum iOS deployment target → **Requires technical evaluation** *(Live Activities `iOS 16.1+` compatibility & fallback behavior — do not finalize arbitrarily)*.

### C. Recommended Sign-Offs *(Ratified 2026-12-25)*
- [x] **`REC-01`–`REC-08`, `REC-10`:** Approved (with `REC-04` refined to 4 IAM roles + experience tier, `REC-06` preserving raw swim pool length/unit/laps, `REC-08` set to `v1.1`, `REC-05` keeping advanced AI & performance intelligence beyond `v1.0`).
- [ ] **`REC-09` (iOS target part):** Android `10 (API 29)+` noted; **minimum iOS version remains open (`Q-18`)**.
- [ ] **`Q-01`:** Design folder `UI-desing/` vs. `ui-design/` *(non-blocking housekeeping)*.
- [x] **`Q-04`, `Q-07`–`Q-09`, `Q-12`, `Q-14`, `Q-15`:** Accepted as baseline (`Q-10` pending legal check).
- [ ] **`Q-17`:** Confirm English copy locale (`en-GB` `kilometres` vs. `en-US`) & minimum user age (`13+` / `16+`) prior to App Store submission.

### D. Pre-Development Design Gate *(Next Phase — Not Started)*
- [ ] Fix `Splash.png` tagline contrast (`~1.6:1` → `≥ 4.5:1`) & `Achievements.png` bottom-edge crop.
- [ ] Complete missing P0 UI specs: Top App Bar / back chrome, icon set, `Gym Logger`, `Swimming Logger`, `Activity History`, `Forgot/Reset Password`, `Change Password`, `Delete Account`, `Activity feed` 3 separate buttons, confirmation modals, empty/loading/error/offline/permission-denied/background-tracking states.

---

> **Gate Statement:** Ratification updated `2026-12-25`. Proceed next to **Technical Architecture Evaluation** (resolving `Q-13` & `Q-18`) and **UI Redesign Gate** only after owner authorization. **No code, schemas, or dependencies may be created yet.**
