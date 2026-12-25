# LFT-STRAVA — Product Decisions & Open Approvals Log

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Purpose:** Single source of truth distinguishing **Confirmed Decisions**, **Recommended Decisions**, and **Unresolved Questions** requiring explicit owner approval before UI redesign or technical architecture begins.  
> **Last Updated:** 2026-12-25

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

---

## 2. Recommended Decisions *(Proposed by Product/Architecture — Pending Sign-Off)*

| ID | Topic | Recommended Choice | Why Recommended | Status |
|---|---|---|---|---|
| **REC-01** | **Default Activity Visibility** | **`Followers only`** (with `Hide route start and end: On`, `500 m` radius) | Protects beginners' home locations out-of-the-box while enabling social accountability; matches `Privacy.png`. | Pending Approval |
| **REC-02** | **Finish Activity Safety Pattern** | Confirmation modal + optional **Press & Hold** + in-app **Screen Lock** toggle | Eliminates accidental mid-workout stops (`C-03`) without slowing intentional completion. | Pending Approval |
| **REC-03** | **Navigation Shell Structure** | Top App Bar (back + title + action); **Bell icon** on `Home` → `Notifications`; **Gear icon** on `Profile` → `Settings`; **Sub-tabs** (`Feed`/`Friends`/`Challenges`) on `Community`; **Analytics teaser** on `Home` | Resolves every orphaned screen (`C-01`) while preserving existing 5-slot bottom nav (`Home`, `Explore`, `Record`, `Community`, `Profile`). | Pending Approval |
| **REC-04** | **Role Model Simplicity** | 6 roles total, where `Registered User` (`New`), `Fitness Enthusiast` (`Mid`), and `Athlete` (`Pro`) share **identical security permissions** | Avoids unnecessary RBAC complexity while still supporting personalized UX tiers. | Pending Approval |
| **REC-05** | **AI Score Sequencing** | Ship deterministic, explainable rule-based `Performance score` in **P1**; defer ML/AI training plans & chat coach to **P2/P3** | Prevents unvalidated medical/injury advice and lets LFT verify real data quality first. | Pending Approval |
| **REC-06** | **Canonical Internal Units** | Store SI units (`meters`, `seconds`, `kilograms`) internally; convert dynamically to `km`/`mi`, `m`/`ft`, `kg`/`lb` at display | Eliminates rounding drift when users switch units; supports mixed `kg`/`lb` gym preference. | Pending Approval |
| **REC-07** | **Gym Mass Unit Independence** | Allow separate weight unit (`kg` vs `lb`) from distance unit (`km` vs `mi`) | Many athletes track running in `km` and gym lifts in `kg` or `lb` (e.g., UK/Canada/India gyms). | Pending Approval |
| **REC-08** | **Health Platform Integration Timing** | Ship read-only **daily step sync** (`Apple Health` / `Health Connect`) in **MVP (P0)** or early **P1**, deferring BLE HR straps to **P2** | `Home` and `Goals` prominently showcase daily steps (`6,240 / 10,000`), while BLE straps carry heavy hardware QA cost. | Pending Approval |
| **REC-09** | **Minimum OS Support Baseline** | `iOS 15+` and `Android 10 (API 29)+` | Covers modern Live Activities/Health Connect/scoped background location cleanly while retaining ~95%+ active devices. | Pending Approval |
| **REC-10** | **Data Export Format** | JSON + CSV (all workouts) + GPX (outdoor GPS tracks) in **P1** | Standard portable formats recognized across fitness ecosystems and GDPR/DPDP compliance. | Pending Approval |

---

## 3. Unresolved Questions Requiring Owner Approval

| ID | Question | Options to Decide | Impact if Unresolved | Status |
|---|---|---|---|---|
| **Q-01** | **Design folder name** | (A) Keep `UI-desing/` as-is · (B) Rename to `ui-design/` before next phase | Broken doc/asset references during design handoff | Open |
| **Q-02** | **`Fitness goals.png` placement** | (A) Post-login Dashboard sub-screen only · (B) Part of Onboarding *(blank defaults)* **and** Dashboard *(populated)* | Ambiguous onboarding step count and Day-1 UX | Open |
| **Q-03** | **OAuth parity on `Create account.png`** | (A) Add Google & Apple buttons to `Create account.png` *(recommended)* · (B) Keep OAuth only on `Log in.png` | Signup friction & iOS parity expectations | Open |
| **Q-04** | **Email verification requirement** | (A) Required before posting/leaderboards *(allow offline tracking immediately)* · (B) Required before entering `Home` · (C) Optional | Affects onboarding drop-off vs. spam prevention | Open |
| **Q-05** | **Health step sync in v1.0 vs. v1.1** | (A) Include in **P0 MVP** · (B) Defer to **P1** (hide `Daily steps` card until enabled) | Changes v1.0 native integration scope | Open |
| **Q-06** | **Challenges in v1.0 vs. v1.1** | (A) Include basic join/progress/leaderboard in **P0 MVP** · (B) Defer full `Challenges` to **P1** | Affects MVP engineering duration | Open |
| **Q-07** | **Retroactive challenge credit** | When joining `50 km December` mid-month: (A) Count eligible month-to-date activities · (B) Count only activities recorded after joining | Changes challenge progress calculation rules | Open |
| **Q-08** | **Badge revocation on delete** | If a user deletes an activity that earned a milestone badge: (A) Recompute & revoke · (B) Keep earned badge permanently | Data integrity vs. user frustration | Open |
| **Q-09** | **Minimum baseline for `Performance score`** | E.g., require `≥ 5` outdoor activities over `≥ 14` days, or `≥ 2` weeks active before showing score `74` | Prevents misleading Day-1 score estimates | Open |
| **Q-10** | **Account deletion grace period** | (A) Immediate deactivation + `30-day` permanent purge *(reversible)* · (B) Immediate permanent deletion | Store compliance & support recovery tradeoffs | Open |
| **Q-11** | **Default route masking radius** | (A) Fixed `500 m` · (B) User-selectable `200 m / 500 m / 1 km` · (C) Fixed `200 m` | Privacy strength vs. short-run route visibility | Open |
| **Q-12** | **Exact font pairing & licensing** | Confirm exact commercial/open-source display italic font (e.g., *Barlow Condensed ExtraBold Italic* + *Inter*) | Legal licensing & design-system token lock | Open |
| **Q-13** | **External SDK & cloud choices** | Map provider (Mapbox / Google / Apple), Push (Expo Push / FCM+APNs), Charting (Skia / Victory / Gifted), Auth/Backend stack, Analytics/Crash reporting (Sentry / Crashlytics) | Blocks Architecture & Technical Design phase | Open |
| **Q-14** | **Community moderation staffing** | Who staffs `Community Moderator` review queue at beta launch (founder/internal ops vs. automated pre-filter + founder review)? | App Store Guideline 1.2 UGC response requirement | Open |
| **Q-15** | **Indoor `Swimming` / `Gym` PRs & Challenge eligibility** | Confirm whether Gym workouts count toward general streak challenges and whether `Longest swim` (`1.2 km`) is P0 PR | Aligns downstream rollups cleanly | Open |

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
