# LFT-STRAVA — User Flows & Navigation Analysis

> **Project:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Scope:** Navigation architecture and end-to-end journeys derived strictly from the 32 exported PNG designs in `UI-desing/`.  
> **Notation:**
> - **Solid arrow (`→`)**: Transition directly supported by visible buttons/tabs in the designs.
> - **Dashed arrow (`-.->`)**: Implied or expected transition **without an explicit UI trigger** in the designs (missing button/icon/link).
> - **⚠ Missing**: Required screen/dialog not present in `UI-desing/`.

---

## 1. High-Level Navigation Architecture

```mermaid
flowchart TD
  Splash["Splash.png"] -.-> Welcome["Welcome.png"]
  Splash -.->|Authenticated session| Home["Home.png (Tab 1)"]

  Welcome -->|Get started| CreateAcc["Create account.png"]
  Welcome -->|Log in| Login["Log in.png"]
  CreateAcc -->|Create account| FitProf["Fitness profile.png"]
  FitProf -->|Continue| FitGoals["Fitness goals.png*"]
  FitProf -.->|Skip / Direct| Perms["Permissions.png"]
  FitGoals -.->|After setup| Perms
  Perms -->|Allow access / Not now| Home
  Login -->|Log in / Google / Apple| Home
  Login -.->|Forgot password| MissingReset["Missing: Reset Password"]

  subgraph Tabs["Bottom Navigation Tabs"]
    Home["Home.png"]
    Explore["Explore.png"]
    Choose["Choose activity.png (Record pill)"]
    Community["Activity feed.png (Community)"]
    Profile["Profile.png"]
  end

  Home -->|Quick start activity| Choose
  Home -.->|Avatar H| Profile
  Home -.->|Morning run card| ActDet["Activity details.png"]
  Home -.->|Suggested challenge| ChDet["Challenge details.png"]
  Home -.->|No icon!| Notif["Notifications.png"]
  Home -.->|No link!| Analytics["Analytics.png"]
  Analytics -.->|No link!| Perf["Performance intelligence.png"]
  Perf -->|View personal records| PRs["Personal records.png"]

  Choose -->|Start run| Live["Live tracking.png"]
  Live -->|Pause| Paused["Paused.png"]
  Paused -->|Resume| Live
  Live -.->|Signal drop| GPSLost["GPS signal lost.png"]
  GPSLost -.->|Signal restored| Live
  GPSLost -->|Pause| Paused
  Live -->|Finish activity| Summary["Activity summary.png"]
  Paused -->|Finish activity| Summary
  GPSLost -->|Finish activity| Summary
  Summary -.->|Save activity| ActDet

  Community -->|Comment action| Comments["Comments and reactions.png"]
  Community -.->|No sub-tab!| Friends["Friends.png"]
  Community -.->|No sub-tab!| Challenges["Challenges.png"]
  Challenges -.->|Card tap| ChDet
  Challenges -.->|Joined card| ChProg["Challenge progress.png"]
  ChDet -->|Join challenge| ChProg
  ChDet -->|View leaderboard| LB["Leaderboard.png"]
  ChProg -->|View leaderboard| LB

  Profile -->|Edit profile| EditProf["Edit profile.png"]
  Profile -.->|Achievements card| Ach["Achievements.png"]
  Profile -.->|Followers / Following| Friends
  Profile -.->|Morning run card| ActDet
  Profile -.->|No gear icon!| Settings["Settings.png"]
  Settings -.->|Account| EditProf
  Settings -.->|Privacy| Privacy["Privacy.png"]
  Settings -.->|Connected devices| Devices["Connected devices.png"]
  Settings -->|Log out| Welcome
```

*\*`Fitness goals.png` displays active populated progress values (`6,240 of 10,000 steps`, `24.6 of 30 km`), creating ambiguity over whether it belongs in onboarding or inside the authenticated `Home`/`Profile` experience.*

---

## 2. Detailed Journey Analysis (11 Core Flows)

### Flow 1: Registration & Onboarding

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 1.1 | `Splash.png` | App finishes launch initialization | `Welcome.png` | No active auth session token |
| 1.2 | `Welcome.png` | Tap **`Get started`** | `Create account.png` | None |
| 1.3 | `Create account.png` | Fill `Full name`, `Email`, `Password`; tap **`Create account`** | `Fitness profile.png` | Valid name, unique valid email, password policy met |
| 1.4 | `Fitness profile.png` | *(Optional)* `Add profile photo`, fill `Name`, pick `Level`, enter `Preferred activities` & `Your goal`, toggle `Use kilometres`; tap **`Continue`** | `Fitness goals.png` *or* `Permissions.png` | Account created; inputs validated |
| 1.5 | `Fitness goals.png` *(ambiguous)* | Review/add goal; proceed | `Permissions.png` *(or `Home.png` if post-onboarding)* | Onboarding goal step confirmed |
| 1.6 | `Permissions.png` | Tap **`Allow access`** or **`Not now`** | OS native dialogs → `Home.png` | OS permission callbacks handled |

- **Alternative Paths:** Returning users tap `Log in` on `Welcome.png`. Users tapping `Not now` on `Permissions.png` proceed to `Home.png` without permissions.
- **Missing Transitions / Gaps:**
  - No back button on `Create account.png`, `Fitness profile.png`, `Fitness goals.png`, or `Permissions.png`.
  - No `Log in` link on `Create account.png`.
  - No OAuth (`Google`/`Apple`) sign-up option on `Create account.png` (asymmetric with `Log in.png`).
  - No **Email verification** screen, **Terms/Privacy consent**, or **Onboarding progress indicator (e.g., Step 1 of 3)**.
  - No **Skip** action on `Fitness profile.png`.
  - No **Permission Denied Recovery** state when user declines OS Location/Health prompt after tapping `Allow access`.
  - `Fitness profile.png` `Continue` button destination (`Fitness goals.png` vs `Permissions.png`) is unconfirmed.

---

### Flow 2: Login & Authentication

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 2.1 | `Welcome.png` | Tap **`Log in`** | `Log in.png` | None |
| 2.2 | `Log in.png` | Enter `Email` & `Password`; tap **`Log in`** | `Home.png` *(or `Permissions.png` if first login on device)* | Valid credentials & network |
| 2.3 | `Log in.png` | Tap **`Continue with Google`** / **`Continue with Apple`** | OAuth sheet → `Home.png` *(or `Fitness profile.png` if new account)* | Provider SDK configured & user authorizes |
| 2.4 | `Log in.png` | Tap **`Forgot password`** | ⚠ **Missing: Password Reset Flow** | Registered email |

- **Alternative Paths:** First-time OAuth users may need `Fitness profile.png` onboarding if profile is incomplete.
- **Missing Transitions / Gaps:**
  - **Missing:** `Forgot password` / Reset Link / Set New Password screens.
  - **Missing:** Link from `Log in.png` to `Create account.png`, and back button to `Welcome.png`.
  - **Missing:** Invalid credentials error state, account lockout/rate-limit state, loading spinner on `Log in`, and MFA/2FA verification (if required later).
  - **Missing:** Expired session / token refresh re-auth state.

---

### Flow 3: Home Dashboard Navigation

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 3.1 | `Home.png` | Tap **`Quick start activity`** or bottom **`Record`** pill | `Choose activity.png` | Authenticated |
| 3.2 | `Home.png` | Tap **`H` avatar** *(implied)* | `Profile.png` | Authenticated |
| 3.3 | `Home.png` | Tap **`Morning run`** card *(implied)* | `Activity details.png` | At least 1 saved activity |
| 3.4 | `Home.png` | Tap **`Suggested challenge`** card *(implied)* | `Challenge details.png` | Active suggested challenge exists |
| 3.5 | `Home.png` | Tap bottom tabs (`Explore`, `Community`, `Profile`) | `Explore.png`, `Activity feed.png`, `Profile.png` | Authenticated |
| 3.6 | `Home.png` | Tap Hero Card (`This week 24.6 km`) *(implied)* | `Analytics.png` *(unconfirmed)* | No visual affordance exists |
| 3.7 | `Home.png` | Tap `Today's goal` steps card *(implied)* | `Fitness goals.png` *(unconfirmed)* | No visual affordance exists |

- **Alternative Paths:** New users with `0` activities or `0 km` require a first-run empty Home dashboard.
- **Missing Transitions / Gaps:**
  - **No Notification Bell icon** on `Home.png` — `Notifications.png` is unreachable!
  - **No explicit entry point** to `Analytics.png`, `Performance intelligence.png`, `Fitness goals.png`, or **Activity History list** (missing screen).
  - Redundant dual CTA: `Quick start activity` sits directly above the center `Record` pill.

---

### Flow 4: Starting a Fitness Activity

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 4.1 | Any tabbed screen | Tap center **`Record`** pill (or `Home` → `Quick start activity`) | `Choose activity.png` | Authenticated |
| 4.2 | `Choose activity.png` | Select one of 6 tiles (`Running`, `Walking`, `Cycling`, `Swimming`, `Gym`, `Hiking`) | Updates selected card to `#39E66B` & CTA label (e.g., `Start run`) | Tile selected |
| 4.3 | `Choose activity.png` | Tap **`Start run`** (dynamic CTA) | `Live tracking.png` | Location permission granted for outdoor GPS sports; sensor check complete |

- **Alternative Paths:** Indoor/non-GPS sports (`Gym`, `Swimming`) should bypass GPS lock wait.
- **Missing Transitions / Gaps:**
  - **No back/close button** on `Choose activity.png` to cancel starting an activity.
  - **No pre-activity GPS permission check modal** if user selected `Not now` on `Permissions.png`.
  - **No 3-2-1 countdown** state (optional UX convention) or **GPS acquiring / weak signal** pre-start warning.
  - **No sport-specific tracking screens** for `Gym` (sets/reps/rest timer) or `Swimming` (pool length/laps).
  - **No sensor/HR strap selector** shortcut (`Connected devices.png`).

---

### Flow 5: Live Activity Tracking

| Step | Starting Screen | User Action / Event | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 5.1 | `Live tracking.png` | Real-time timer & GPS ticks | Updates elapsed time, `Distance`, `Pace`, `Average pace`, `Speed`, map dot/route | Active workout, GPS `±4 m` |
| 5.2 | `Live tracking.png` | System loses GPS signal | `GPS signal lost.png` | Accuracy degrades / timeout |
| 5.3 | `GPS signal lost.png` | Signal returns | `Live tracking.png` | Valid GPS fix re-acquired |
| 5.4 | `Live tracking.png` | User backgrounds app / locks phone | ⚠ **Missing: Background Tracking Notification / Live Activity** | Background location permission |

- **Alternative Paths:** User can `Pause` or `Finish activity` from both `Live tracking.png` and `GPS signal lost.png`.
- **Missing Transitions / Gaps:**
  - **No Lock Screen control** (prevents sweat/accidental taps).
  - **No Android Foreground Service notification / iOS Live Activity (Dynamic Island)** design.
  - **No Fullscreen Map view toggle** to inspect the route in detail while moving.
  - **No Heart Rate / Cadence / Elevation live fields** when a strap/watch is paired.
  - **No Location Permission Revoked mid-run** error state.

---

### Flow 6: Pausing, Resuming & Stopping Activities

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 6.1 | `Live tracking.png` | Tap **`Pause`** | `Paused.png` | Workout active |
| 6.2 | `GPS signal lost.png` | Tap **`Pause`** | `Paused.png` | Workout active, GPS lost |
| 6.3 | `Paused.png` | Tap **`Resume`** | `Live tracking.png` | Workout paused (auto-rechecks GPS) |
| 6.4 | `Live tracking.png` / `Paused.png` / `GPS signal lost.png` | Tap **`Finish activity`** | `Activity summary.png` | Minimum workout state |

- **Alternative Paths:** *(Recommended)* Auto-pause triggers when speed drops to `0` for configured interval; user should also be able to **Discard** accidental/short workouts (`< 100 m` or `< 1 min`).
- **Missing Transitions / Gaps:**
  - **No `Finish activity?` confirmation dialog / Hold-to-finish** — severe risk of accidental stop during active tracking!
  - **No `Discard activity` button** on `Paused.png` or `Activity summary.png`.
  - **No Auto-Pause visual indicator**.
  - Visual inconsistency: `Finish activity` is dark-filled on `Live tracking.png` vs. green-outlined on `Paused.png` and `GPS signal lost.png`.

---

### Flow 7: Saving & Viewing Activity History

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 7.1 | `Activity summary.png` | Tap **`Save activity`** | `Activity details.png` or `Home.png` *(unconfirmed)* | Workout saved locally (queued if offline) |
| 7.2 | `Activity summary.png` | Tap **`Share`** | ⚠ **Missing: Share Card Preview / OS Share Sheet** | None |
| 7.3 | `Home.png` / `Profile.png` | Tap **`Morning run`** recent activity card | `Activity details.png` | Saved activity exists |
| 7.4 | `Notifications.png` | *(Offline context)* `"Sync pending — 1 activity will upload when online."` | ⚠ **Missing: Sync Queue / Retry View** | Connectivity restored |

- **Alternative Paths:** Offline save stores record locally and syncs later when network returns.
- **Missing Transitions / Gaps:**
  - **Critical missing screen: Activity History List** (chronological list with filters by sport/date/search — users can currently only tap the single most recent `Morning run`!).
  - **No Back button** on `Activity details.png`.
  - **No Edit / Delete / Share** controls on `Activity details.png`.
  - **No Activity Save Failure / Discard Confirmation** dialogs.
  - **No Title / Notes / Privacy selector** prior to tapping `Save activity` on `Activity summary.png`.

---

### Flow 8: Performance Analysis

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 8.1 | `Home.png` *(unconfirmed)* | Navigate to analytics *(no button shown)* | `Analytics.png` | Activity history available |
| 8.2 | `Analytics.png` | Toggle `Week / Month` *(currently non-styled text)* | Refreshes KPIs & bar charts in place | Historical aggregates available |
| 8.3 | `Analytics.png` *(unconfirmed)* | Open performance insights *(no button shown)* | `Performance intelligence.png` | Minimum activity baseline (TBD) |
| 8.4 | `Performance intelligence.png` | Tap **`View personal records`** | `Personal records.png` | User has recorded activities |

- **Alternative Paths:** `Achievements.png` shows `Records: 5` — could also deep-link to `Personal records.png`.
- **Missing Transitions / Gaps:**
  - **Orphaned entry:** Neither `Home.png` nor `Profile.png` visibly links to `Analytics.png` or `Performance intelligence.png`.
  - **No link between `Analytics.png` and `Performance intelligence.png`**.
  - **No back buttons** on `Analytics.png`, `Performance intelligence.png`, or `Personal records.png`.
  - **No drill-down** from `Personal records.png` cards to the corresponding `Activity details.png` or sport filter.
  - **No insufficient-data empty state** for new users (e.g., before score `74` can be computed).

---

### Flow 9: Community Interactions

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 9.1 | Any tabbed screen | Tap **`Community`** tab | `Activity feed.png` | Authenticated |
| 9.2 | `Activity feed.png` | Tap **Like** *(currently merged button!)* | Increment reaction count & active state | Online (or optimistic queue) |
| 9.3 | `Activity feed.png` | Tap **Comment** *(currently merged button!)* | `Comments and reactions.png` | Post exists |
| 9.4 | `Activity feed.png` | Tap **Share** *(currently merged button!)* | OS share sheet / internal repost | Post privacy allows sharing |
| 9.5 | `Comments and reactions.png` | Tap reaction card (`Likes` / `Fire` / `Claps`) | Toggle reaction | Authenticated |
| 9.6 | `Comments and reactions.png` | Type in `Add a comment`; tap **`Post`** | Appends comment to list | Non-empty text |
| 9.7 | `Community` / `Profile` *(missing trigger!)* | Open Friends | `Friends.png` | Authenticated |
| 9.8 | `Friends.png` | Search people / tap `Following` or `Followers` / tap `Follow back` | Filtered list or status toggle | Authenticated |

- **Alternative Paths:** Tapping a user (`Priya`, `Arun`, `Meena`) on `Activity feed.png`, `Friends.png`, or `Leaderboard.png` should open their profile.
- **Missing Transitions / Gaps:**
  - **Critical:** `Like 12 · Comment 3 · Share` is one combined button on `Activity feed.png`.
  - **No sub-navigation** inside `Community` (`Activity feed.png`) to switch between **Feed**, **Friends**, and **Challenges** (even though all three highlight the `Community` bottom tab!).
  - **Missing:** **Other User / Public Profile** screen.
  - **Missing:** **Report / Block / Mute** moderation actions and **Delete own comment**.
  - **Missing:** Back button on `Comments and reactions.png`.

---

### Flow 10: Challenges & Fitness Goals

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 10.1 | `Home.png` | Tap **`Suggested challenge`** card | `Challenge details.png` | Challenge active/available |
| 10.2 | `Community` *(missing trigger)* | Navigate to Challenges | `Challenges.png` | Authenticated |
| 10.3 | `Challenges.png` | Tap unjoined challenge | `Challenge details.png` | User not yet enrolled |
| 10.4 | `Challenges.png` | Tap joined challenge (`50 km December`) | `Challenge progress.png` | User enrolled |
| 10.5 | `Challenge details.png` | Tap **`Join challenge`** | `Challenge progress.png` *(updated joined state)* | Eligibility met |
| 10.6 | `Challenge details.png` / `Challenge progress.png` | Tap **`View leaderboard`** | `Leaderboard.png` | Challenge exists |
| 10.7 | `Fitness goals.png` | Tap **`Add a goal`** | ⚠ **Missing: Create/Edit Goal Screen/Sheet** | Authenticated |

- **Alternative Paths:** Completed challenges should show a finisher badge celebration state (`Achievements.png` shows `November finisher`).
- **Missing Transitions / Gaps:**
  - **State contradiction:** `Challenges.png` shows `50 km December` ~50% complete, while `Challenge details.png` for the same challenge displays `Join challenge`.
  - **Missing:** `Create/Edit Goal` form modal, `Leave challenge` confirmation, challenge completion/badge celebration dialog, and back buttons on all 4 challenge/goal/leaderboard screens.
  - **Missing:** Entry path from `Home.png` / `Profile.png` to `Fitness goals.png`, and from `Activity feed.png` to `Challenges.png`.

---

### Flow 11: Profile & Settings

| Step | Starting Screen | User Action | Destination Screen | Required Conditions |
|---|---|---|---|---|
| 11.1 | Any tabbed screen | Tap **`Profile`** tab | `Profile.png` | Authenticated |
| 11.2 | `Profile.png` | Tap **`Edit profile`** | `Edit profile.png` | Authenticated |
| 11.3 | `Edit profile.png` | Edit fields / `Change photo`; tap **`Save changes`** or **`Cancel`** | `Profile.png` | Valid inputs / confirmation |
| 11.4 | `Profile.png` | Tap **`Achievements`** card | `Achievements.png` | Authenticated |
| 11.5 | `Profile.png` | Tap **`Followers` / `Following`** cards *(implied)* | `Friends.png` | Authenticated |
| 11.6 | `Profile.png` | *(No icon shown!)* Open Settings | `Settings.png` | Authenticated |
| 11.7 | `Settings.png` | Tap **`Account`** | `Edit profile.png` *(missing Password change!)* | Authenticated |
| 11.8 | `Settings.png` | Tap **`Privacy`** | `Privacy.png` | Authenticated |
| 11.9 | `Settings.png` | Tap **`Connected devices`** | `Connected devices.png` | Authenticated |
| 11.10 | `Connected devices.png` | Tap **`Pair a device`** | ⚠ **Missing: BLE Scan & Pairing Flow** | Bluetooth & OS permissions |
| 11.11 | `Settings.png` | Tap **`Log out`** | `Welcome.png` or `Log in.png` | Confirmation dialog (missing) |

- **Alternative Paths:** `Settings.png` toggles (`Kilometres`, `Notifications`, `Reduce motion`) update preferences immediately or via save toast.
- **Missing Transitions / Gaps:**
  - **Orphaned screen:** `Settings.png` has **zero visible entry trigger** on `Profile.png` (missing gear icon!).
  - **Missing:** **Change Password** screen (referenced by `Settings.png` subtitle *"Profile and password"*, absent from `Edit profile.png`).
  - **Missing:** **Delete Account** flow (required for iOS App Store & Google Play Store compliance!).
  - **Missing:** **BLE Device Pairing / Troubleshooting** screens.
  - **Missing:** **Activity Visibility Picker** sheet on `Privacy.png`.
  - **Missing:** **Log out** confirmation modal (especially if an unsynced offline activity is queued!).
  - **Missing:** Back buttons on `Achievements.png`, `Edit profile.png`, `Settings.png`, `Privacy.png`, `Connected devices.png`, and `Notifications.png`.
  - **Missing:** Legal/Info screens (`Help & Support`, `Terms of Service`, `Privacy Policy`, `Data Export`).

---

## 3. Orphaned / Disconnected Screens Summary

Screens in `UI-desing/` that lack an **explicit visible incoming trigger** from another screen:

| Screen | Intended Parent | Why Disconnected |
|---|---|---|
| `Notifications.png` | `Home.png` | No bell/inbox icon on `Home.png` |
| `Settings.png` | `Profile.png` | No gear/settings icon on `Profile.png` |
| `Analytics.png` | `Home.png` (tab highlighted) | No card button or link leading to it |
| `Performance intelligence.png` | `Analytics.png` / `Home.png` | No card button or link leading to it |
| `Friends.png` | `Community` / `Profile.png` | `Activity feed.png` lacks sub-tabs; `Profile` counts aren't visibly tappable |
| `Challenges.png` | `Community` / `Home.png` | `Activity feed.png` lacks sub-tabs |
| `Fitness goals.png` | Onboarding *or* `Home`/`Profile` | Ambiguous placement; no visible trigger from `Home`/`Profile` |
| `Personal records.png` | `Performance intelligence.png` | Reachable via `Performance`, which itself is orphaned |
