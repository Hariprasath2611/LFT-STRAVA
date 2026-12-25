# LFT-STRAVA — Product Requirements Document (PRD)

> **Product:** LFT-STRAVA  
> **Company:** LuminaryForge Tech (LFT)  
> **Tagline:** MOVE. TRACK. COMPETE. EVOLVE.  
> **Target Platforms:** Android & iOS (Cross-platform mobile)  
> **MVP Strategy:** **Hybrid MVP** (4 Outdoor GPS + 2 Indoor Manual) — *Confirmed*  
> **Document Status:** **Ratified Baseline (2026-12-25)** — See [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md).  
> **Scope Notice:** Planning-only specification. No application code, APIs, schemas, or dependencies are included.  
> **Baseline Sources:** [UI_UX_AUDIT.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_AUDIT.md), [SCREEN_INVENTORY.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_INVENTORY.md), [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md), [USER_FLOWS.md](file:///d:/WORK/LFT-STRAVA/planning/USER_FLOWS.md), [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md), [SCREEN_TECHNICAL_MAPPING.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_TECHNICAL_MAPPING.md), and 32 exported mockups in `UI-desing/`.

---

## 1. Product Vision

**Build a complete fitness ecosystem connecting physical activities, performance intelligence, social fitness, and intelligent coaching — empowering everyone from first-time walkers to competitive athletes to move consistently, track accurately, compete fairly, and evolve safely.**

LFT-STRAVA pairs an athletic, high-contrast dark experience (**Obsidian Black `#080B09` + Athletic Green `#39E66B`**) with privacy-first architecture, offline-resilient recording, and responsible, transparent performance insights.

---

## 2. Problem Statement

Everyday exercisers and multi-sport athletes currently face four recurring frustrations across existing fitness apps:

1. **Fragmented Tracking Across Sports:** Runners use one GPS app, gym-goers track sets/reps in a notes app or separate tool, and swimmers manually log laps elsewhere — leaving no unified picture of weekly volume or personal consistency.
2. **Unreliable Field Recording:** Poorly handled GPS drops, aggressive OS background-process kills, accidental single-tap stops, and missing offline queues cause athletes to lose workouts recorded in parks, trails, tunnels, or areas with weak cellular coverage.
3. **All-or-Nothing Privacy & Competitive Distrust:** Many social fitness platforms push public exposure by default without clear start/end route masking, granular visibility controls, or fair anti-cheat handling — intimidating beginners and exposing home/work locations.
4. **Overwhelming or Opaque Analytics:** Beginners encounter intimidating pro-only jargon with no guidance, while enthusiasts face paywalled basics or opaque "readiness/AI" scores presented without transparency or non-medical disclaimers.

**LFT-STRAVA solves these problems** by combining unified Hybrid MVP tracking (outdoor GPS + indoor manual sessions), crash- and offline-resilient local recording, privacy-by-default controls, supportive social accountability, and clearly labeled, responsible performance intelligence.

---

## 3. Target Audience

LFT-STRAVA is designed for **everyone**, tiered gracefully so beginners are never overwhelmed and competitive athletes are never constrained:

| Audience Segment | Typical Habits | Key Needs from LFT-STRAVA |
|---|---|---|
| **Beginners** (`Level: New`) | Walking, casual jogging, starter gym routines, consistency goals | Simple onboarding, friendly empty states, clear step/weekly goals, encouraging streaks/badges, strong privacy defaults |
| **Fitness Enthusiasts** (`Level: Mid`) | Regular running/cycling/hiking, gym workouts, occasional swimming, friend challenges | Reliable GPS + offline sync, unified history across 6 sports, splits/trends, social feed & challenges, personal records |
| **Competitive / Pro Athletes** (`Level: Pro`) | Structured training volume, pace/elevation targets, racing PRs, external HR sensors | High-accuracy GPS, clean splits, PR progression, leaderboard integrity, elevation metrics, future wearable integrations |

---

## 4. Product Objectives & Success Measures *(Recommended Targets)*

> **Note:** Target numbers below are **recommended planning KPIs** for post-launch evaluation — not current product guarantees.

| Objective ID | Objective | Proposed Metric / Target | Alignment |
|---|---|---|---|
| **OBJ-01** | **Reliable Activity Recording** | ≥ 99.5% end-to-end started outdoor sessions complete without crash or data loss *(active-recording engineering target: ≥ 99.8% crash-free per `NFR-REL-01`)*; 100% of completed offline sessions queue and sync upon reconnect | Core value & trust |
| **OBJ-02** | **Fast First-Activity Activation** | ≥ 60% of newly registered users complete onboarding and start/log their first activity within 7 days | Onboarding & usability |
| **OBJ-03** | **Hybrid Multi-Sport Adoption** | ≥ 25% of active monthly users log ≥ 2 distinct activity types across outdoor/indoor engines | Hybrid MVP validation |
| **OBJ-04** | **Privacy & Safety Trust** | 100% of shared/feed routes obey `Hide route start and end` when enabled; zero accidental unconfirmed account deletions or location leaks | Privacy-first brand |
| **OBJ-05** | **Sustained Weekly Engagement** | ≥ 40% W1→W4 retention among users who join a challenge or set a weekly goal | Goals, Challenges, Community |
| **OBJ-06** | **Responsible Intelligence** | 100% of experimental performance/AI insights display transparent rationale and non-medical disclaimer | Ethical AI positioning |

---

## 5. User Personas

### Persona 1: **Ananya — The Consistent Beginner**
- **Profile:** 26, software analyst, `Level: New`. Walks daily, started light 2–3 km jogs and beginner gym sessions twice a week.
- **Goals:** Hit 10,000 daily steps, build a 3×/week workout streak, lose intimidation around fitness tracking.
- **Pain Points:** Doesn't want strangers seeing her home route; gets confused by complex metrics like cadence/VO2 max; discouraged by blank charts.
- **Primary LFT-STRAVA Modules:** Onboarding (`Fitness profile`, `Permissions`), `Goals and Progress`, `Walking` / `Running` / `Gym`, `Privacy`, `Achievements`.

### Persona 2: **Hari — The Multi-Sport Enthusiast** *(matches sample user `Hariprasath` / `@hari` in `UI-desing/`)*
- **Profile:** 29, product engineer, `Level: Mid`. Runs 3×/week (~25–30 km/wk), cycles on weekends, occasionally hits the gym or pool.
- **Goals:** Run 10 km under 55 min, complete monthly distance challenges (`50 km December`), compare weekly progress with friends (`Priya`, `Arun`, `Meena`).
- **Pain Points:** Uses separate apps for runs vs. gym workouts; loses GPS in tree-lined parks/subways; wants fair leaderboards and fast social reactions.
- **Primary LFT-STRAVA Modules:** `Home Dashboard`, `Outdoor GPS Tracking`, `Indoor Workout Tracking`, `Activity History & Details`, `Analytics`, `Community`, `Challenges & Leaderboards`, `Notifications`.

### Persona 3: **Priya — The Competitive Athlete** *(matches top-ranked athlete in `UI-desing/`)*
- **Profile:** 31, amateur triathlete/marathoner, `Level: Pro`. Logs high mileage across running, cycling, swimming, and weekend hill hikes.
- **Goals:** Beat personal records (`1 km`, `5 km`, `10 km`, longest ride/swim), monitor 6-week distance trends and pacing consistency, win challenge rankings.
- **Pain Points:** Hates inaccurate distance/split math, single-tap accidental stops mid-workout, or bogus vehicle-assisted entries ruining leaderboards.
- **Primary LFT-STRAVA Modules:** `Outdoor GPS Tracking` (accuracy, splits, elevation), `Swimming`, `Performance Analytics`, `Personal Records`, `Performance Intelligence`, `Leaderboards`, `Connected Devices` (future BLE/wearables).

### Persona 4: **Karthik — The Privacy-Minded Explorer** *(secondary persona)*
- **Profile:** 35, outdoor hiker and recreational cyclist. Explores trails with spotty cellular reception.
- **Goals:** Record hikes reliably offline, discover nearby routes (`Hill climb`), track elevation gain, keep profile private (`Public profile: Off`) while hiding home start/end coordinates.
- **Pain Points:** Apps failing without signal, excessive battery drain on 3-hour hikes, forced public social profiles.
- **Primary LFT-STRAVA Modules:** `Hiking` (offline GPS + elevation), `Explore`, `Privacy and Security`, `Offline Sync Queue`.

---

## 6. Product Scope Overview

### 6.1 Confirmed Hybrid MVP Strategy
LFT-STRAVA adopts a **logically separated dual-engine activity architecture** inside one cohesive app:

```mermaid
flowchart LR
  Selector["Activity Selection (Choose activity.png)"]
  Selector -->|Outdoor GPS Activities| GPS["Outdoor GPS Tracking Engine"]
  Selector -->|Indoor Manual Activities| Manual["Indoor Workout Tracking Engine"]

  GPS --> R["Running (GPS)"]
  GPS --> W["Walking (GPS)"]
  GPS --> C["Cycling (GPS)"]
  GPS --> H["Hiking (GPS + Elevation)"]

  Manual --> G["Gym (Sets, Reps, Weight)"]
  Manual --> S["Swimming (Pool Length, Laps, Distance)"]

  R & W & C & H & G & S --> Unified["Unified Activity Record, History, Goals, Analytics, PRs & Social"]
```

- **Why two engines?** Outdoor GPS activities depend on continuous location sampling, foreground/background OS services, signal-loss recovery, geospatial privacy trimming, and battery tuning. Indoor activities require fast low-friction manual entry (exercise picker, set/rep/weight logging, rest timer, pool-length/lap math) with **zero GPS lock requirements**.
- **Shared downstream layer:** Both engines output standardized activity records consumed by Activity History, Home Dashboard, Goals, Analytics, Personal Records, Challenges *(subject to eligibility rules)*, Achievements, and Community Feed.

### 6.2 In-Scope Product Modules (20 Core Modules + `Explore` Discovery)
1. Authentication and Identity
2. User Onboarding *(includes initial `Fitness goals` setup)*
3. Fitness Profile
4. Home Dashboard
5. Activity Selection
6. Outdoor GPS Tracking
7. Indoor Workout Tracking
8. Activity History
9. Activity Details
10. Performance Analytics *(Basic in `v1.0`; Advanced in `v1.1`)*
11. Personal Records *(Included in `v1.0`, incl. `Longest swim`)*
12. Goals and Progress *(Onboarding + post-onboarding dashboard)*
13. Community and Social Feed *(includes **`Explore`: people discovery & curated routes** in `v1.0`)*
14. Friends and Following
15. Challenges and Leaderboards *(Basic challenges in `v1.0`; advanced leaderboards in `v1.1`)*
16. Achievements and Rewards
17. Notifications
18. Connected Devices *(Health step sync in `v1.1`; BLE/wearables in `Phase 2+`)*
19. Privacy and Security *(Default `500 m`, selectable `200 m / 500 m / 1 km` masking)*
20. AI Fitness Intelligence *(Beyond `v1.0`: `Performance score` in `v1.1`, AI coaching in `Phase 2+`)*

### 6.3 Out-of-Scope for `v1.0` (Summary — see [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md))
- Health step synchronization (`Apple Health` / `Health Connect`) — **`v1.1`**
- Advanced leaderboards, expanded challenge features, interactive charts, and `Performance score` — **`v1.1`**
- AI coaching, wearable integrations (BLE / watch clouds / auto-lap / open-water swim), advanced GPS intelligence, route navigation, offline map tiles, live safety beacon, and advanced training insights — **`Phase 2+`**
- Clubs, paid subscriptions, marketplace, direct messaging — **`Phase 2+`**

---

## 7. User Roles, Experience Tiers & Permissions Summary

LFT-STRAVA strictly separates **authorization roles (IAM)** from **user profile experience tiers** (`New` / `Mid` / `Pro` on `Fitness profile.png`):

- **IAM Authorization Roles (4):** `guest` (unauthenticated), `user` (standard authenticated account), `moderator` (UGC & flagged-entry triage), `admin` (platform operator).
- **Profile Experience Tiers (Personalization only — zero security privilege difference):** `Registered User` (`level: new`), `Fitness Enthusiast` (`level: mid`), `Athlete` (`level: pro`).

| Role / Label | Type | Key Capabilities / Restrictions |
|---|---|---|
| **Guest** (`guest`) | IAM Role | View `Splash`/`Welcome`/Auth screens, initiate signup/login/password reset. Cannot access user data, record activities, or browse private/community content. |
| **Registered User** (`user`, `level: new`) | IAM Role + Tier | Full access to core recording (6 Hybrid MVP activities), own history, goals, basic analytics/PRs, Explore, privacy controls, data export (`v1.1`), account deletion, social actions (respecting privacy), basic challenges. |
| **Fitness Enthusiast** (`user`, `level: mid`) | IAM Role + Tier | Identical security permissions to `Registered User`; supports future intermediate personalization. |
| **Athlete** (`user`, `level: pro`) | IAM Role + Tier | Identical security permissions to `Registered User`; supports future competitive personalization without granting moderator/admin rights. |
| **Community Moderator** (`moderator`) | IAM Role | Review reported posts, comments, profiles, and flagged entries; hide/remove violating content; **cannot** view masked home coordinates, adjudicate own entries, or delete user accounts. |
| **Platform Administrator** (`admin`) | IAM Role | Manage challenge catalog, badge definitions, configuration, moderator assignments, suspensions/appeals, account-deletion fulfillment, and audit logs. Private health/location payloads remain strictly access-controlled and audited. |

---

## 8. Product Constraints & Assumptions

1. **Cross-Platform Parity:** Core tracking, privacy, offline sync, and social flows must work consistently on both Android and iOS while honoring OS conventions (`HealthKit` vs. `Health Connect`, `Sign in with Apple`, Android foreground service vs. iOS Live Activity).
2. **Design Baseline Integrity:** Existing 32 exported mockups in `UI-desing/` represent the approved visual baseline, though critical missing navigation/state screens identified in [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md) must be designed before implementation.
3. **Brand & Aesthetic:** Retain `#080B09` Obsidian Black + `#39E66B` Athletic Green + `#151C17` elevated cards (per [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md)), resolving the `Splash.png` contrast defect prior to release.
4. **Ethical AI & Non-Medical Positioning:** Any computed fitness score or insight (e.g., `Performance score · Experimental` in `Performance intelligence.png`) must be explicitly labeled experimental, explain its basis, and display *"Not a medical measure."*
5. **No Pre-committed Tech Stack:** External SDK choices (map provider, charting library, push service, cloud backend) remain open pending owner approval in [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md).

---

## 9. PRD Document Suite Navigation

| Document | Contents |
|---|---|
| [PRODUCT_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_REQUIREMENTS.md) *(this file)* | Vision, problem, audience, objectives, personas, scope overview, roles |
| [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md) | Detailed breakdown of all 20 modules, `FR-*` requirements, edge cases, and 32-screen-to-feature mapping |
| [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md) | P0 / P1 / P2 / P3 prioritization matrix, rationale, and MVP release boundaries |
| [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md) | Full functional specs for Running, Walking, Cycling, Hiking, Gym, and Swimming |
| [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md) | Performance, reliability, security, privacy, anti-cheat, accessibility, battery, offline, observability |
| [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md) | Testable Given/When/Then acceptance criteria and critical edge cases |
| [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md) | Confirmed decisions, recommended decisions, unresolved questions, owner approval log |
