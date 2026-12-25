# LFT-STRAVA — Product Acceptance Criteria

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Format:** Testable **Given / When / Then** criteria aligned with [FEATURE_SPECIFICATION.md](file:///d:/WORK/LFT-STRAVA/planning/FEATURE_SPECIFICATION.md), [MVP_SCOPE.md](file:///d:/WORK/LFT-STRAVA/planning/MVP_SCOPE.md), [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md), and [NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/NON_FUNCTIONAL_REQUIREMENTS.md).  
> **Legend:** `[P0]` = Required for MVP Go-Live · `[P1]` = Required for v1.1 enhancement.

---

## 1. Authentication & Onboarding

- **AC-AUTH-01 `[P0]` — Email Registration:** *Given* a guest on `Create account`, *When* they submit a valid name, unique email, and strong password, *Then* the account is created, tokens are stored in OS secure storage, and they proceed to `Fitness profile` with `Name` pre-filled.
- **AC-AUTH-02 `[P0]` — Invalid/Duplicate Login & Signup Errors:** *Given* invalid credentials on `Log in` or an existing email on `Create account`, *When* submitted, *Then* an inline accessible error appears without revealing sensitive account enumeration details on login, and the submit button leaves loading state.
- **AC-AUTH-03 `[P0]` — OAuth Sign-In:** *Given* a user on `Log in`, *When* they complete Google or Apple Sign-In (iOS parity mandatory), *Then* valid sessions land on `Home` (returning) or `Fitness profile` (new user). Cancelling OAuth returns cleanly without crash or false error.
- **AC-AUTH-04 `[P0]` — Password Recovery & Change:** *Given* a user tapping `Forgot password`, *When* they submit their email, *Then* a neutral confirmation message appears and a reset link flow completes. Authenticated users can change password from `Settings → Account`.
- **AC-AUTH-05 `[P0]` — Logout With Unsynced Data:** *Given* `≥ 1` activity in the local `pending_sync` queue, *When* the user taps `Log out`, *Then* a confirmation modal warns that unsynced activities remain local/risk loss unless synced first; confirming clears auth tokens and unbinds push notifications.
- **AC-AUTH-06 `[P0]` — In-App Account Deletion:** *Given* an authenticated user in `Settings → Account`, *When* they complete the multi-step `Delete account` confirmation, *Then* sessions and push tokens revoke immediately, profile/activities stop appearing to all users, and deletion fulfillment triggers per policy.
- **AC-ONB-01 `[P0]` — Splash Contrast & Routing:** *Given* cold app launch on `Splash.png`, *When* rendered, *Then* tagline contrast meets `≥ 4.5:1` (no unreadable text over `#39E66B` lane 4) and routes to `Home` (valid token) or `Welcome` (no token).
- **AC-ONB-02 `[P0]` — Deferring Permissions:** *Given* a user on `Permissions`, *When* they tap `Not now`, *Then* no OS prompt fires and they reach `Home` safely.

---

## 2. Home Dashboard & Activity Selection

- **AC-HOME-01 `[P0]` — Hybrid Aggregation:** *Given* a user who logged 1 Run (`5.0 km, 30 min`) and 1 Gym workout (`45 min`) this week, *When* viewing `Home`, *Then* `This week` distance shows `5.0 km`, `Active time` shows `1h 15m`, and `Activities` shows `2`.
- **AC-HOME-02 `[P0]` — Day-1 Empty State:** *Given* a brand-new user with `0` activities, *When* landing on `Home`, *Then* a friendly empty state appears with a CTA to start or log their first workout (not broken charts or confusing blanks).
- **AC-HOME-03 `[P0]` — Entry Triggers Present:** *Given* an authenticated user on `Home`, *When* inspecting navigation chrome, *Then* visible, tappable triggers exist for `Notifications` (bell icon), `Profile` (avatar), `Activity History`, `Activity details` (recent card), and `Record`.
- **AC-SEL-01 `[P0]` — Dual-Engine Routing:** *Given* a user on `Choose activity`, *When* they select `Running`/`Walking`/`Cycling`/`Hiking`, *Then* GPS readiness displays and CTA launches the **Outdoor GPS Engine**. *When* they select `Gym`/`Swimming`, *Then* **no GPS status or Location prompt appears** and CTA launches the **Indoor Manual Engine**.
- **AC-SEL-02 `[P0]` — Denied Location Fallback:** *Given* Location permission is denied when selecting `Running`, *When* tapping `Start run`, *Then* a contextual recovery card offers `Open Settings` plus option to switch to an indoor activity (`Gym`/`Swimming`).

---

## 3. Outdoor GPS Tracking (Running, Walking, Cycling, Hiking)

- **AC-GPS-01 `[P0]` — Live Tracking Metrics & Sport Differences:** *Given* Precise Location is granted, *When* starting `Running`/`Walking`/`Hiking`, *Then* elapsed timer (tabular numerals), distance, **pace**, avg pace, and route update smoothly. *When* starting `Cycling`, *Then* **speed** is promoted as the primary metric. *When* starting `Hiking`, *Then* battery-optimized sampling and elevation gain are displayed.
- **AC-GPS-02 `[P0]` — Background & Screen-Lock Persistence:** *Given* an active outdoor workout, *When* the user backgrounds the app or locks the device for `15+ minutes`, *Then* recording continues uninterrupted, Android displays the persistent Foreground Service notification with `Pause/Resume`, iOS displays background indicator/Live Activity, and total distance matches expected path upon unlock.
- **AC-GPS-03 `[P0]` — Pause & Resume Accuracy:** *Given* active tracking at `2.00 km`, *When* the user taps `Pause`, walks `300 m` while paused for `02:00`, and taps `Resume`, *Then* distance stays `2.00 km` during pause, `Paused for 02:00` displays, and resuming adds distance cleanly without a straight-line jump.
- **AC-GPS-04 `[P0]` — GPS Signal Loss Recovery:** *Given* active tracking where GPS drops or accuracy degrades past threshold, *When* signal is lost, *Then* `GPS signal lost` displays with timer still running, frozen distance, and open-sky hint; when signal returns, `Live tracking` resumes seamlessly with no implausible spike.
- **AC-GPS-05 `[P0]` — Accidental Stop & Discard Protection:** *Given* an active or paused outdoor workout, *When* the user taps `Finish activity`, *Then* confirmation (or hold-to-finish) is required before ending. An in-app `Screen Lock` toggle prevents sweat taps. Choosing `Discard` requires destructive confirmation and saves nothing.
- **AC-GPS-06 `[P0]` — Crash / OS Kill Recovery:** *Given* an active workout killed abruptly (force-kill / battery loss), *When* the user reopens LFT-STRAVA, *Then* a recovery prompt offers `Resume workout` or `Review & Save / Discard` with previously recorded trackpoints intact.
- **AC-GPS-07 `[P0]` — Offline Recording & Idempotent Sync:** *Given* device is in Airplane Mode, *When* the user records, finishes, and saves a `5 km` run, *Then* it saves immediately as `pending_sync`, appears in `Activity History` with a pending badge and increments `Notifications` (`Sync pending`). Reconnecting uploads the workout **exactly once** (no duplicate) and updates status to `Synced`.
- **AC-GPS-08 `[P0]` — Location Permission Revoked Mid-Run:** *Given* an active outdoor workout where the user revokes Location in OS Settings, *When* returning to the app, *Then* GPS pauses safely without crashing, already-recorded distance is preserved, and the user sees options to re-enable Location in Settings or `Finish & Save`.

---

## 4. Indoor Manual Tracking (Gym & Swimming)

- **AC-GYM-01 `[P0]` — Create & Log Gym Workout Offline:** *Given* Airplane Mode is ON and Location permission is **denied**, *When* the user selects `Gym`, adds 2 exercises (including 1 custom exercise and 1 bodyweight exercise), logs sets/reps/weight (`kg` or `lb`), completes the rest timer, and saves, *Then* total sets, reps, duration, and volume calculate accurately, the session saves offline (`pending_sync`), and **zero GPS warnings** appear.
- **AC-GYM-02 `[P0]` — Input Validation & Draft Recovery:** *Given* an in-progress Gym session, *When* the user enters negative weight/reps, *Then* input is rejected with inline validation. If the app is killed mid-session, reopening restores the unsaved draft intact.
- **AC-GYM-03 `[P0]` — Edit & Delete Gym Session:** *Given* a saved Gym session, *When* the user edits sets/weight/duration or deletes the session (with confirmation), *Then* totals, `Home` active time/count, and `Activity History` update accurately.
- **AC-SWIM-01 `[P0]` — Pool Length & Auto Distance Math:** *Given* a user creating a `Swimming` session, *When* they choose pool length `25 m` and enter `48` laps (or increment via `+1`), *Then* total distance equals `1,200 m` (`1.20 km`). Distance-first entry (`1,200 m` in `25 m` pool) computes `48` laps. Duration `28:00` yields avg pace `2:20 /100 m`.
- **AC-SWIM-02 `[P0]` — Quick Manual Post-Swim Entry:** *Given* a user who swam without bringing their phone poolside, *When* choosing `Quick Manual Log`, entering pool length, laps, and duration, and saving offline, *Then* the session persists cleanly with zero GPS/timer requirement and updates `Longest swim` PR if higher than prior best.
- **AC-SWIM-03 `[P0]` — Edit & Delete Swim Session:** *Given* a saved Swimming session, *When* pool length changes from `25 m` to `50 m` or the session is deleted (with confirmation), *Then* distance, pace `/100 m`, history, and PRs recalculate cleanly.

---

## 5. Activity History, Details, Analytics, Goals & PRs

- **AC-HIST-01 `[P0]` — Unified Merged History:** *Given* synced and `pending_sync`/`failed` activities across outdoor and indoor sports, *When* viewing `Activity History`, *Then* all sessions appear chronologically with sport icons, sync badges, working sport filters, and manual `Retry sync` for failed uploads.
- **AC-DET-01 `[P0]` — Complete Splits & Sport-Specific Layouts:** *Given* a saved `5.20 km` run, *When* opening `Activity details`, *Then* a back button, summary KPIs, route, **all 5 full km splits + partial `0.20 km` split**, charts with units/axes, and overflow menu (`Edit`/`Privacy`/`Share`/`Delete`) display. Gym and Swim details render exercises/laps instead of empty map boxes.
- **AC-ANLY-01 `[P1]` — Segmented Timeframe & Real Charts:** *Given* saved workouts across multiple sports, *When* toggling `Week` / `Month`, *Then* the active segment is unmistakably highlighted, KPIs reflect all sports (labeled `Workouts`/`Activities`, not `"Runs"`), and bar charts display real values, axes, units, and tap tooltips.
- **AC-PR-01 `[P0]` — Dynamic PR Detection & Deletion Recompute:** *Given* a saved run sets a new `5 km` PR, *Then* `Activity summary` highlights it and `Personal records` shows value + unit (`km`/`mi`) + date + tappable link. *When* that activity is deleted, *Then* `Personal records` reverts to the next-best valid activity.
- **AC-GOAL-01 `[P0]` — Goal CRUD & Units:** *Given* a user on `Goals`, *When* they create, edit, or delete a goal via the modal sheet, *Then* progress bars reflect the change immediately using the user's preferred unit (`km`/`mi`). Reject zero/negative target values.

---

## 6. Community, Challenges, Achievements & Notifications

- **AC-SOC-01 `[P0]` — Independent Feed Action Buttons:** *Given* a post on `Activity feed`, *When* inspecting the engagement row, *Then* `Like`, `Comment`, and `Share` are **three separate buttons** with `≥ 44×44 pt` hit targets and independent toggled states.
- **AC-SOC-02 `[P0]` — Sub-Navigation & UGC Safety:** *Given* the `Community` tab, *When* active, *Then* visible sub-tabs switch between `Feed`, `Friends`, and `Challenges`. Every post/comment/profile provides `Report` and `Block`; own comments allow `Delete`. Blocked users vanish immediately from mutual feeds, comments, and search.
- **AC-FRD-01 `[P0]` — Private Profile Follow Flow:** *Given* User B has `Public profile: Off`, *When* User A taps `Follow`, *Then* status becomes `Requested` and User B's `Followers only` activities remain hidden until approved.
- **AC-CHAL-01 `[P0]` — Consistent Challenge State & Eligibility:** *Given* User A has joined `50 km December` (Running + Walking only), *When* opening `Challenge details` or `Challenge progress`, *Then* UI reflects **Joined** state (never `Join challenge`), displays challenge title + `km`/`mi` units, and excludes a `20 km` Cycling ride from progress.
- **AC-CHAL-02 `[P0]` — Leaderboard Privacy & Highlight:** *Given* User A has `Show on leaderboards: Off`, *When* viewing `Leaderboard`, *Then* User A does **not** appear in public rankings while still keeping personal progress and badge eligibility. Opted-in users see their own `You` row visually highlighted.
- **AC-ACH-01 `[P0]` — Badge Integrity & Clean Rendering:** *Given* qualifying workouts complete a milestone, *Then* each badge awards **exactly once** with icon and date earned, `Records` links to `Personal records`, and no visual clipping occurs at canvas edges.
- **AC-NOTIF-01 `[P0]` — Unified Inbox & Pending Sync:** *Given* 1 offline activity is queued and 1 friend liked a post, *When* opening `Notifications` via the `Home` bell icon, *Then* both items display with timestamps and unread state; tapping `Sync pending` opens/retries the upload queue; tapping a deleted target fails gracefully.

---

## 7. Privacy, Security, Anti-Cheat & Accessibility

- **AC-PRIV-01 `[P0]` — Server-Side Route Masking:** *Given* User A has `Hide route start and end: On` (`500 m` default) and shares a `5 km` run to `Followers only`, *When* User B fetches `Activity details` or `Activity feed` (or raw API response), *Then* coordinates within `500 m` of start **and** end are **absent from the payload returned to User B**, while User A still sees the complete unmasked route.
- **AC-PRIV-02 `[P0]` — Short Route Fully Masked:** *Given* an entire run occurs within the `500 m` masking radius, *When* viewed by User B, *Then* no map polyline is exposed (only summary distance/time).
- **AC-PRIV-03 `[P0]` — Server-Side Visibility Enforcement:** *Given* an activity is marked `Only me`, *When* any other user requests its ID directly, *Then* the server denies access (`403` / `404`).
- **AC-AC-01 `[P0]` — Anti-Cheat Fairness (No Auto-Penalty):** *Given* a single `Running` activity contains an isolated GPS teleport spike (`2 km` in `5 s`), *When* processed, *Then* the user is **NOT banned or penalized**; anomalous points are filtered or the session is softly flagged for user/moderator review (`Switch sport` / `Keep private` / `Appeal`) without silently poisoning public podium rankings.
- **AC-DEV-01 `[P0/P1]` — Platform Health Naming & Deduplication:** *Given* connected Health sync, *Then* iOS displays `Apple Health`, Android displays `Health Connect`, and a workout recorded natively is **never double-counted** alongside a synced health duplicate.
- **AC-AI-01 `[P1]` — Responsible Intelligence:** *Given* `Performance intelligence` renders, *Then* it displays the `#FFB547` **`Experimental`** badge, *"Not a medical measure."* disclaimer, and an insufficient-data state for new users with too few workouts.
- **AC-A11Y-01 `[P0]` — Accessibility Compliance:** *Given* VoiceOver/TalkBack, `200%` Dynamic Type, or `Reduce motion: On`, *When* navigating core flows (`Home`, `Choose activity`, `Live tracking`, `Settings`, `Privacy`, `Activity feed`), *Then* contrast meets `≥ 4.5:1`, touch targets meet `≥ 44×44 pt`, toggles expose native switch state (not plain text), metric units are announced, and decorative motion stops.
- **AC-PLAT-01 `[P0]` — Safe Areas & Small Screens:** *Given* a `360 × 640 dp` Android phone and a notched/Dynamic Island iPhone, *When* viewing all P0 screens, *Then* no headers/CTAs/nav items overlap OS chrome or truncate unreadable values.
