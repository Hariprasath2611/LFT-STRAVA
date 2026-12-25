# LFT-STRAVA — Non-Functional Requirements, Privacy, Security & Anti-Cheat

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Important Notice:** All numeric thresholds and targets below are **recommended planning targets** for architecture and QA validation — **not** existing product guarantees or SLA commitments.

---

## 1. Quality Requirements (12 Categories)

### 1.1 Performance
- **NFR-PERF-01:** Cold app launch to interactive `Home` (using cached snapshot) or `Welcome` screen — *Recommended target:* `≤ 2.5 s` (p95 on mid-tier Android/iOS).
- **NFR-PERF-02:** Tab switches and navigation transitions — *Recommended target:* `≤ 250 ms` perceived response; maintain `60 fps` scrolling in `Activity History` and `Activity feed`.
- **NFR-PERF-03:** Live timer & metric updates on `Live tracking` render smoothly (`1 Hz`) using tabular numerals with zero dropped frames during route redraws.
- **NFR-PERF-04:** Standard backend API reads (feed page, home summary, activity details) — *Recommended target:* `≤ 400 ms` (p95 under normal load).

### 1.2 Reliability
- **NFR-REL-01:** Crash-free mobile session rate — *Recommended target:* `≥ 99.5%` overall and `≥ 99.8%` during active workout recording.
- **NFR-REL-02:** Zero silent loss of recorded workouts: active outdoor GPS tracks and indoor drafts persist incrementally to local storage; completed sessions commit atomically before upload.
- **NFR-REL-03:** Backend core ingestion & auth service availability — *Recommended target:* `≥ 99.5%` for MVP beta (`≥ 99.9%` post-growth target).
- **NFR-REL-04:** Graceful recovery from transient GPS dropouts, OS app kills, incoming phone calls, and battery shutdowns.

### 1.3 Scalability
- **NFR-SCAL-01:** Design storage, pagination (cursor-based), and aggregation pipelines so lists (`Activity History`, `Activity feed`, `Leaderboard`, `Notifications`) never fetch unbounded datasets.
- **NFR-SCAL-02:** Compress/simplify route polylines for feed/card thumbnails while preserving full-resolution telemetry separately for detail/analytics calculations.
- **NFR-SCAL-03:** Pre-aggregate weekly/monthly totals and challenge leaderboards incrementally on activity save/edit/delete instead of scanning raw trackpoints on every read.
- **NFR-SCAL-04:** Target MVP architecture headroom — *Recommended planning baseline:* smoothly support `10,000+` users and `100,000+` activities without schema redesign, scaling horizontally thereafter.

### 1.4 Security
- **NFR-SEC-01:** Encrypt all data in transit (`TLS 1.2+` / `HTTPS` only; reject cleartext HTTP).
- **NFR-SEC-02:** Encrypt sensitive data at rest (server databases, object storage backups, and password hashes using modern slow adaptive hashing).
- **NFR-SEC-03:** Store authentication tokens strictly in OS encrypted storage (`iOS Keychain` / `Android Keystore`) — never in plaintext local preferences or logs.
- **NFR-SEC-04:** Enforce authorization server-side on **every** endpoint (prevent horizontal IDOR access to private activities, masked coordinates, profiles, or comments).
- **NFR-SEC-05:** Apply rate limiting and brute-force protection on auth, password-reset, search, comment, and report endpoints.
- **NFR-SEC-06:** Validate all uploaded avatars and user inputs server-side (MIME/size limits, strip image EXIF/GPS metadata on upload!).

### 1.5 Privacy
- **NFR-PRIV-01:** Enforce `Privacy-by-Default` principles — never expose unmasked home/work start-and-end coordinates to other users when `Hide route start and end` is enabled.
- **NFR-PRIV-02:** Collect only data necessary for requested features (data minimization); request OS permissions contextually (`Location` only when outdoor sport is selected/primed — never for `Gym`/`Swimming`).
- **NFR-PRIV-03:** Provide transparent privacy notices, accessible `Terms of Service` & `Privacy Policy`, in-app **data export**, and in-app **account deletion** aligned with GDPR/DPDP/App Store/Play Store rules.
- **NFR-PRIV-04:** Never sell raw user GPS location trails or personal health metrics to third parties.

### 1.6 Accessibility
- **NFR-A11Y-01:** Meet **WCAG 2.1 AA** contrast minimums (`≥ 4.5:1` body text, `≥ 3.0:1` large display/UI components) — resolving the `Splash.png` contrast failure (`~1.6:1`) before launch.
- **NFR-A11Y-02:** Minimum interactive touch target: **`44 × 44 pt` (iOS) / `48 × 48 dp` (Android)** — critical for `Activity feed` buttons and workout controls.
- **NFR-A11Y-03:** Never communicate state by color alone (pair `#39E66B` / `#FFB547` with icons, labels, borders, or Switch thumb position).
- **NFR-A11Y-04:** Support **VoiceOver (iOS)** and **TalkBack (Android)** with meaningful labels announcing metric units (e.g., *"Pace 5 minutes 38 seconds per kilometre"*), plus Dynamic Type scaling up to `200%` without clipping core text.
- **NFR-A11Y-05:** Honor both OS system Reduce Motion and LFT-STRAVA's in-app `Reduce motion` toggle (`Settings.png`).

### 1.7 Battery Efficiency
- **NFR-BAT-01:** Outdoor GPS tracking battery drain — *Recommended target:* `≤ 6–8% per hour` for **Running/Cycling** (high-precision GPS, screen mostly off) and `≤ 4–5% per hour` for **Hiking/Walking** (battery-optimized interval).
- **NFR-BAT-02:** Immediately throttle or pause high-frequency GPS polling during `Paused` state and stop all location listeners when session is saved/discarded.
- **NFR-BAT-03:** Batch network syncs and background analytics uploads instead of waking the radio continuously.
- **NFR-BAT-04:** Provide clear Android OEM battery-optimization guidance when users record long outdoor sessions so OS power managers do not silently kill tracking.

### 1.8 Offline Functionality
- **NFR-OFF-01:** Full offline capability for: starting/pausing/resuming/finishing/saving all **4 Outdoor GPS activities** and **2 Indoor Manual activities**, browsing cached `Home`, `Activity History`, `Activity Details`, `Profile`, `Goals`, and `Notifications` (`Sync pending` count).
- **NFR-OFF-02:** Persistent upload queue supporting states `pending`, `uploading`, `failed`, and `synced` with automatic exponential-backoff retry on reconnect.
- **NFR-OFF-03:** Idempotency keys on every workout creation request so network drops mid-upload **never create duplicate activities**.

### 1.9 Data Consistency
- **NFR-DATA-01:** Store all physical quantities in canonical SI units internally (`meters`, `seconds`, `kilograms`) and convert only at presentation time (`km`/`mi`, `m`/`ft`, `kg`/`lb`) to eliminate rounding drift.
- **NFR-DATA-02:** Recompute derived aggregates (`Home` totals, `Analytics`, `Goals`, `PRs`, `Challenge progress`, `Leaderboard`) deterministically whenever an activity is saved, edited, deleted, or flagged.
- **NFR-DATA-03:** Use explicit activity local timezone + UTC timestamp so streaks, daily step goals, and challenge cutoff dates are fair across travelers.
- **NFR-DATA-04:** Deduplicate imported Health platform workouts/steps against native LFT-STRAVA sessions.

### 1.10 Cross-Platform Compatibility
- **NFR-PLAT-01:** Feature parity across **Android** (recommended baseline: Android 10 / API 29+) and **iOS** — **Minimum iOS deployment target: *Pending Technical Evaluation (`Q-18`)*** *(do not finalize arbitrarily; evaluate `iOS 15.x` reach + Background Location fallback vs. `iOS 16.1+` native Live Activities / Dynamic Island compatibility)*.
- **NFR-PLAT-02:** Support small phones (`360 × 640 dp`) through large modern phones (`430 × 932 pt`), respecting notches, Dynamic Island, home indicators, and Android edge-to-edge/gesture bars.
- **NFR-PLAT-03:** Honor OS-specific integrations and conventions: `Apple Health` vs. `Health Connect`, `Sign in with Apple`, Android hardware Back button vs. iOS edge swipe, Android Foreground Service vs. iOS Live Activity.

### 1.11 Maintainability
- **NFR-MNT-01:** Keep **Outdoor GPS Engine**, **Indoor Manual Engine**, and **Shared Activity/Sync Layer** cleanly decoupled so new sports (e.g., Rowing, Trail Run) or wearable sources can be added without rewriting existing trackers.
- **NFR-MNT-02:** Centralize design tokens (`#080B09`, `#39E66B`, spacing, typography, radii) and reusable UI components matching [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md).
- **NFR-MNT-03:** Maintain automated unit tests for critical math (geodesic distance, pace/speed, splits, unit conversions, privacy masking radius, challenge progress, Gym volume, Swim distance) and integration tests for offline sync & privacy enforcement.

### 1.12 Observability
- **NFR-OBS-01:** Capture non-PII crash reporting, ANR/freeze diagnostics, and structured error logs (no raw passwords, tokens, or unmasked GPS home coordinates in logs!).
- **NFR-OBS-02:** Track operational telemetry: GPS acquisition latency, GPS dropout rate, offline queue depth/retry failure rate, API latency/error rates, sync success rate, push delivery rate.
- **NFR-OBS-03:** Maintain immutable audit logs for administrative and moderation actions (content removal, leaderboard entry review, account deletion fulfillment).

---

## 2. Privacy, Security & Anti-Cheat Requirements

### 2.1 Activity Visibility Tiers

| Tier | Who Can View Activity? | Route Map Exposure | Feed Appearance |
|---|---|---|---|
| **Only me (Private)** | Owner only | Owner sees full unmasked route | Never appears in feed/search/profiles |
| **Followers only** *(Recommended default)* | Owner + approved followers | **Masked** start/end if toggle is `On` | Appears only to approved followers |
| **Everyone (Public)** | Any authenticated user | **Masked** start/end if toggle is `On` | Eligible for public profile / Explore (subject to `Public profile`) |

- Note: `Public profile: Off` prevents strangers from browsing the user's profile or following without approval (`Requested` state).
- Changing default visibility or toggling `Hide route start and end` should offer clear guidance on whether it applies retroactively (recommend masking **immediately** for all non-owner reads when `Hide route start and end` is turned `On`).

### 2.2 Start & End Location Masking
- **Server-side enforcement:** Strip coordinates falling inside the configured privacy radius (**default `500 m`, user-selectable `200 m`, `500 m`, or `1 km`**, `CONF-13`) from **both the start and end** of the polyline before sending route data or generating thumbnails for any viewer ≠ owner.
- **Short-route safety:** If an entire activity falls inside the masking radius (e.g., short loop around the block starting/ending at home), hide the route geometry entirely for other viewers while retaining aggregate distance/duration.
- **Image EXIF safety:** Automatically strip EXIF GPS tags from uploaded profile photos (and future activity photos).

### 2.3 User Data Export & Account Deletion
- **Data Export (`P1`):** Authenticated users can request a portable export of their profile, activity summaries, Gym/Swim logs, and GPS tracks (JSON/CSV/GPX) via email link or in-app download after re-authentication.
- **Account Deletion (`P0` — Store Compliance):**
  - Accessible in-app (`Settings → Account → Delete account`).
  - Clear explanation of permanent removal (profile, activities, goals, social posts, comments, challenge entries).
  - Recommended cooling/grace window (*e.g., optional immediate deactivation + permanent purge within 30 days*, compliant with store/regional laws — confirm in `PRODUCT_DECISIONS.md`).
  - Revoke active sessions, push tokens, and connected health sync tokens immediately upon deletion.

### 2.4 Permission Management & Secure Authentication
- Just-in-time contextual permission prompts; never block app entry on denied permissions.
- In-app links to OS Settings when permissions are permanently denied.
- Strong password rules, OAuth verification, refresh-token rotation, automatic revocation on logout/password change, and strict API-level access control.

### 2.5 GPS Anomaly Detection & Anti-Cheat *(Fairness-First Policy)*

> **Core Principle:** **NEVER automatically ban, suspend, shame, or permanently penalize a user based on a single GPS anomaly.** Urban canyons, tall buildings, tunnels, phone glitches, and indoor transitions routinely cause isolated spikes.

1. **Detection Signals (Advisory Flags):**
   - Impossible instantaneous speed spikes or teleport jumps between consecutive GPS points.
   - Sustained average speed far exceeding sport-plausible thresholds (e.g., highway-speed `Running`, `Walking`, or `Hiking` entries).
   - Unrealistic GPS altitude/elevation jumps (`+2,000 m` in 1 minute).
   - Duplicate/overlapping timestamps across simultaneous activities claiming the same distance twice.
2. **Proportional Response Workflow:**
   - **Step 1 — Point Filtering:** Silently smooth/exclude isolated glitch points from distance/pace calculations (keep raw note privately if needed).
   - **Step 2 — Soft Flag (Non-Punitive):** If an entire session looks statistically implausible for a **public leaderboard**, mark the entry `Under review — excluded from public podium temporarily` and **politely inform the owner privately** (e.g., *"Looks like GPS interference or a vehicle may have affected this activity. Change sport type or request review."*).
   - **Step 3 — User Self-Correction:** Let the user easily **trim**, **switch activity type** (e.g., accidentally left on `Running` during a `Cycling` ride), or **keep private (`Only me`)**.
   - **Step 4 — Human Review / Appeal:** Escalate only repeat/confirmed abuse to a **Community Moderator** or **Platform Administrator** with full appeal support.
3. **Leaderboard Integrity:**
   - Only **verified, eligible** activities count toward public challenge podiums; `Show on leaderboards: Off` users remain hidden from rankings without losing personal badge eligibility.
   - Manual Indoor sessions (`Gym`, `Swimming`) are ineligible for GPS distance leaderboards unless a challenge explicitly allows manual sessions.

### 2.6 Reporting & Moderation
- Users can **Report** abusive/spam/impersonation/unsafe posts, comments, profiles, or suspicious leaderboard entries (selecting a concise reason).
- Users can **Block** any other user (immediately hides mutual feed items, comments, search presence, and follow state).
- **Community Moderators** triage a report queue with documented actions (`Dismiss`, `Hide content`, `Request sport fix`, `Escalate account`).
- Provide an automated **first-response safety rate limit** against comment spam/bot flooding.

---

## 3. Authorization Roles (IAM) & Experience Tiers Matrix

*(Refined per `PRODUCT_VALIDATION_REPORT.md` §4 & `REC-04`: **4 IAM authorization roles** govern security, while `New` / `Mid` / `Pro` are profile personalization tiers sharing identical `user` security privileges.)*

| Capability | `guest` | `user` (`new`/`mid`/`pro`) | `moderator` | `admin` |
|---|:---:|:---:|:---:|:---:|
| View `Splash` / `Welcome` / Auth | ✅ | — | — | — |
| Record / Log 6 Hybrid MVP activities | ❌ | ✅ | ✅ *(own)* | ✅ *(own)* |
| Manage own Profile, Goals, Privacy, Data | ❌ | ✅ | ✅ *(own)* | ✅ *(own)* |
| Delete own account (`v1.0`) & export data (`v1.1`) | ❌ | ✅ | ✅ *(own)* | ✅ *(own)* |
| Interact socially (respecting visibility/blocks) | ❌ | ✅ | ✅ | ✅ |
| Join challenges & view eligible standings | ❌ | ✅ | ✅ | ✅ |
| Report content & block users | ❌ | ✅ | ✅ | ✅ |
| Review report queue / hide violating UGC | ❌ | ❌ | ✅ *(not own)* | ✅ |
| Review flagged leaderboard entries | ❌ | ❌ | ✅ *(not own)* | ✅ |
| View users' masked home GPS coordinates | ❌ | ❌ | ❌ | ❌ *(strictly restricted)* |
| Manage challenges, badges, config & bans | ❌ | ❌ | ❌ | ✅ |
| Assign/revoke Moderator roles & audit logs | ❌ | ❌ | ❌ | ✅ |
