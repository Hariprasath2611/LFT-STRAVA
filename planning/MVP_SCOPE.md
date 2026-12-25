# LFT-STRAVA — Hybrid MVP Scope & Feature Prioritization

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Confirmed Strategy:** **HYBRID MVP** (Outdoor GPS: Running, Walking, Cycling, Hiking | Indoor Manual: Gym, Swimming)  
> **Status:** **Ratified by Product Owner (2026-12-25)** — Consolidated in [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md).  

---

## 1. Prioritization Principles

Every feature is evaluated against six guiding product principles:

1. **Reliable Core Recording First:** Nothing ships before outdoor GPS recording and indoor workout logging save accurately without crashes or data loss.
2. **Offline-First by Design:** Parks, trails, gyms, and pools frequently lack reliable cellular signal — recording and saving must work offline with guaranteed sync later.
3. **Privacy-by-Default:** Visibility rules, start/end route masking, and store-mandated account deletion are launch requirements, **not** post-launch patches.
4. **GPS Accuracy & Battery Efficiency:** Outdoor tracking must balance precision (`±m`) with real-world battery survival on multi-hour rides and hikes.
5. **Supportive Social Without Distraction:** Social features amplify core fitness habits, so basic feed/reactions/comments/friends ship early while heavier community tools wait.
6. **Responsible, Validated Intelligence:** Experimental performance scores and AI coaching must be transparent, explainable, and non-medical — simple deterministic rules before ML/AI coaching.

---

## 2. Priority Definitions

| Priority | Label | Meaning | Release Target |
|---|---|---|---|
| **P0** | **Essential for MVP** | Core recording, offline reliability, privacy/compliance, basic history, dashboard, and auth required to launch safely | **MVP Launch (v1.0)** |
| **P1** | **Important Enhancement** | High-value UX depth, full social/challenge ecosystem, charts, goals CRUD, PRs, health sync, and explainable score | **v1.1 / Early Fast-Follow** *(or select subset into v1.0 if capacity allows)* |
| **P2** | **Phase 2** | Hardware sensors, richer training/routing tools, adaptive plans, moderation scale | **Phase 2** |
| **P3** | **Future Possibilities** | Advanced ecosystem, AI coaching, third-party watch clouds, monetization | **Future Roadmap** |

---

## 3. Master Feature Prioritization Matrix (20 Modules)

| # | Module | **P0 — Essential for MVP** | **P1 — Important Enhancement** | **P2 — Phase 2** | **P3 — Future** |
|---:|---|---|---|---|---|
| 1 | **Authentication & Identity** | Email/password signup & login, password visibility, Forgot/Reset password, Change password, session refresh, logout w/ unsynced check, **in-app account deletion**, Google Sign-In & Sign in with Apple *(iOS parity)* | Email verification reminder, account-linking prompt for matching OAuth emails | Biometric app unlock (`Face ID` / `Touch ID`), active device/session management | Passkeys / SSO / enterprise team accounts |
| 2 | **User Onboarding** | `Splash` auth-gate (fixed contrast), `Welcome`, `Fitness profile` (tier, units, preferred sports, pre-filled name), **initial `Fitness goals` setup (skippable)**, `Permissions` primer + Location-denied recovery | Step progress indicator, contextual Day-1 coaching tooltips | Personalized starter goal suggestions based on level | Guided interactive first-workout walkthrough |
| 3 | **Fitness Profile** | Own profile view (`Profile`), `Edit profile` (name, username, bio, avatar w/ monogram fallback), `km`/`mi` conversion, `Settings` gear icon | Avatar crop/zoom tool, email change re-verification banner, unsaved-change dialog | Bio links, favorite gear (shoes/bikes) tracking | Athlete verification / coach profiles |
| 4 | **Home Dashboard** | Weekly summary hero card, active time & count across all 6 sports, latest activity card, suggested challenge preview card, quick-start / `Record` tab, cached offline load, Day-1 empty state, bell icon & history entry | Daily steps card *(enabled in `v1.1` with Health sync)*, analytics teaser polish | Customizable dashboard card order | Adaptive home widgets (iOS/Android home screen) |
| 5 | **Activity Selection** | Dual-engine 2×3 picker (4 Outdoor GPS + 2 Indoor Manual) w/ icons, contextual GPS readiness (outdoor only), close/back button, remember last sport | Sport-specific quick settings shortcut | Pre-workout BLE sensor status pill | Custom activity types (e.g., yoga, rowing, trail run) |
| 6 | **Outdoor GPS Tracking** | **Running, Walking, Cycling, Hiking** GPS engines; live timer/distance/pace or speed/elevation; pause/resume; `GPS signal lost` recovery; background tracking (Foreground Service / Live Activity); screen lock; **confirm/hold to finish + discard**; crash-resilient local log; offline save & retry queue; summary | Auto-pause toggle, audio lap cues (`Every 1 km`), full-screen interactive map mode, share-card preview | Route-following overlay, offline map tile downloads, live safety beacon | Turn-by-turn voice navigation, group live tracking |
| 7 | **Indoor Workout Tracking** | **Gym** (manual session, exercise picker + custom exercises, sets, reps, weight, rest timer, duration, edit/delete) & **Swimming** (pool session, pool length, lap counter, auto distance, duration, edit/delete); 100% offline & zero GPS | Pre-built workout templates (Gym), rest timer background notification, stroke-type tags (Swim) | Superset/circuit grouping, plate calculator, BLE HR overlay during indoor sessions | Wearable auto-rep/auto-lap detection, pool watch sync, form-check CV |
| 8 | **Activity History** | Chronological merged list (synced + local `pending`/`failed`), sport-type filter chips, manual `Retry sync`, pagination | Date range picker, search by title/notes, bulk sync status view | Calendar / heatmap view, gear filter | Export individual GPX/TCX directly from history |
| 9 | **Activity Details** | Back/overflow header, sport-specific layout (route+splits for GPS; exercises/sets for Gym; pool/laps for Swim), **all splits** shown, **static labeled pace/elevation charts (w/ axes & units)**, edit title/notes/privacy, delete w/ confirmation, PR tag | Interactive pace/elevation charts w/ tap tooltips & zoom, route zoom & privacy preview (*"What others see"*), custom share card | Comparison against previous run on same route, perceived-effort notes | GPX file import/export, photo gallery attachments |
| 10 | **Performance Analytics** | **Basic `Week` / `Month` segmented KPI summary** (duration, workout count, distance) across all 6 sports + **static labeled charts (w/ axes & units)** | Advanced analytics, interactive bar charts w/ tap tooltips, sport-specific filter, Gym volume trend | `Year` view, period-over-period comparisons (`+12% vs last month`), training-load zones | Predictive race-time estimates, seasonal macrocycles |
| 11 | **Personal Records** | Auto-detect & display core PRs (`1 km`, `5 km`, `10 km`, longest run/walk/ride/hike/**swim**) w/ units, date, and source activity link; recompute on delete | Gym PRs (heaviest weight / est. 1RM per exercise), sport-filtered PR view | Segment / route PRs, rolling best efforts | Age-group & global percentile benchmarks |
| 12 | **Goals and Progress** | **Available during onboarding AND post-onboarding dashboard**; view active goals (`Weekly distance`, `Monthly workouts`, `Custom time/distance`), progress bars w/ units, **Create / Edit / Delete Goal** sheet | `Daily steps` goal *(enabled in `v1.1` with Health step sync)*, near-completion nudges | Streak-protection rest days, adaptive goal suggestions | Shared friend/family accountability goals |
| 13 | **Community & Social Feed** | Paginated feed w/ `Feed` / `Friends` / `Challenges` sub-tabs, **3 separate interactive buttons** (`Like`, `Comment`, `Share`), `Comments and reactions` thread (`Like`/`Fire`/`Clap`), delete own comment, **Report / Block** moderation, masked routes, timestamps; **`Explore` people discovery & curated routes** | Rich route thumbnail snapshots, optimistic reaction queue, keyboard-safe composer polish, empty feed discovery, full nearby route discovery | Activity photos, `@mentions`, reply threading, mute user, route navigation | Clubs/local groups, event RSVPs, moderated community boards |
| 14 | **Friends & Following** | People search (also via `Explore`), `Following` / `Followers` toggle, explicit follow/follow-back buttons, private-profile follow request approval, block list | Public / Friend Profile screen, suggested friends | QR-code / invite-link friend add | Contacts matching (opt-in hashed), club teammate discovery |
| 15 | **Challenges & Leaderboards** | **Basic challenges** (`50 km December`-style catalog, join/leave, progress bar w/ units, eligible-sport rollup, basic participant standing w/ `You` highlight & `Show on leaderboards` privacy) | **Advanced leaderboards** (`Friends` vs `All` scope, podium/filters, pagination), expanded challenge features (filters: `Active`/`Joined`/`Upcoming`/`Completed`, rules modal, daily pace chart & needed/day math) | User-created private friend challenges, team challenges | Sponsored brand challenges, physical/partner rewards |
| 16 | **Achievements & Rewards** | Core earned milestone badges (`First 5 km`, `First workout`, `7-day streak`, `100 km total`, finisher badge) w/ icons, dates, `Records` link (fixed crop artifact) | Locked / in-progress preview badges, unlock celebration modal | Tiered bronze/silver/gold badges, multi-sport streak badges | Seasonal badge collections, shareable trophy case |
| 17 | **Notifications** | `Home` bell icon + unread badge, unified inbox merging **local offline `Sync pending` card**, read/unread indicator, timestamps, safe deep links, global `Notifications` toggle | Push delivery (FCM/APNs), `Mark all read`, per-category toggles (Social / Goals / Challenges) | Digest summaries (weekly recap push), quiet hours | Smart contextual timing (best time to work out) |
| 18 | **Connected Devices** | *(UI slot deferred or hidden until `v1.1`)* | **Health step synchronization** (`Apple Health` / `Health Connect`), manual `Sync now`, last-synced timestamp, status dots, deduplication & revocation recovery | **BLE pairing & scan** (`Heart rate strap`, cycling cadence/speed sensors), live HR metric card | Cloud wearable sync (**Garmin, Polar, Coros, Fitbit, Apple Watch / Wear OS companion apps**) |
| 19 | **Privacy & Security** | Default `Activity visibility` (`Everyone`/`Followers only`/`Only me`), **`Hide route start and end`** (server-side masking, **default `500 m`, user-selectable `200 m / 500 m / 1 km`**), `Show on leaderboards`, `Public profile`, native Switch controls, `Reduce motion`, **Terms/Privacy Policy**, **Delete Account** | **User Data Export** (JSON/CSV/GPX), *"Preview masked route"*, blocked-users UI | Granular per-metric hiding (hide pace/HR/map separately), stealth/vacation mode | End-to-end encrypted private journal entries |
| 20 | **AI Fitness Intelligence** | **Feature-flagged / deferred beyond `v1.0`** *(if previewed later, always show `Experimental` + *"Not a medical measure."*)* | Rule-based **`Performance score · Experimental`** (deterministic, explainable), 6-week consistency & distance trend, `"How is this calculated?"` sheet | **AI coaching**, advanced training insights, multi-sport load balance | Adaptive multi-week training plans, conversational AI fitness coach (validated, opt-in) |

---

## 4. Key Prioritization Rationale

| Decision | Why It Was Placed Here |
|---|---|
| **All 6 Hybrid MVP activities are P0 (with clean dual engines)** | Confirmed product strategy. Outdoor GPS (4 sports) and Indoor Manual (Gym + Swimming) are both essential to prove the *"every run, ride and rep"* value proposition, while deferring expensive BLE/auto-lap hardware work to P2/P3. |
| **Offline Recording, Crash Recovery & Sync Queue are P0** | A fitness app that loses a completed 10 km run or 2-hour hike destroys trust permanently. Local-first save + retry queue is far cheaper to build from day one than to retrofit. |
| **Account Deletion, Route Masking & Report/Block are P0** | Apple App Store & Google Play Store **require** account deletion and UGC reporting/blocking for launch approval; route masking is foundational to LFT-STRAVA's privacy-first brand. |
| **`BLE` sensors & third-party watch clouds are P2 / P3** | Hardware testing across BLE straps/watches and third-party OAuth partnerships (Garmin/Coros/Polar) multiply QA time and delay core launch. Ship reliable phone-native tracking + HealthKit/Health Connect step sync first. |
| **AI Coaching is P3; Rule-Based Score is P1** | Unvalidated AI health/training advice carries safety and trust risk. Launching an explainable, deterministic rule-based score (`Experimental` + *"Not a medical measure."*) in P1 lets LFT validate real user data quality before investing in ML/LLM coaching. |
| **Full Challenge Filters, Friends-only Leaderboard & Data Export are P1** | Core challenge join/progress/leaderboard works cleanly in MVP; deeper filter UX, data-export packaging, and custom share cards enhance retention immediately after core tracking stability is proven. |
| **Navigation Chrome & Critical Gap Fixes are P0** | Without back buttons, `Settings`/`Notifications` triggers, separated social buttons, and `Finish` confirmation, the app fails basic usability testing regardless of feature count. |

---

## 5. MVP Release Boundaries

### Included in MVP Release (`v1.0` — Ratified P0)
- Email/password auth + **Google and Apple OAuth** + Forgot/Change password + Account Deletion
- Onboarding (`Splash`, `Welcome`, `Fitness profile`, **initial `Fitness goals` setup**, `Permissions` + denied recovery)
- `Home` dashboard (all 6 sports aggregated) + `Notifications` inbox (with offline sync merge)
- `Choose activity` dual-engine router
- **Outdoor GPS Engine:** Running, Walking, Cycling, Hiking (background, screen lock, GPS loss recovery, crash recovery, offline save/sync, confirm finish/discard, summary; *minimum iOS version & Live Activity fallback pending technical evaluation*)
- **Indoor Manual Engine:** Gym (exercises/sets/reps/weight/rest timer) & Swimming (pool length/laps/distance/duration) — offline-first
- `Activity History` list + `Activity Details` (sport-appropriate, full splits, static labeled charts w/ axes & units, edit/delete/privacy)
- **Basic `Analytics`** (`Week`/`Month`, static labeled charts) + **Core `Personal Records`** (incl. `Longest swim`) + **`Goals`** (onboarding + dashboard CRUD) + Core `Achievements`
- Core `Community` (social feed w/ 3 separate buttons, comments/reactions, friends/following, Report/Block)
- **Basic `Challenges`** (catalog, join/leave, progress bar w/ units, basic standings w/ privacy enforcement)
- **`Explore`** (**people discovery and curated routes**)
- `Privacy` & `Settings` (visibility, server-side route masking **default `500 m`, selectable `200 m / 500 m / 1 km`**, `km`/`mi` & `kg`/`lb`, `Reduce motion`, Terms/Privacy, account management)

### Deferred to `v1.1` (Fast-Follow P1)
- Health step synchronization (`Apple Health` / `Health Connect`) & `Daily steps` UI
- Advanced leaderboards & expanded challenge features
- Advanced analytics, interactive tooltip charts & deterministic `Performance score · Experimental`
- Remote push delivery (FCM/APNs) & Data Export (JSON/CSV/GPX)

### Explicitly Excluded from `v1.0` & `v1.1` (`Phase 2+`)
- ❌ AI coaching & advanced training insights (`Phase 2+`)
- ❌ Wearable integrations: BLE heart-rate/cadence sensors & third-party watch clouds (`Garmin`, `Polar`, `Coros`, `Fitbit`, `Apple Watch` / `Wear OS`) (`Phase 2+`)
- ❌ Advanced GPS intelligence, route navigation & offline downloadable map tiles (`Phase 2+`)
- ❌ Automated watch swim-lap detection / gym auto-rep detection / open-water GPS swim (`Phase 2+`)
- ❌ Live safety beacon / group live tracking (`Phase 2+`)
- ❌ Clubs, events, direct messaging, paid subscriptions, or marketplace (`Phase 2+`)

---

## 6. MVP Exit Criteria (Go / No-Go Gate)

MVP is ready for beta/launch only when:
1. All **P0 Critical gaps** in [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md) are resolved in design and implementation.
2. Both engines pass real-device field tests (iOS + Android): outdoor runs/rides/hikes with screen locked & airplane mode, plus offline Gym & Swimming sessions.
3. All **P0 acceptance criteria** in [PRODUCT_ACCEPTANCE_CRITERIA.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_ACCEPTANCE_CRITERIA.md) pass QA.
4. App Store & Play Store privacy, Sign in with Apple, UGC moderation, and account deletion checks pass review.
