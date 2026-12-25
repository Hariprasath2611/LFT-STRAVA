# LFT-STRAVA — Screen Inventory

> **Source Directory:** `UI-desing/` *(Note: The prompt referenced `ui design/`; the actual folder present in the workspace is `UI-desing/`, left untouched per project restrictions.)*  
> **Company:** LuminaryForge Tech (LFT)  
> **Tagline:** MOVE. TRACK. COMPETE. EVOLVE.  
> **Audit Date:** 2026-12-25  
> **Status:** Planning-only (no application code written)

---

## 1. Inventory Summary

| Metric | Count / Value | Verification |
|---|---|---|
| **Total image files inspected** | **32 PNG files** | Verified via filesystem listing & visual inspection |
| **Exact binary duplicates (SHA-256)** | **0** | All 32 SHA-256 hashes are distinct |
| **Image resolution (all files)** | `780 × 1688 px` | All 32 files identical (`@2x` of `390 × 844` logical pt) |
| **Distinct screen mockups** | **32** | Every PNG renders a distinct screen or state |
| **Unique base screen concepts** | **30** | `Paused.png` and `GPS signal lost.png` are alternate states of `Live tracking.png` |
| **Live-tracking state variants** | **2** | `Paused.png` (paused state), `GPS signal lost.png` (signal loss state) |
| **File-size range** | `132,855 B` – `240,187 B` | Smallest: `Create account.png`; Largest: `Live tracking.png` |

---

## 2. Module Breakdown

| # | Module / Category | Images | Files |
|---|---|---:|---|
| 1 | Launch & Onboarding | 4 | `Splash.png`, `Welcome.png`, `Fitness profile.png`, `Permissions.png` |
| 2 | Authentication | 2 | `Create account.png`, `Log in.png` |
| 3 | Home Dashboard | 1 | `Home.png` |
| 4 | Activity Tracking & States | 5 | `Choose activity.png`, `Live tracking.png`, `Paused.png`, `GPS signal lost.png`, `Activity summary.png` |
| 5 | Activity History & Details | 1 | `Activity details.png` |
| 6 | Discovery / Explore | 1 | `Explore.png` |
| 7 | Goals, Analytics & Performance | 4 | `Fitness goals.png`*, `Analytics.png`, `Performance intelligence.png`, `Personal records.png` |
| 8 | Community & Social | 3 | `Activity feed.png`, `Comments and reactions.png`, `Friends.png` |
| 9 | Challenges & Competition | 4 | `Challenges.png`, `Challenge details.png`, `Challenge progress.png`, `Leaderboard.png` |
| 10 | Profile & Achievements | 3 | `Profile.png`, `Edit profile.png`, `Achievements.png` |
| 11 | Notifications & Settings | 4 | `Notifications.png`, `Settings.png`, `Connected devices.png`, `Privacy.png` |
| | **Total** | **32** | |

*\*`Fitness goals.png` is visually ambiguous between onboarding goal setup and an active Goals dashboard (it displays live-matching progress data: `6,240 of 10,000` steps, `24.6 of 30 km`, `18 of 20` monthly activities).*

---

## 3. Complete Screen-by-Screen Inventory

### 3.1 Launch & Onboarding

#### 1. `Splash.png`
- **On-screen Title / Wordmark:** `LFT-STRAVA` / `Move. Track. Compete. Evolve.`
- **Module:** Launch & Onboarding
- **Purpose:** Branded app launch screen displayed during initial startup/session check.
- **Bytes / SHA-256 Prefix:** `155,143 B` / `5A0BEDC6E27C`
- **Important UI Components:** Curved dark athletic running-track illustration with numbered lanes (`1, 2, 3, [green lane covers 4], 5, 6, 7`), bright athletic-green highlighted lane 4, left-aligned bold italic white wordmark, tagline text crossing lanes.
- **Visible Buttons / Interactive Elements:** None (non-interactive launch splash).
- **Navigation Possibilities:** Auto-advances to `Welcome.png` (unauthenticated) or `Home.png` (authenticated session) — *assumed standard flow; not explicitly annotated*.
- **Relevant User Actions:** Wait / app launch.
- **Related Screens:** `Welcome.png`, `Home.png`.
- **Notes / Issues:** Lane `4` is obscured by the green stroke; tagline text `"Move. Track. Compete. Evolve."` sits directly across `#39E66B`, causing severe contrast loss on `"ck. Comp"`.

#### 2. `Welcome.png`
- **On-screen Title / Wordmark:** `LFT-STRAVA` (eyebrow) / `Move. Track. Compete. Evolve.` / `Every run, ride and rep in one place.`
- **Module:** Launch & Onboarding
- **Purpose:** Value-proposition landing screen routing new and returning users into registration or login.
- **Bytes / SHA-256 Prefix:** `182,724 B` / `BE23C308DFEA`
- **Important UI Components:** Same curved running-track background as `Splash.png`, green top-left wordmark, bold italic hero tagline, muted subtitle, two full-width stacked CTAs.
- **Visible Buttons / Interactive Elements:** `Get started` (primary green solid button), `Log in` (secondary dark filled button).
- **Navigation Possibilities:** `Get started` → `Create account.png`; `Log in` → `Log in.png`.
- **Relevant User Actions:** Begin onboarding or log into an existing account.
- **Related Screens:** `Splash.png`, `Create account.png`, `Log in.png`.
- **Notes / Issues:** Lane number `6` crowds the period after `Evolve.`.

#### 3. `Fitness profile.png`
- **On-screen Title:** `Set up your profile` *(filename differs from screen title)*
- **Module:** Launch & Onboarding
- **Purpose:** Collect initial athlete profile details, experience level, activity preferences, primary goal, and distance unit.
- **Bytes / SHA-256 Prefix:** `182,542 B` / `81A0AF46EE65`
- **Important UI Components:** Topographic contour background, photo upload button, `Name` text input, `Experience` 3-column selector cards (`Level / New`, `Level / Mid`, `Level / Pro`), `Preferred activities` text input, `Your goal` text input, `Use kilometres` preference row (`On` green text), bottom CTA.
- **Visible Buttons / Interactive Elements:** `Add profile photo` (green-outlined button), `Name` input, 3 Experience cards (no visible selected state), `Preferred activities` input, `Your goal` input, `Use kilometres` row (`On`), `Continue` (primary green button).
- **Navigation Possibilities:** Entry from `Create account.png`; `Continue` → `Fitness goals.png` or `Permissions.png`.
- **Relevant User Actions:** Upload avatar, enter name, choose experience tier, specify activities/goal, toggle metric/imperial units, continue onboarding.
- **Related Screens:** `Create account.png`, `Fitness goals.png`, `Permissions.png`, `Edit profile.png`.
- **Notes / Issues:** No back/skip button; `Name` duplicates `Full name` from `Create account.png`; `Preferred activities` and `Your goal` render as blank text boxes instead of selectable chips/pickers; `Use kilometres` uses text `"On"` rather than a switch control; no Experience card is highlighted as selected.

#### 4. `Permissions.png`
- **On-screen Title:** `Before you start` *(filename differs from screen title)*
- **Module:** Launch & Onboarding
- **Purpose:** Pre-permission primer explaining why Location, Notifications, and Health data access are requested.
- **Bytes / SHA-256 Prefix:** `181,315 B` / `C5F9B1FB3FE7`
- **Important UI Components:** Topographic contour background (bottom-anchored), 3 info cards: `Location` (*"Records your route and pace during activities."*), `Notifications` (*"Goal reminders and friend reactions."*), `Health data` (*"Syncs steps and workouts you choose."*).
- **Visible Buttons / Interactive Elements:** `Allow access` (primary green button), `Not now` (green-outlined secondary button).
- **Navigation Possibilities:** `Allow access` → OS permission prompts → `Home.png`; `Not now` → `Home.png`.
- **Relevant User Actions:** Grant or defer device/health permissions.
- **Related Screens:** `Fitness profile.png`, `Fitness goals.png`, `Home.png`, `GPS signal lost.png`, `Connected devices.png`.
- **Notes / Issues:** Bundles 3 distinct OS permissions under one button with no individual toggles or permission-status indicators. No mention of Motion/Fitness sensors, Bluetooth, or background location rationale.

---

### 3.2 Authentication

#### 5. `Create account.png`
- **On-screen Title:** `Create account`
- **Module:** Authentication
- **Purpose:** New user email/password registration.
- **Bytes / SHA-256 Prefix:** `132,855 B` / `CB4F1758A7EC`
- **Important UI Components:** Diagonal green-stripe background, 3 blank labeled inputs (`Full name`, `Email`, `Password`), bottom primary CTA.
- **Visible Buttons / Interactive Elements:** `Full name` input, `Email` input, `Password` input, `Create account` (primary green button).
- **Navigation Possibilities:** Entry from `Welcome.png`; `Create account` → `Fitness profile.png`.
- **Relevant User Actions:** Enter registration credentials and submit.
- **Related Screens:** `Welcome.png`, `Log in.png`, `Fitness profile.png`.
- **Notes / Issues:** No back button; no link to `Log in`; no OAuth buttons (inconsistent with `Log in.png`); no password visibility toggle, placeholders, inline validation hints, or Terms/Privacy acceptance.

#### 6. `Log in.png`
- **On-screen Title:** `Welcome back` *(filename differs from screen title)*
- **Module:** Authentication
- **Purpose:** Existing user sign-in via email/password or social OAuth providers.
- **Bytes / SHA-256 Prefix:** `145,727 B` / `976BEE1D2914`
- **Important UI Components:** Diagonal green-stripe background, `Email` and `Password` blank inputs, full-width outlined `Forgot password` button, bottom stack of primary + 2 OAuth buttons.
- **Visible Buttons / Interactive Elements:** `Email` input, `Password` input, `Forgot password` (full-width green-outlined button), `Log in` (primary green button), `Continue with Google` (green-outlined button), `Continue with Apple` (green-outlined button).
- **Navigation Possibilities:** Entry from `Welcome.png`; `Log in` / OAuth → `Home.png`; `Forgot password` → *missing password reset screen*.
- **Relevant User Actions:** Enter credentials, initiate password recovery, or sign in via Google/Apple.
- **Related Screens:** `Welcome.png`, `Create account.png`, `Home.png`.
- **Notes / Issues:** `Forgot password` is oversized and visually styled identically to OAuth buttons; no Google/Apple provider icons; no back button; no link to `Create account`; no password visibility toggle; no inline error state.

---

### 3.3 Home Dashboard

#### 7. `Home.png`
- **On-screen Title:** `Good morning, Hari` *(filename differs from screen title)*
- **Module:** Home Dashboard
- **Purpose:** Primary hub summarizing weekly progress, daily step goal, latest activity, suggested challenge, and quick launch for recording.
- **Bytes / SHA-256 Prefix:** `196,481 B` / `A435389D3687`
- **Important UI Components:** Personalized greeting + circular green `"H"` avatar badge; bright green hero card (`This week / 24.6 km / 82% of your 30 km goal` with progress bar); 2-col stat cards (`Active time / 3h 12m`, `Activities / 5`); `Today's goal / 6,240 / 10,000 steps` progress card; recent activity card (`Morning run / 5.2 km · 29:48 · 5:44 /km`); `Suggested challenge / 50 km in December` card; bottom navigation bar (`Home` active, `Explore`, `Record` green pill, `Community`, `Profile`).
- **Visible Buttons / Interactive Elements:** `"H"` avatar badge (likely → `Profile.png`), `Morning run` card (likely → `Activity details.png`), `Suggested challenge` card (likely → `Challenge details.png`), `Quick start activity` (primary green button → `Choose activity.png`), 5 bottom-nav items.
- **Navigation Possibilities:** → `Profile.png`, `Activity details.png`, `Challenge details.png`, `Choose activity.png`, `Explore.png`, `Activity feed.png`, `Fitness goals.png` / `Analytics.png` (no explicit links shown!).
- **Relevant User Actions:** Review weekly/daily stats, inspect recent run, view suggested challenge, start an activity, switch tabs.
- **Related Screens:** `Choose activity.png`, `Activity details.png`, `Challenge details.png`, `Analytics.png`, `Notifications.png`, `Profile.png`.
- **Notes / Issues:** No notification bell / badge to reach `Notifications.png`; `Quick start activity` duplicates the adjacent bottom-nav `Record` pill; bottom navigation bar is text-only with zero icons; no direct visible link to `Analytics.png`, `Performance intelligence.png`, or `Fitness goals.png`.

---

### 3.4 Activity Tracking & States

#### 8. `Choose activity.png`
- **On-screen Title:** `What are we doing?` *(filename differs from screen title)*
- **Module:** Activity Tracking & States
- **Purpose:** Pre-workout selector for choosing an activity type and confirming GPS readiness before starting.
- **Bytes / SHA-256 Prefix:** `146,037 B` / `BD1C8BCC7925`
- **Important UI Components:** `LFT-STRAVA` eyebrow, diagonal green-stripe background, 2×3 activity grid (`Running` selected in green, `Walking`, `Cycling`, `Swimming`, `Gym`, `Hiking`), GPS readiness text (`GPS ready · High accuracy`), bottom dynamic CTA.
- **Visible Buttons / Interactive Elements:** 6 activity selection tiles, `Start run` (primary green button; label implies dynamic wording per activity).
- **Navigation Possibilities:** Entry from `Home.png` (`Quick start activity` or `Record` tab pill); `Start run` → `Live tracking.png`.
- **Relevant User Actions:** Select activity type, verify GPS lock status, start workout.
- **Related Screens:** `Home.png`, `Live tracking.png`, `Connected devices.png`.
- **Notes / Issues:** No icons on the 6 tiles; no back/close button; GPS status is shown even though indoor `Gym` and `Swimming` activities are listed; no sensor/HR strap indicator; no indoor vs. outdoor toggle.

#### 9. `Live tracking.png`
- **On-screen Title:** `Running` *(filename differs from screen title)*
- **Module:** Activity Tracking & States (Active State)
- **Purpose:** Real-time active workout tracker displaying elapsed timer, live metrics, GPS quality, route preview, and workout controls.
- **Bytes / SHA-256 Prefix:** `240,187 B` / `4D2028D8C49B`
- **Important UI Components:** Topographic contour background, activity label (`Running`) + live status (`GPS strong · ±4 m`), oversized elapsed timer (`28:14`), 2×2 metric cards (`Distance, km: 4.92`, `Pace, /km: 5:38`, `Average pace: 5:44`, `Speed, km/h: 10.6`), placeholder map panel (dark grid + green S-curve + white location dot).
- **Visible Buttons / Interactive Elements:** `Pause` (primary green button), `Finish activity` (secondary dark filled button).
- **Navigation Possibilities:** `Pause` → `Paused.png`; `Finish activity` → `Activity summary.png`; GPS loss event → `GPS signal lost.png`.
- **Relevant User Actions:** Monitor live workout metrics and route, pause tracking, finish activity.
- **Related Screens:** `Choose activity.png`, `Paused.png`, `GPS signal lost.png`, `Activity summary.png`.
- **Notes / Issues:** **State variant group (Active).** Placeholder S-curve instead of real map tiles; single-tap `Finish activity` risks accidental workout termination (no lock-screen mode, hold-to-stop, or confirmation modal); inconsistent label casing/formatting (`Distance, km`, `Average pace` without unit).

#### 10. `Paused.png`
- **On-screen Title:** `Paused`
- **Module:** Activity Tracking & States (**Alternate State of Live tracking**)
- **Purpose:** Displays frozen workout metrics, elapsed pause duration, route progress, and resume/finish actions while paused.
- **Bytes / SHA-256 Prefix:** `186,720 B` / `CBB4C9BC239E`
- **Important UI Components:** Topographic background, `Paused for 02:10` subtitle, 2×2 metric cards (`Time: 28:14`, `Km: 4.92`, `Pace: 5:38`, `Speed: 10.6`), placeholder route curve (no grid or live dot).
- **Visible Buttons / Interactive Elements:** `Resume` (primary green button), `Finish activity` (green-outlined secondary button).
- **Navigation Possibilities:** `Resume` → `Live tracking.png`; `Finish activity` → `Activity summary.png`.
- **Relevant User Actions:** Review paused metrics, resume session, or finish activity.
- **Related Screens:** `Live tracking.png`, `GPS signal lost.png`, `Activity summary.png`.
- **Notes / Issues:** **Alternate state of `Live tracking.png`.** Metric labels shorten inconsistently (`Km`, `Pace`, `Speed` vs. `Distance, km`, `Pace, /km`, `Speed, km/h`); `Finish activity` button changes style from dark filled (`Live tracking.png`) to green-outlined (`Paused.png`); no `Discard` workout option; no auto-pause indicator.

#### 11. `GPS signal lost.png`
- **On-screen Title:** `GPS signal lost`
- **Module:** Activity Tracking & States (**Alternate Error State of Live tracking**)
- **Purpose:** Alerts athlete that GPS tracking dropped while keeping timer running and providing troubleshooting guidance.
- **Bytes / SHA-256 Prefix:** `234,212 B` / `424A8C431B4F`
- **Important UI Components:** Topographic background, explanatory subtitle (*"Your timer is still running. Distance resumes when the signal returns."*), 2 metric cards (`Time: 28:14`, `Km: 4.92`), hint card (`Try this / Move into open sky and keep location on.`).
- **Visible Buttons / Interactive Elements:** `Pause` (primary green button), `Finish activity` (green-outlined secondary button).
- **Navigation Possibilities:** Automatic recovery → `Live tracking.png`; `Pause` → `Paused.png`; `Finish activity` → `Activity summary.png`.
- **Relevant User Actions:** Continue waiting for signal, pause workout, or end session.
- **Related Screens:** `Live tracking.png`, `Paused.png`, `Permissions.png`.
- **Notes / Issues:** **Alternate state of `Live tracking.png`.** Large empty middle area; no animated searching/signal-strength indicator; no shortcut to device Location Settings if location was disabled; doesn't distinguish "no GPS sky view" from "location permission revoked."

#### 12. `Activity summary.png`
- **On-screen Title:** `Morning run` *(filename differs from screen title)*
- **Module:** Activity Tracking & States (Post-Activity Save)
- **Purpose:** Post-workout review screen allowing user to inspect final stats/highlight and save or share the recorded activity.
- **Bytes / SHA-256 Prefix:** `204,555 B` / `B4D8800E5D51`
- **Important UI Components:** `Today, 6:30 AM` timestamp, route preview card (grid + green S-curve + white dot), 3×2 metric grid (`Distance: 5.20 km`, `Time: 29:48`, `Avg pace: 5:44 /km`, `Avg speed: 10.5 km/h`, `Elevation: 38 m`, `Calories (est.): 342`), `Highlight` card (*"Your fastest 1 km this month: 5:21"*).
- **Visible Buttons / Interactive Elements:** `Save activity` (primary green button), `Share` (secondary dark filled button).
- **Navigation Possibilities:** `Save activity` → `Home.png` or `Activity details.png`; `Share` → native OS share sheet (assumed).
- **Relevant User Actions:** Review final workout stats, save activity to history, share workout.
- **Related Screens:** `Live tracking.png`, `Paused.png`, `Activity details.png`, `Home.png`.
- **Notes / Issues:** No editable title/notes field, no activity privacy selector, no photo attachment, no perceived-effort/feeling input, and no `Discard` action before saving. Note: math checks out (`5.20 km / 29:48 ≈ 10.47 km/h`, `5:44 /km`).

---

### 3.5 Activity History & Details

#### 13. `Activity details.png`
- **On-screen Title:** `Morning run` *(filename differs from screen title)*
- **Module:** Activity History & Details
- **Purpose:** Detailed post-save breakdown showing route curve, pace chart, elevation chart, split times, personal record badge, and GPS accuracy note.
- **Bytes / SHA-256 Prefix:** `189,221 B` / `B86B7A3D6CCB`
- **Important UI Components:** Route curve card (no grid, no dot), 7-bar chart card (`Pace · sample data` label **below** card), identical 7-bar chart card (`Elevation · sample data` label below card), 3 split cards (`Split 1: 5:51`, `Split 2: 5:44`, `Split 3: 5:21`), `Personal record` card (*"Fastest 1 km this month"*), `GPS` card (*"5.20 km, accuracy 4 m"*).
- **Visible Buttons / Interactive Elements:** None explicitly visible (no back, edit, delete, or share buttons!).
- **Navigation Possibilities:** Entry from `Home.png` (`Morning run` card), `Profile.png` (`Morning run` card), or after `Activity summary.png`.
- **Relevant User Actions:** Inspect route, charts, splits, PR, and GPS metadata.
- **Related Screens:** `Activity summary.png`, `Home.png`, `Profile.png`, `Personal records.png`.
- **Notes / Issues:** **Missing Activity History list screen** (only single detail view exists). Charts use identical placeholder bar heights with no axes/units/legends; only 3 splits shown for a 5.20 km run (missing Splits 4–5 + partial 0.2 km); missing top-level summary metrics (distance/time/calories) and activity date/time.

---

### 3.6 Discovery / Explore

#### 14. `Explore.png`
- **On-screen Title:** `Explore`
- **Module:** Discovery / Explore
- **Purpose:** Search routes and athletes, preview map route, and browse curated local routes.
- **Bytes / SHA-256 Prefix:** `146,766 B` / `1D10513D5F91`
- **Important UI Components:** Topographic background, `Search routes and people` input box, large placeholder route curve card, 2 route cards (`Riverside loop / 5.4 km, flat`, `Hill climb / 8.1 km, 210 m gain`), bottom navigation bar (`Explore` active).
- **Visible Buttons / Interactive Elements:** Search input, 2 route cards, bottom navigation tabs.
- **Navigation Possibilities:** Tab switch; tapping route card → *missing Route Detail screen*; searching people → *missing Search Results screen / Friends*.
- **Relevant User Actions:** Search routes/users, inspect map preview, select a route.
- **Related Screens:** `Home.png`, `Friends.png`, `Choose activity.png`.
- **Notes / Issues:** Placeholder curve instead of interactive map tiles (no zoom/current-location/layers); no filter chips (activity type, distance, elevation); blank search box lacks icon and placeholder text; no `Route Detail` or `Use Route` screen.

---

### 3.7 Goals, Analytics & Performance

#### 15. `Fitness goals.png`
- **On-screen Title:** `Goals` *(filename differs from screen title)*
- **Module:** Goals, Analytics & Performance *(dual-purpose/ambiguous with Onboarding)*
- **Purpose:** Track daily, weekly, monthly, and custom performance goals with progress bars and add new goals.
- **Bytes / SHA-256 Prefix:** `162,824 B` / `EF537043D6EA`
- **Important UI Components:** Topographic background, 4 progress cards (`Daily steps 6,240 of 10,000`, `Weekly distance 24.6 of 30 km`, `Monthly activities 18 of 20`, `Run 10 km under 55 min`), bottom primary CTA.
- **Visible Buttons / Interactive Elements:** `Add a goal` (primary green button). Goal cards lack explicit edit/delete affordances.
- **Navigation Possibilities:** Ambiguous entry — either after `Fitness profile.png` during onboarding OR from `Home.png` / `Profile.png`; `Add a goal` → *missing Create/Edit Goal screen/modal*.
- **Relevant User Actions:** Review goal progress, add a new goal.
- **Related Screens:** `Fitness profile.png`, `Home.png`, `Permissions.png`.
- **Notes / Issues:** Displays active populated numbers matching `Home.png`, which contradicts a fresh onboarding flow. No back button, no bottom nav, no edit/delete goal UI.

#### 16. `Analytics.png`
- **On-screen Title:** `Analytics`
- **Module:** Goals, Analytics & Performance
- **Purpose:** Aggregate training volume dashboard showing distance, duration, and activity count over a week/month period.
- **Bytes / SHA-256 Prefix:** `154,455 B` / `F3B43D462A8A`
- **Important UI Components:** Concentric radar/arc background, `Week / Month` plain text label, 3-col KPI cards (`Km: 104`, `Hours: 11.5`, `Runs: 18`), 2 identical 7-bar chart cards (`Distance · sample data`, `Duration · sample data` labels below cards), bottom navigation bar (`Home` active!).
- **Visible Buttons / Interactive Elements:** `Week / Month` text (looks non-interactive as styled), bottom navigation tabs.
- **Navigation Possibilities:** Bottom nav indicates placement under `Home` tab stack; no back button or link to `Performance intelligence.png`.
- **Relevant User Actions:** Switch timeframe (intended), review training volume charts.
- **Related Screens:** `Home.png`, `Performance intelligence.png`, `Personal records.png`.
- **Notes / Issues:** `Week / Month` needs a proper segmented toggle showing active state; both bar charts use identical placeholder bar heights with no axes/units/dates; `Runs` label ignores other sports (cycling, swimming, gym, hiking); no clear entry link from `Home.png`.

#### 17. `Performance intelligence.png`
- **On-screen Title:** `Performance` *(filename differs from screen title)*
- **Module:** Goals, Analytics & Performance
- **Purpose:** Display an experimental composite performance score, weekly consistency, 6-week distance trend, and actionable training insight.
- **Bytes / SHA-256 Prefix:** `200,380 B` / `F7636BBC7A1C`
- **Important UI Components:** `LFT-STRAVA` eyebrow, concentric arc background, `Performance score · Experimental` amber (`#FFB547`) label card with large green score `74` and disclaimer (*"Estimate from pace and consistency. Not a medical measure."*), `Consistency: 4 of 5 planned days` progress card, `Weekly distance, km` 6-bar chart (`Last 6 weeks: 14 to 25 km`), `Training insight` card (*"Distance is rising steadily. Keep one run this week at an easy pace."*), bottom dark button.
- **Visible Buttons / Interactive Elements:** `View personal records` (secondary dark filled button).
- **Navigation Possibilities:** `View personal records` → `Personal records.png`; entry path from `Analytics.png`/`Home.png`/`Profile.png` is undefined.
- **Relevant User Actions:** Read score, disclaimer, consistency, 6-week trend, insight; navigate to personal records.
- **Related Screens:** `Analytics.png`, `Personal records.png`, `Home.png`.
- **Notes / Issues:** Strong responsible-AI/wellness disclaimer & amber `"Experimental"` tag; however no back button, no bottom nav, no score methodology tooltip (`"How is this calculated?"`), and no Y-axis values on the 6-bar chart.

#### 18. `Personal records.png`
- **On-screen Title:** `Personal records`
- **Module:** Goals, Analytics & Performance
- **Purpose:** Showcase best times, longest distances, and pace records across running, cycling, and swimming.
- **Bytes / SHA-256 Prefix:** `178,809 B` / `6DE423488077`
- **Important UI Components:** Concentric arc background, 2×2 record cards (`1 km: 5:02`, `5 km: 27:40`, `10 km: 58:15`, `Longest: 14.2` *(missing unit `km`!)*), 3 full-width cards (`Best average pace / 5:31 per km`, `Cycling / Longest ride 42 km`, `Swimming / Longest swim 1.2 km`).
- **Visible Buttons / Interactive Elements:** None explicitly visible (cards could optionally open the source activity).
- **Navigation Possibilities:** Entry from `Performance intelligence.png` (`View personal records`) or `Achievements.png` (`Records: 5`?).
- **Relevant User Actions:** Inspect personal bests across sports.
- **Related Screens:** `Performance intelligence.png`, `Achievements.png`, `Activity details.png`.
- **Notes / Issues:** `Longest: 14.2` omits unit (`km`); no activity dates or links to the activity that set each PR; no records shown for Walking, Gym, or Hiking; no back button.

---

### 3.8 Community & Social

#### 19. `Activity feed.png`
- **On-screen Title:** `Community` *(filename differs from screen title)*
- **Module:** Community & Social
- **Purpose:** Social activity feed displaying friends' workouts with route previews and social engagement actions.
- **Bytes / SHA-256 Prefix:** `168,025 B` / `597A8DF8EE1D`
- **Important UI Components:** Diagonal green-stripe background, post 1 (`Priya · Morning ride / 18.4 km in 52:10` + route curve card + engagement button), post 2 (`Arun · Evening run / 6.0 km in 34:05` + engagement button — no route card), bottom navigation bar (`Community` active, uniquely showing subtle dark rounded pill shapes behind tabs!).
- **Visible Buttons / Interactive Elements:** `Like 12 · Comment 3 · Share` (single combined green-outlined button per post!), bottom navigation tabs.
- **Navigation Possibilities:** Comment action → `Comments and reactions.png`; entry to `Friends.png` and `Challenges.png` has no visible button/sub-tab!
- **Relevant User Actions:** Browse feed, like/react, comment, share activity.
- **Related Screens:** `Comments and reactions.png`, `Friends.png`, `Challenges.png`.
- **Notes / Issues:** **Critical interaction defect:** `Like 12 · Comment 3 · Share` is styled as one unified full-width button instead of 3 distinct hit targets. Inconsistent card layout (post 1 has route curve, post 2 doesn't). Missing avatars, timestamps, privacy/report menu, and sub-navigation pills to `Friends` / `Challenges`. Bottom nav bar shows pill styling unique to this single screen.

#### 20. `Comments and reactions.png`
- **On-screen Title:** `Morning ride` *(filename differs from screen title)*
- **Module:** Community & Social
- **Purpose:** Activity social thread displaying reaction counts, comments list, and comment composer.
- **Bytes / SHA-256 Prefix:** `162,938 B` / `F95BF9771CCF`
- **Important UI Components:** Diagonal green-stripe background, 3-col reaction cards (`Likes: 12`, `Fire: 4`, `Claps: 6`), 3 comment cards (`Arun: "Strong pace on the climb!"`, `Meena: "Which route is this?"`, `Priya: "The riverside loop."`), bottom `Add a comment` text input + `Post` button.
- **Visible Buttons / Interactive Elements:** 3 reaction cards, `Add a comment` input, `Post` (primary green button).
- **Navigation Possibilities:** Entry from `Activity feed.png` (Priya's `Morning ride`).
- **Relevant User Actions:** Add/toggle reaction, read comments, write and post a new comment.
- **Related Screens:** `Activity feed.png`, `Friends.png`.
- **Notes / Issues:** `Fire` and `Claps` reactions aren't surfaced on `Activity feed.png`; no reaction icons/emojis or active toggled state; no avatars, timestamps, comment reply, delete, or report/block controls; no back button; no keyboard-avoiding layout view.

#### 21. `Friends.png`
- **On-screen Title:** `Friends`
- **Module:** Community & Social
- **Purpose:** Search athletes and view/manage Following and Followers lists.
- **Bytes / SHA-256 Prefix:** `182,408 B` / `90A31B8B22EB`
- **Important UI Components:** Topographic background, `Search people` blank input, 2-col count cards (`Following: 48`, `Followers: 52`), 3 user cards (`Priya / Runner · Following`, `Arun / Cyclist · Following`, `Meena / Swimmer · Follow back`), bottom navigation bar (`Community` active).
- **Visible Buttons / Interactive Elements:** Search input, count cards (implied tab/filter toggles), user cards, bottom navigation tabs.
- **Navigation Possibilities:** Bottom nav (`Community` tab); tapping user → *missing Public/Friend Profile screen*.
- **Relevant User Actions:** Search people, browse followers/following, follow back / unfollow.
- **Related Screens:** `Activity feed.png`, `Profile.png`, `Explore.png`.
- **Notes / Issues:** `Follow back` / `Following` are plain grey subtitle strings rather than distinct action buttons; no avatars; no visible toggle showing whether `Following` or `Followers` list is active; missing `Friend/Other User Profile` screen and no back button/sub-tab bar to switch between Feed/Friends/Challenges.

---

### 3.9 Challenges & Competition

#### 22. `Challenges.png`
- **On-screen Title:** `Challenges`
- **Module:** Challenges & Competition
- **Purpose:** Browse active, upcoming, and open fitness challenges.
- **Bytes / SHA-256 Prefix:** `162,434 B` / `5B0D9814A4CD`
- **Important UI Components:** Concentric arc background, 3 challenge cards (`50 km December` with ~50% green progress bar, `100 km Ride / Starts 1 January`, `10-day Walk Streak / Open to all levels`), bottom navigation bar (`Community` active).
- **Visible Buttons / Interactive Elements:** 3 challenge cards, bottom navigation tabs.
- **Navigation Possibilities:** `50 km December` → `Challenge details.png` or `Challenge progress.png`.
- **Relevant User Actions:** Discover challenges, check active challenge progress.
- **Related Screens:** `Challenge details.png`, `Challenge progress.png`, `Leaderboard.png`, `Home.png`.
- **Notes / Issues:** No filter tabs (`Active`, `Upcoming`, `Joined`, `Completed`); no challenge thumbnails/badges, participant counts, or end dates; no visible entry from `Activity feed.png` (`Community` root).

#### 23. `Challenge details.png`
- **On-screen Title:** `50 km December` *(filename differs from screen title)*
- **Module:** Challenges & Competition
- **Purpose:** View challenge overview, remaining days, participant count, reward badge, and join or inspect leaderboard.
- **Bytes / SHA-256 Prefix:** `167,191 B` / `117B6E131580`
- **Important UI Components:** Concentric arc background, subtitle (*"Run or walk 50 km by 31 December."*), 2-col stat cards (`Days left: 6`, `Joined: 240`), `Reward` card (*"December finisher badge"*), bottom button stack.
- **Visible Buttons / Interactive Elements:** `Join challenge` (primary green button), `View leaderboard` (green-outlined secondary button).
- **Navigation Possibilities:** `Join challenge` → `Challenge progress.png` (joined state); `View leaderboard` → `Leaderboard.png`.
- **Relevant User Actions:** Review challenge rules/reward, join challenge, view leaderboard.
- **Related Screens:** `Challenges.png`, `Challenge progress.png`, `Leaderboard.png`, `Home.png`.
- **Notes / Issues:** State inconsistency: `Challenges.png` shows ~50% progress on `50 km December` (joined), while `Challenge details.png` displays `Join challenge` (unjoined). Missing `Leave challenge` option, detailed rules/activity eligibility, badge artwork, and back button.

#### 24. `Challenge progress.png`
- **On-screen Title:** `Your progress` *(filename differs from screen title)*
- **Module:** Challenges & Competition
- **Purpose:** Track personal distance completed/remaining in an active challenge, daily pace chart, and daily target needed.
- **Bytes / SHA-256 Prefix:** `154,780 B` / `EB316CCEF3D6`
- **Important UI Components:** Concentric arc background, 2-col cards (`Done: 24.6`, `Left: 25.4` — missing `km` units!), `50 km goal` progress card, identical 7-bar chart card (`Daily distance · sample data` label below card), `Needed per day / About 4.2 km` card *(accurate math: `25.4 ÷ 6 = 4.23`)*, bottom outlined button.
- **Visible Buttons / Interactive Elements:** `View leaderboard` (green-outlined button).
- **Navigation Possibilities:** Entry from `Challenges.png` or `Challenge details.png`; `View leaderboard` → `Leaderboard.png`.
- **Relevant User Actions:** Monitor challenge progress and daily target, check leaderboard.
- **Related Screens:** `Challenges.png`, `Challenge details.png`, `Leaderboard.png`.
- **Notes / Issues:** Challenge name (`50 km December`) is missing from the screen; `Done` / `Left` omit `km` units; placeholder bar chart lacks dates/Y-axis; no back button.

#### 25. `Leaderboard.png`
- **On-screen Title:** `Leaderboard`
- **Module:** Challenges & Competition
- **Purpose:** Display ranked participant standings for a challenge.
- **Bytes / SHA-256 Prefix:** `142,738 B` / `153FD7393A0E`
- **Important UI Components:** Diagonal green-stripe background, 5 ranked rows (`1. Priya / 46.2 km`, `2. Arun / 39.8 km`, `3. Meena / 31.5 km`, `4. You / 24.6 km`, `5. Karthik / 22.0 km`).
- **Visible Buttons / Interactive Elements:** None explicitly visible (rows could optionally link to athlete profiles).
- **Navigation Possibilities:** Entry from `Challenge details.png` or `Challenge progress.png` (`View leaderboard`).
- **Relevant User Actions:** Compare ranking against other challenge participants.
- **Related Screens:** `Challenge details.png`, `Challenge progress.png`, `Privacy.png` (`Show on leaderboards` toggle).
- **Notes / Issues:** `"4. You"` row has zero visual highlight; no scope toggle (`All 240` vs `Friends`); no challenge title header; no avatars or podium styling; no back button.

---

### 3.10 Profile & Achievements

#### 26. `Profile.png`
- **On-screen Title:** `Hariprasath` *(filename differs from screen title)*
- **Module:** Profile & Achievements
- **Purpose:** Athlete profile hub with bio handle, preferred sports, lifetime totals, social counts, achievements shortcut, latest activity, and edit profile button.
- **Bytes / SHA-256 Prefix:** `198,743 B` / `9B192EF45A34`
- **Important UI Components:** Topographic background, handle subtitle (`@hari · Running and cycling`), 2×2 stat cards (`Activities: 86`, `Km: 512`, `Followers: 52`, `Following: 48`), `Achievements / 12 badges` card, `Morning run / 5.20 km today` card, `Edit profile` green-outlined button, bottom navigation bar (`Profile` active).
- **Visible Buttons / Interactive Elements:** `Followers`/`Following` cards (likely → `Friends.png`), `Achievements` card (→ `Achievements.png`), `Morning run` card (→ `Activity details.png`), `Edit profile` (→ `Edit profile.png`), bottom navigation tabs.
- **Navigation Possibilities:** → `Edit profile.png`, `Achievements.png`, `Activity details.png`, `Friends.png`, `Settings.png` *(NO gear/settings icon visible!)*.
- **Relevant User Actions:** View own stats, open achievements/latest activity, edit profile.
- **Related Screens:** `Edit profile.png`, `Achievements.png`, `Settings.png`, `Friends.png`, `Activity details.png`.
- **Notes / Issues:** **No avatar/profile photo displayed!** **No Settings icon/button** anywhere on Profile — `Settings.png` is visually orphaned from the UI! Also no visible entry to `Personal records.png` or full Activity History list.

#### 27. `Edit profile.png`
- **On-screen Title:** `Edit profile`
- **Module:** Profile & Achievements
- **Purpose:** Modify user photo, full name, username, bio, and email address.
- **Bytes / SHA-256 Prefix:** `156,865 B` / `800ECAEEB2DF`
- **Important UI Components:** Topographic background, `Change photo` green-outlined button, 4 blank labeled inputs (`Full name`, `Username`, `Bio`, `Email`), bottom button stack.
- **Visible Buttons / Interactive Elements:** `Change photo`, 4 text inputs, `Save changes` (primary green button), `Cancel` (green-outlined secondary button).
- **Navigation Possibilities:** Entry from `Profile.png` (`Edit profile`) or `Settings.png` (`Account`); `Save changes` / `Cancel` → `Profile.png`.
- **Relevant User Actions:** Update profile details and avatar, save or cancel edits.
- **Related Screens:** `Profile.png`, `Settings.png`, `Fitness profile.png`.
- **Notes / Issues:** No current avatar preview; no pre-filled current values in inputs; `Email` change lacks re-verification warning; `Password` change (mentioned in `Settings.png` subtitle *"Profile and password"*) is missing from this screen! No unsaved-changes confirmation noted.

#### 28. `Achievements.png`
- **On-screen Title:** `Achievements`
- **Module:** Profile & Achievements
- **Purpose:** Display earned badge and record totals plus unlocked achievement cards.
- **Bytes / SHA-256 Prefix:** `159,822 B` / `73C80C123C66`
- **Important UI Components:** Concentric arc background, 2-col count cards (`Badges: 12`, `Records: 5`), 4 achievement cards (`First 5 km / Milestone`, `7-day streak / Consistency`, `100 km total / Distance`, `November finisher / Challenge`).
- **Visible Buttons / Interactive Elements:** None explicitly visible (`Records: 5` could link to `Personal records.png`).
- **Navigation Possibilities:** Entry from `Profile.png` (`Achievements`).
- **Relevant User Actions:** Browse earned milestones and records count.
- **Related Screens:** `Profile.png`, `Personal records.png`, `Challenges.png`.
- **Notes / Issues:** Zero badge icons/illustrations; no earned dates or descriptions; no locked/upcoming badges for motivation; tiny cropped white text artifact visible at the very bottom-left edge of the PNG; no back button.

---

### 3.11 Notifications & Settings

#### 29. `Notifications.png`
- **On-screen Title:** `Notifications`
- **Module:** Notifications & Settings
- **Purpose:** Notification inbox covering social interactions, goal nudges, challenge reminders, and offline sync status.
- **Bytes / SHA-256 Prefix:** `190,541 B` / `938FF5FBC05A`
- **Important UI Components:** Topographic background (bottom-anchored), 4 notification cards (`Priya liked your run / 2 min ago`, `Goal almost there / 3,760 steps left today`, `Challenge reminder / 6 days left`, `Sync pending / 1 activity will upload when online.`).
- **Visible Buttons / Interactive Elements:** Notification rows (implied deep links). No `Mark all read` or filter buttons.
- **Navigation Possibilities:** Entry point missing from `Home.png` (no bell icon!); deep-link targets: `Comments and reactions.png`, `Fitness goals.png`, `Challenge progress.png`, offline sync queue (missing).
- **Relevant User Actions:** Review alerts, tap to open related item.
- **Related Screens:** `Home.png`, `Comments and reactions.png`, `Fitness goals.png`, `Challenge progress.png`.
- **Notes / Issues:** **Excellent insight:** `"Sync pending / 1 activity will upload when online."` explicitly confirms offline queueing is a product expectation! However, unread/read visual distinction, `Clear/Mark read`, timestamps on all items, and an entry bell icon on `Home.png` are missing.

#### 30. `Settings.png`
- **On-screen Title:** `Settings`
- **Module:** Notifications & Settings
- **Purpose:** Manage account, privacy, connected devices, unit/notification/accessibility preferences, and log out.
- **Bytes / SHA-256 Prefix:** `193,859 B` / `E334D52683D9`
- **Important UI Components:** Topographic background (bottom-anchored), 3 navigation cards (`Account / Profile and password`, `Privacy / Who sees your activities`, `Connected devices / Watches and sensors`), 3 toggle rows (`Kilometres: On`, `Notifications: On`, `Reduce motion: Off`), `Log out` green-outlined button, bottom navigation bar (`Profile` active).
- **Visible Buttons / Interactive Elements:** `Account`, `Privacy`, `Connected devices`, 3 text-based toggles, `Log out`, bottom navigation tabs.
- **Navigation Possibilities:** `Account` → `Edit profile.png`; `Privacy` → `Privacy.png`; `Connected devices` → `Connected devices.png`; `Log out` → `Welcome.png` or `Log in.png` (after confirmation).
- **Relevant User Actions:** Navigate settings sub-screens, toggle units/notifications/reduce motion, log out.
- **Related Screens:** `Profile.png`, `Edit profile.png`, `Privacy.png`, `Connected devices.png`, `Welcome.png`.
- **Notes / Issues:** Strong inclusion of `Reduce motion` accessibility toggle! Missing visual chevron icons on navigation rows and switch controls on toggle rows. No `Delete account`, `Data export`, `Help/Support`, `Terms & Privacy Policy`, or `App version`. No `Log out` confirmation modal specified.

#### 31. `Connected devices.png`
- **On-screen Title:** `Devices` *(filename differs from screen title)*
- **Module:** Notifications & Settings
- **Purpose:** View status of paired wearables, sensors, and OS health integration, and initiate new device pairing.
- **Bytes / SHA-256 Prefix:** `209,092 B` / `551ED0F41DAA`
- **Important UI Components:** Topographic background, 3 device rows (`Sports watch / Connected`, `Heart rate strap / Not connected`, `Health app / Syncing steps`), bottom primary CTA.
- **Visible Buttons / Interactive Elements:** Device rows, `Pair a device` (primary green button).
- **Navigation Possibilities:** Entry from `Settings.png` (`Connected devices`); `Pair a device` → *missing BLE Pairing / Scan screen*.
- **Relevant User Actions:** Check sensor/health sync status, disconnect/manage device, pair a new device.
- **Related Screens:** `Settings.png`, `Permissions.png`, `Choose activity.png`.
- **Notes / Issues:** Statuses (`Connected`, `Not connected`, `Syncing steps`) lack color-coded indicators or icons; no last-synced timestamp, battery level, or unpair/sync-now action; no platform-specific naming (`Apple Health` vs. `Health Connect`).

#### 32. `Privacy.png`
- **On-screen Title:** `Privacy`
- **Module:** Notifications & Settings
- **Purpose:** Control default activity visibility, route privacy trimming (start/end hiding), leaderboard visibility, and public profile status.
- **Bytes / SHA-256 Prefix:** `176,320 B` / `88C31B8B22EB`
- **Important UI Components:** Topographic background (bottom-anchored), `Activity visibility / Followers only` row, 3 toggle rows (`Hide route start and end: On`, `Show on leaderboards: On`, `Public profile: Off`), bottom primary CTA.
- **Visible Buttons / Interactive Elements:** `Activity visibility` row (implied picker/modal), 3 text-based toggle rows, `Save privacy settings` (primary green button).
- **Navigation Possibilities:** Entry from `Settings.png` (`Privacy`).
- **Relevant User Actions:** Adjust visibility/privacy controls, save preferences.
- **Related Screens:** `Settings.png`, `Leaderboard.png`, `Activity feed.png`, `Profile.png`.
- **Notes / Issues:** Strong safety feature (`Hide route start and end`)! Missing explanation of hide radius (e.g., 200 m / 500 m); `Activity visibility` lacks picker options UI (`Everyone`, `Followers only`, `Only me`); text-based `On`/`Off` instead of accessible switch controls; no back button.

---

## 4. Duplicate, Similar & State-Variant Analysis

| Category | Findings |
|---|---|
| **Exact Binary Duplicates** | **None (0)** — every PNG has a unique SHA-256 hash. |
| **Live-Tracking State Variants** | `Live tracking.png` (active), `Paused.png` (paused), `GPS signal lost.png` (GPS lost) — 3 states of the same core tracking workflow. |
| **Structurally Similar Screens** | • `Create account.png` & `Log in.png` (shared diagonal-stripe auth template)<br>• `Activity summary.png` & `Activity details.png` (both titled `Morning run`, sequential pre-save vs. post-save views)<br>• `Fitness profile.png` & `Edit profile.png` (overlapping profile-creation vs. editing forms)<br>• `Analytics.png` & `Performance intelligence.png` (complementary metric/trend screens)<br>• `Challenge details.png` & `Challenge progress.png` (unjoined detail vs. joined progress views of `50 km December`) |
| **Reused Placeholder Graphics** | • Identical green S-curve route graphic reused in `Live tracking.png`, `Paused.png`, `Activity summary.png`, `Activity details.png`, `Explore.png`, `Activity feed.png`.<br>• Identical 7-bar chart height sequence reused in `Activity details.png` (both charts), `Analytics.png` (both charts), and `Challenge progress.png`. |

---

## 5. Filename vs. On-Screen Title Mismatches

| Filename | On-Screen Title | Observation |
|---|---|---|
| `Activity details.png` | `Morning run` | Activity-specific title (no back header) |
| `Activity feed.png` | `Community` | Module-level title |
| `Activity summary.png` | `Morning run` | Activity-specific title (same as `Activity details.png`) |
| `Challenge details.png` | `50 km December` | Challenge-specific title |
| `Challenge progress.png` | `Your progress` | Generic title; omits challenge name |
| `Choose activity.png` | `What are we doing?` | Conversational prompt |
| `Comments and reactions.png` | `Morning ride` | Activity-specific title |
| `Connected devices.png` | `Devices` | Shortened title |
| `Fitness goals.png` | `Goals` | Shortened title |
| `Fitness profile.png` | `Set up your profile` | Action title |
| `Home.png` | `Good morning, Hari` | Time-of-day greeting |
| `Live tracking.png` | `Running` | Selected activity type |
| `Log in.png` | `Welcome back` | Greeting title |
| `Performance intelligence.png` | `Performance` | Shortened title |
| `Permissions.png` | `Before you start` | Primer title |
| `Profile.png` | `Hariprasath` | User display name |
| `Welcome.png` | `Move. Track. Compete. Evolve.` | Brand tagline |
