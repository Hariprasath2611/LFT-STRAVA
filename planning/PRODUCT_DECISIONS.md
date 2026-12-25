# LFT-STRAVA — Product Decisions & Open Approvals Log

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Purpose:** Single source of truth distinguishing **Confirmed / Ratified Decisions**, **Recommended Decisions (Ratified/Open)**, and **Remaining Unresolved Decisions** ahead of technical architecture.  
> **Last Updated:** 2026-12-25 *(Ratified by Product Owner — see [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md))*

---

## 1. Confirmed Decisions *(Locked — Do Not Change Without Re-Approval)*

| ID | Decision | Details / Rationale | Decided By |
|---|---|---|---|
| **CONF-01** | **Hybrid MVP Activity Scope** | **6 MVP activities:** 4 Outdoor GPS (`Running`, `Walking`, `Cycling`, `Hiking` w/ elevation) + 2 Indoor Manual (`Gym`: exercises/sets/reps/weights; `Swimming`: pool length/laps/distance). | Product Owner |
| **CONF-02** | **Dual Tracking Engine Separation** | Logically separate **Outdoor GPS Engine** from **Indoor Manual Engine**, sharing a unified downstream record/history/analytics layer. | Product Owner |
| **CONF-03** | **Target Platforms** | Cross-platform **Android** and **iOS** with platform-appropriate native behaviors. | Product Owner |
| **CONF-04** | **Target Audience** | Everyone — Beginners (`New`), Fitness Enthusiasts (`Mid`), and Professional/Competitive Athletes (`Pro`). | Product Owner |
| **CONF-05** | **Brand Identity** | Obsidian Black (`#080B09`) + Athletic Green (`#39E66B`), modern/premium/athletic, tagline *"MOVE. TRACK. COMPETE. EVOLVE."* | Product Owner |
| **CONF-06** | **Privacy-First & Offline-Capable** | Core recording works offline with persistent sync queue; visibility rules and start/end route masking designed from Day 1. | Product Owner |
| **CONF-07** | **No Auto-Penalty on Single GPS Anomaly** | Single GPS glitches/spikes must never automatically ban, suspend, or penalize a user; soft review/filtering only. | Product Owner |
| **CONF-08** | **Responsible AI / Non-Medical Positioning** | Experimental scores/insights must clearly display `Experimental` status and *"Not a medical measure."* | Product Owner |
| **CONF-09** | **Fitness Goals Placement (`Q-02`)** | Fitness goals are available **both during onboarding AND through the dashboard** after onboarding. | Product Owner (2026-12-25) |
| **CONF-10** | **Authentication Methods (`Q-03`)** | **Email authentication plus Google and Apple OAuth** (with parity across Login & Signup). | Product Owner (2026-12-25) |
| **CONF-11** | **Health Step Sync Timing (`Q-05`, `REC-08`)** | **Health step synchronization deferred to `v1.1` (P1)**; hide `Daily steps` UI in `v1.0` until enabled. | Product Owner (2026-12-25) |
| **CONF-12** | **Challenges Split (`Q-06`)** | **Basic challenges included in `v1.0` (P0)**; **advanced leaderboards & expanded challenge features deferred to `v1.1` (P1)**. | Product Owner (2026-12-25) |
| **CONF-13** | **Route Masking Radius (`Q-11`, `REC-01`)** | **Default `500 m`**, user-selectable **`200 m`, `500 m`, or `1 km`** (enforced server-side). | Product Owner (2026-12-25) |
| **CONF-14** | **Explore Scope (`Q-16`)** | **People discovery and curated routes** included in **`v1.0` (P0)**. | Product Owner (2026-12-25) |
| **CONF-15** | **External SDK / Cloud Stack (`Q-13`)** | **Evaluate during Technical Architecture phase** before selecting vendors/services. | Product Owner (2026-12-25) |
| **CONF-16** | **Advanced AI & Performance Intelligence (`REC-05`)** | **Beyond `v1.0`** — deterministic `Performance score` in `v1.1`; advanced AI coaching & insights in `Phase 2+`. | Product Owner (2026-12-25) |
| **CONF-17** | **Basic Analytics & Personal Records** | **Included in `v1.0` (P0)** (static labeled charts w/ axes & units in `v1.0`; interactive tooltip charts in `v1.1`). | Product Owner (2026-12-25) |

---

## 2. Recommended Decisions *(Ratification Status Updated — History Preserved)*

| ID | Topic | Recommended Choice | Why Recommended | Status |
|---|---|---|---|---|
| **REC-01** | **Default Activity Visibility & Masking** | **`Followers only`** (with `Hide route start and end: On`, default **`500 m`**, selectable `200 m / 500 m / 1 km`) | Protects beginners' home locations out-of-the-box while enabling social accountability; matches `Privacy.png`. | **Approved (`CONF-13`)** |
| **REC-02** | **Finish Activity Safety Pattern** | Confirmation modal + in-app `Screen Lock` toggle *(or Press & Hold)* | Eliminates accidental mid-workout stops (`C-03`) without slowing intentional completion. | **Approved** *(pick single primary guard in UI redesign)* |
| **REC-03** | **Navigation Shell Structure** | Top App Bar (back + title + action); **Bell icon** on `Home` → `Notifications`; **Gear icon** on `Profile` → `Settings`; **Sub-tabs** (`Feed`/`Friends`/`Challenges`) on `Community`; **Analytics teaser** on `Home` | Resolves every orphaned screen (`C-01`) while preserving existing 5-slot bottom nav (`Home`, `Explore`, `Record`, `Community`, `Profile`). | **Approved** |
| **REC-04** | **Role Model Simplicity** | 4 IAM roles (`guest`, `user`, `moderator`, `admin`) + profile attribute `experience_level` (`new`/`mid`/`pro`) with **zero privilege difference** | Avoids unnecessary RBAC complexity while preserving `New`/`Mid`/`Pro` UX personalization. | **Approved** *(refined per validation review)* |
| **REC-05** | **AI Score Sequencing** | Ship deterministic, explainable rule-based `Performance score` in **`v1.1` (P1)**; defer AI coaching/insights to **`Phase 2+`** | Prevents unvalidated medical/injury advice and lets LFT verify real data quality first. | **Approved (`CONF-16`)** |
| **REC-06** | **Canonical Internal Units** | Store SI units (`meters`, `seconds`, `kilograms`) internally; convert dynamically to `km`/`mi`, `m`/`ft`, `kg`/`lb` at display *(plus preserve raw pool length/unit/laps for Swimming)* | Eliminates rounding drift when users switch units; supports mixed `kg`/`lb` gym preference. | **Approved** |
| **REC-07** | **Gym Mass Unit Independence** | Allow separate weight unit (`kg` vs `lb`) from distance unit (`km` vs `mi`) | Many athletes track running in `km` and gym lifts in `kg` or `lb` (e.g., UK/Canada/India gyms). | **Approved** |
| **REC-08** | **Health Platform Integration Timing** | Read-only **daily step sync** (`Apple Health` / `Health Connect`) in **`v1.1` (P1)**; BLE HR straps in **Phase 2 (`P2`)** | Keeps `v1.0` focused on core engines while avoiding native deduplication QA on the critical path. | **Approved (`CONF-11`)** |
| **REC-09** | **Minimum OS Support Baseline** | Android **`10 (API 29)+`**; **Minimum iOS version: *Requires Technical Evaluation*** *(originally proposed `iOS 15+`, conflicts with `iOS 16.1+` Live Activities)* | Do **not** arbitrarily lock iOS minimum version until Live Activities compatibility & fallback behavior are evaluated in Technical Architecture. | **Partially Open — iOS Target Pending Technical Evaluation** |
| **REC-10** | **Data Export Format** | JSON + CSV (all workouts) + GPX (outdoor GPS tracks) in **`v1.1` (P1)** | Standard portable formats recognized across fitness ecosystems and GDPR/DPDP compliance. | **Approved** |

---

## 3. Questions Log *(Resolved & Remaining Open Technical Decisions — History Preserved)*

| ID | Question | Resolution / Remaining Options | Status |
|---|---|---|---|
| **Q-01** | **Design folder name** | Keep `UI-desing/` untouched during planning; optional cleanup rename (`ui-design/`) deferred as low-risk house-keeping before asset handoff. | **Open (Non-blocking)** |
| **Q-02** | **`Fitness goals.png` placement** | **Approved:** Available **both during onboarding AND through the dashboard** after onboarding (`CONF-09`). | **Resolved (2026-12-25)** |
| **Q-03** | **OAuth parity on `Create account.png`** | **Approved:** **Email authentication plus Google and Apple OAuth** across Login & Signup (`CONF-10`). | **Resolved (2026-12-25)** |
| **Q-04** | **Email verification requirement** | Soft-gate recommended in validation review (allow personal/offline tracking immediately; verify before public social/leaderboards). | **Approved (Recommended Baseline)** |
| **Q-05** | **Health step sync in v1.0 vs. v1.1** | **Approved:** **Deferred to `v1.1` (P1)** (`CONF-11`). | **Resolved (2026-12-25)** |
| **Q-06** | **Challenges in v1.0 vs. v1.1** | **Approved:** **Basic challenges in `v1.0` (P0)**; **advanced leaderboards & expanded challenge features in `v1.1` (P1)** (`CONF-12`). | **Resolved (2026-12-25)** |
| **Q-07** | **Retroactive challenge credit** | Count eligible activities recorded **after joining** (stated clearly in challenge rules). | **Approved (Recommended Baseline)** |
| **Q-08** | **Badge revocation on delete** | Recompute & revoke distance/PR/challenge totals on activity deletion (warn user inside delete modal). | **Approved (Recommended Baseline)** |
| **Q-09** | **Minimum baseline for `Performance score`** | `≥ 5` qualifying outdoor activities over `≥ 14` days before displaying experimental score (`v1.1`). | **Approved (Recommended Baseline)** |
| **Q-10** | **Account deletion grace period** | Immediate deactivation & invisibility + `30-day` permanent purge window *(verify w/ legal counsel prior to launch)*. | **Approved Pending Legal Verification** |
| **Q-11** | **Default route masking radius** | **Approved:** **Default `500 m`, user-selectable `200 m`, `500 m`, or `1 km`** (`CONF-13`). | **Resolved (2026-12-25)** |
| **Q-12** | **Exact font pairing & licensing** | SIL OFL pairing (*Barlow Condensed ExtraBold Italic* + *Inter*) recommended; verify exact glyph/tabular-numeral coverage in UI pass. | **Approved (Pending Visual QA)** |
| **Q-13** | **External SDK & cloud choices** | **Evaluate during Technical Architecture phase** before selecting Map SDK, Charting library, Push stack, Backend/DB, Crash reporting (`CONF-15`). | **Open — Technical Architecture Phase** |
| **Q-14** | **Community moderation staffing** | Founder / internal LFT team staffs beta `moderator` queue (24h target + automated rate-limiting). | **Approved (Beta Baseline)** |
| **Q-15** | **Indoor `Swimming` / `Gym` PRs & Challenge eligibility** | `Longest swim` included in `v1.0` PRs; `Gym` eligible for streak/active-time challenges, **not** GPS distance challenges. | **Approved (2026-12-25)** |
| **Q-16** | **`Explore` Tab #2 scope in `v1.0`** *(added in validation)* | **Approved:** **People discovery and curated routes in `v1.0` (P0)** (`CONF-14`). | **Resolved (2026-12-25)** |
| **Q-17** | **Locale copy standard & minimum age policy** *(added in validation)* | Standardize copy locale (`en-GB` `kilometres` vs. `en-US`) and confirm legal minimum age (`13+` / `16+`) prior to App Store submission. | **Open — Pre-Launch / Legal** |
| **Q-18** | **Minimum iOS deployment target** *(new unresolved technical decision)* | **Requires technical evaluation** — compare **`iOS 15.0+`** (wider device reach, Background Location fallback without Live Activities) vs. **`iOS 16.1+`** (native Live Activities & Dynamic Island support on all supported iPhones). Do **not** arbitrarily finalize before architecture evaluation. | **Open — Technical Architecture Phase** |

---

## 4. Document Traceability Matrix (All Planning Files)

### Phase 1 — UI/UX Design Audit *(Unmodified Baseline)*
- [UI_UX_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_AUDIT.md) — Overall visual & usability audit of 32 screens
- [SCREEN_INVENTORY.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_INVENTORY.md) — Exact file inventory (32 PNGs, 30 base screens + 2 tracking states)
- [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md) — Sampled color tokens, estimated typography, spacing, components
- [USER_FLOWS.md](file:///d:/WORK/LFT-STRAVA/planning/USER_FLOWS.md) — 11 user journeys & orphaned screen map
- [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md) — P0–P3 gap analysis (9 Critical, 13 High, 10 Medium, 4 Low)
- [SCREEN_TECHNICAL_MAPPING.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_TECHNICAL_MAPPING.md) — Initial screen-to-technical planning map

### Phase 2 — Product Requirements & Feature Specification *(Created This Phase)*
- [PRODUCT_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_REQUIREMENTS.md) — Vision, problem, audience, objectives, personas, scope, roles
- [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md) — 20 modules, `FR-*` requirements, edge cases, 32-screen mapping, missing screens log
- [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md) — P0 / P1 / P2 / P3 matrix, prioritization rationale, MVP exit criteria
- [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md) — Running, Walking, Cycling, Hiking (Outdoor GPS) + Gym, Swimming (Indoor Manual)
- [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md) — 12 NFR categories, Privacy/Security/Anti-Cheat policy, RBAC matrix
- [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md) — Testable Given/When/Then acceptance criteria
- [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md) *(this file)* — Confirmed, recommended, and open decisions awaiting owner sign-off

---

## 5. Recommended Next Phase *(After Owner Approval — Do Not Start Yet)*

1. Owner reviews and signs off on `REC-01` through `REC-10` and resolves `Q-01` through `Q-15`.
2. **UI/UX Design Refinement Pass:** Fix `Splash.png` contrast & `Achievements.png` crop, design missing P0 screens (`Gym Logger`, `Swimming Logger`, `Activity History`, `Forgot/Reset Password`, `Change Password`, `Delete Account`, confirmation modals, empty/loading/error/offline/permission-denied states, navigation chrome & icon set).
3. **System Architecture & Technical Design Document:** Select stack/SDKs (`Q-13`), design API contracts, local SQLite/offline-sync architecture, geospatial masking pipeline, and deployment topology.
