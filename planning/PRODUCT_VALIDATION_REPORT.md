# LFT-STRAVA — Product Validation & MVP Scope Review

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Tagline:** MOVE. TRACK. COMPETE. EVOLVE.  
> **Review Role:** Senior Product Architect & Technical Product Manager  
> **Reviewed Baseline:** 6 UI/UX Audit documents + 7 PRD documents (`13` Markdown files total) + `32` PNG mockups in `UI-desing/`  
> **Review Date:** 2026-12-25  
> **Document Status:** **Awaiting Product-Owner Approval** *(Do NOT begin technical architecture or coding until open items are signed off)*  
> **Strict Rules Applied:** No existing PRD/audit documents modified · All 6 Hybrid MVP activities preserved · Zero confirmed decisions altered · Zero recommendations auto-approved · Zero application code written.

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
