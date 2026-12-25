# LFT-STRAVA — Feature Specification & Screen Mapping

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **MVP Scope Basis:** Confirmed **Hybrid MVP** (Outdoor GPS: Running, Walking, Cycling, Hiking; Indoor Manual: Gym, Swimming)  
> **Design Baseline:** 32 PNG screens in `UI-desing/` documented in [SCREEN_INVENTORY.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_INVENTORY.md) and [USER_FLOWS.md](file:///d:/WORK/LFT-STRAVA/planning/USER_FLOWS.md).  
> **Scope Notice:** Planning-only specification. Missing screens referenced from [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md) are **explicitly marked as missing/proposed** and are **not** silently counted as approved designs.

---

## 1. Module-by-Module Feature Breakdown (20 Modules)

### Module 1: Authentication and Identity (`AUTH`)
- **Purpose:** Securely create, verify, authenticate, recover, refresh, and delete user accounts.
- **Target Users:** Guest, Registered User, Fitness Enthusiast, Athlete.
- **Features:** Email/password signup & login, Google OAuth, Sign in with Apple *(mandatory on iOS if social login offered)*, password visibility toggle, forgot/reset password, change password, session refresh, logout (with unsynced-activity check), email verification, in-app account deletion.
- **User Actions:** Register, sign in, sign in via OAuth, request password reset, change password, sign out, delete account.
- **Inputs / Outputs:** *Inputs:* Full name, email, password, OAuth token, reset code. *Outputs:* Encrypted session tokens, auth state, account status, error messages.
- **Dependencies:** Encrypted OS storage (`Keychain`/`Keystore`), transactional email service, OAuth provider SDKs, offline upload queue status check on logout.
- **Functional Requirements:**
  - `FR-AUTH-01`: Allow email/password registration with format & password-strength validation and unique email enforcement.
  - `FR-AUTH-02`: Allow email/password sign-in with generic error messaging (*avoid leaking whether an email exists*).
  - `FR-AUTH-03`: Support **Google Sign-In and Sign in with Apple** across both Login and Signup entry points (`CONF-10`).
  - `FR-AUTH-04`: Provide password recovery (`Forgot password` → reset flow) and authenticated `Change password`.
  - `FR-AUTH-05`: Automatically refresh expired access tokens seamlessly when online; preserve local queued activities if re-auth is required.
  - `FR-AUTH-06`: Warn users before `Log out` if unsynced offline activities exist in the local queue.
  - `FR-AUTH-07`: Provide complete in-app account deletion with explicit multi-step confirmation and data removal disclosure (App Store / Play Store compliance).
- **Edge Cases:** Duplicate email signup; OAuth cancelled by user; OAuth email matches existing password account (account-linking prompt); offline app launch with cached valid/expired token; rate-limiting after repeated failed logins; logout attempted during active workout recording.

---

### Module 2: User Onboarding (`ONB`)
- **Purpose:** Guide new users from first launch through profile setup, goal awareness, and permission priming without friction.
- **Target Users:** Guest / newly registered users.
- **Features:** Branded `Splash` auth-gate, `Welcome` landing screen, `Set up your profile` step, **initial `Fitness goals` setup step (skippable, `CONF-09`)**, permission primer (`Before you start`), onboarding progress indicator.
- **User Actions:** Tap `Get started` or `Log in`, enter profile basics, skip optional steps, grant or defer OS permissions.
- **Inputs / Outputs:** *Inputs:* Auth state, experience tier, preferred sports, units, OS permission responses. *Outputs:* Completed onboarding flag, initial user preferences, persisted permission status.
- **Dependencies:** `AUTH`, `PROF`, OS permission frameworks (`Location`, `Notifications`, `Health`).
- **Functional Requirements:**
  - `FR-ONB-01`: `Splash` routes authenticated users to `Home` and unauthenticated users to `Welcome`.
  - `FR-ONB-02`: Pre-fill `Name` in `Fitness profile` from `Create account` (`Full name`) to avoid duplicate entry.
  - `FR-ONB-03`: Present clear pre-permission rationale for Location, Notifications, and Health Data before triggering native OS prompts.
  - `FR-ONB-04`: Allow users to defer permissions (`Not now`) and still reach `Home` with contextual re-prompts later when needed.
  - `FR-ONB-05`: Persist onboarding progress locally so an interrupted signup resumes cleanly without losing entered choices.
- **Edge Cases:** User denies Location/Health after tapping `Allow access`; user grants *Approximate* instead of *Precise* location; app killed mid-onboarding; returning user logs into a new device (skips profile creation, checks device permissions only).

---

### Module 3: Fitness Profile (`PROF`)
- **Purpose:** Store and display athlete identity, experience tier, preferred sports, bio, avatar, lifetime totals, and display units.
- **Target Users:** Registered User, Fitness Enthusiast, Athlete.
- **Features:** View own profile (`Profile.png`), edit photo/name/username/bio/email (`Edit profile.png`), choose experience tier (`New` / `Mid` / `Pro`), preferred activities selector, unit preference (`km` / `mi`), email re-verification warning, monogram avatar fallback (`"H"`).
- **User Actions:** Upload/change photo, edit profile fields, toggle units, navigate to achievements/friends/history/settings.
- **Inputs / Outputs:** *Inputs:* Display name, unique username, bio, avatar image, experience tier, preferred activities, unit toggle. *Outputs:* Updated athlete profile, resized CDN avatar URL, lifetime totals.
- **Dependencies:** `AUTH`, Media storage/CDN, Camera/Photo Library permissions, `PRIV`.
- **Functional Requirements:**
  - `FR-PROF-01`: Enforce unique, normalized usernames (`@handle`) with live availability validation.
  - `FR-PROF-02`: Support circular avatar upload with client-side crop/compression and monogram fallback if no photo is set.
  - `FR-PROF-03`: Convert all displayed distances, paces, speeds, and elevations dynamically when switching between `km` and `mi` without altering stored raw SI values.
  - `FR-PROF-04`: Prompt unsaved-changes confirmation when cancelling `Edit profile` with dirty fields.
  - `FR-PROF-05`: Trigger email re-verification when changing account email address.
  - `FR-PROF-06`: Provide a visible `Settings` entry trigger (gear icon) on `Profile`.
- **Edge Cases:** Photo upload fails offline (queue or prompt retry); username collision during concurrent save; inappropriate image/bio reported; email already bound to another account.

---

### Module 4: Home Dashboard (`HOME`)
- **Purpose:** Serve as the daily hub summarizing weekly progress, daily step goal, latest activity, suggested challenge, and quick workout access.
- **Target Users:** All authenticated users.
- **Features:** Personalized time-of-day greeting + avatar badge, hero weekly distance/goal card, active time & activity count cards, daily steps progress card, latest workout summary card, suggested challenge card, quick-start CTA, notification bell w/ unread badge, analytics entry teaser, Day-1 empty state, pull-to-refresh.
- **User Actions:** View summary stats, open latest activity, open suggested challenge, open notifications/profile/analytics/goals, start recording.
- **Inputs / Outputs:** *Inputs:* Aggregated weekly/daily stats, health step count, latest saved activity, suggested challenge, unread notification count. *Outputs:* Dashboard view, navigation triggers.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `GOAL`, `CHAL`, `NOTIF`, `DEV` (step sync), `ANLY`.
- **Functional Requirements:**
  - `FR-HOME-01`: Aggregate weekly totals across **all 6 Hybrid MVP activities** (outdoor distance + total active time + total workout count).
  - `FR-HOME-02`: Display cached dashboard data immediately on app launch and refresh when online (stale-while-revalidate).
  - `FR-HOME-03`: Include explicit navigation triggers to `Notifications` (bell icon), `Profile` (avatar), `Activity details` (recent card), `Challenge details`, `Analytics`, and `Activity History`.
  - `FR-HOME-04`: Show an encouraging first-run empty state when the user has `0` recorded activities instead of blank zero cards.
  - `FR-HOME-05`: Surface an offline/pending-sync indicator if queued activities have not yet uploaded.
- **Edge Cases:** User has `0` steps because Health Data permission was denied (hide or offer *"Connect Health"* CTA); week rollover at Monday 00:00 local timezone; duplicate counting when both phone GPS and Health app record the same workout; single-sport gym user showing `0.0 km` distance (highlight active time/sessions gracefully).

---

### Module 5: Activity Selection (`SEL`)
- **Purpose:** Provide a fast, unmistakable picker routing users into the correct tracking engine (**Outdoor GPS** vs. **Indoor Manual**) for all 6 Hybrid MVP activities.
- **Target Users:** All authenticated users.
- **Features:** 2×3 activity tile grid (`Running`, `Walking`, `Cycling`, `Hiking`, `Gym`, `Swimming`) with icons, contextual readiness banner (**GPS readiness** for outdoor 4; **No GPS needed / Indoor mode** for Gym & Swimming), dynamic primary CTA (`Start run`, `Start walk`, `Start ride`, `Start hike`, `Log gym workout`, `Log swim session`), optional sensor status chip, close/back button.
- **User Actions:** Choose activity, check GPS/sensor readiness, cancel back, launch tracking engine.
- **Inputs / Outputs:** *Inputs:* Selected activity type, Location permission state, live GPS accuracy, BLE sensor state. *Outputs:* Session initialization payload routed to Outdoor GPS Engine or Indoor Manual Engine.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `DEV`, Location permissions.
- **Functional Requirements:**
  - `FR-SEL-01`: Display all 6 confirmed Hybrid MVP activities with distinct icons and clear selected visual state.
  - `FR-SEL-02`: Route `Running`, `Walking`, `Cycling`, and `Hiking` strictly to the **Outdoor GPS Tracking Engine**.
  - `FR-SEL-03`: Route `Gym` and `Swimming` strictly to the **Indoor Workout Tracking Engine** with **zero GPS lock check or location permission prompt**.
  - `FR-SEL-04`: Show GPS accuracy/acquiring/denied state only when an outdoor GPS activity is selected.
  - `FR-SEL-05`: Persist the user's most recently selected activity as the convenient default while allowing instant switching.
  - `FR-SEL-06`: Provide a back/close control returning safely to the previous tab.
- **Edge Cases:** Location permission denied when user picks `Running` (contextual recovery prompt + option to pick `Gym`/`Swimming` instead); active workout already in progress when tapping `Record` (resume active session rather than starting a second one); airplane mode offline launch.

---

### Module 6: Outdoor GPS Tracking (`ACT-OUT`)
- **Purpose:** Reliably record outdoor distance, route, duration, pace/speed, elevation, and splits using device GPS — resilient to signal loss, backgrounding, crashes, and offline conditions.
- **Target Users:** Beginners to Pro Athletes (`Running`, `Walking`, `Cycling`, `Hiking`).
- **Features:** Live elapsed timer (tabular numerals), moving vs. elapsed time tracking, GPS accuracy indicator (`±m`), live route map & breadcrumb polyline, pause/resume (with pause duration timer), optional auto-pause, `GPS signal lost` recovery screen, screen-lock control (prevents sweat taps), finish confirmation dialog (or press-and-hold), Android foreground service notification, iOS Live Activity / Dynamic Island *(subject to `Q-18` minimum iOS deployment target technical evaluation & fallback behavior)*, crash-resilient local write log, offline recording & sync queue, post-workout summary & save/discard/share.
- **User Actions:** Start, monitor live metrics/map, lock/unlock controls, pause, resume, finish (confirmed), save or discard, share.
- **Inputs / Outputs:** *Inputs:* Periodic GPS coordinates (lat, lng, alt, accuracy, timestamp, speed), pause/resume events, activity type. *Outputs:* Crash-safe local telemetry log, completed activity record with polyline, splits, elevation gain, avg/current pace & speed, est. calories, PR highlight.
- **Dependencies:** `SEL`, `PRIV` (masking defaults), `HIST`, `PR`, `CHAL`, `GOAL`, `ACH`, Map SDK, Location OS services.
- **Functional Requirements:**
  - `FR-GPS-01`: Persist telemetry incrementally to local storage so OS kill, crash, or battery death enables session recovery on relaunch.
  - `FR-GPS-02`: Continue recording accurately in the background and while the device screen is locked, displaying live status via OS persistent notification (Android) / Live Activity (iOS).
  - `FR-GPS-03`: Filter low-accuracy GPS spikes and pauses so distance and pace remain accurate during stationary stops or brief tunnel drops.
  - `FR-GPS-04`: Transition cleanly to `GPS signal lost` when signal degrades past threshold while keeping timer running and resuming distance seamlessly once signal returns.
  - `FR-GPS-05`: Require explicit confirmation or press-and-hold gesture to `Finish activity`, and provide a `Discard` path with destructive confirmation.
  - `FR-GPS-06`: Save completed sessions locally first (`pending_sync`) so recording and saving work 100% offline.
  - `FR-GPS-07`: Never silently lose an activity if network upload fails; retry with exponential backoff upon reconnect.
- **Edge Cases:** Location permission revoked mid-run; approximate-only location enabled; GPS drift while paused indoors; phone reboot mid-workout; multi-hour battery saver throttling (Android OEMs); duplicate upload prevention via client-generated idempotency key; zero-distance/very short accidental recording (`< 50 m` or `< 1 min`).
- *Full per-sport specifications:* see [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md).

---

### Module 7: Indoor Workout Tracking (`ACT-IN`)
- **Purpose:** Enable fast, accurate manual logging for non-GPS indoor sessions (`Gym` and `Swimming`) without requiring location permissions or external wearables in MVP.
- **Target Users:** Gym-goers, swimmers, hybrid athletes.
- **Features:**
  - *Gym:* Session creation, searchable exercise picker + custom exercises, set/rep/weight entry, mark set complete, built-in configurable rest timer, live workout duration, notes, edit/delete sets & sessions.
  - *Swimming:* Pool session creation, pool length config (`25 m`, `50 m`, `25 yd`, custom), lap counter (`+1` / manual total), automatic distance calculation (`laps × pool length`), session duration, optional notes/stroke type, manual completion, edit/delete sessions.
  - *Shared:* Offline local persistence, sync queue integration, summary/save/discard flow.
- **User Actions:** Create indoor session, add/edit/remove exercises/sets or configure pool length/laps, run rest timer, save, discard, edit or delete saved session.
- **Inputs / Outputs:** *Inputs:* Exercise IDs, sets, reps, weight (`kg`/`lb`), rest seconds; pool length, lap count, duration, notes. *Outputs:* Standardized indoor activity record (volume lifted / total swim distance, duration, exercises/laps breakdown).
- **Dependencies:** `SEL`, `HIST`, `GOAL`, `ANLY`, `PR`, `ACH`, local storage.
- **Functional Requirements:**
  - `FR-IND-01`: Operate completely without GPS, Location permissions, or internet connectivity.
  - `FR-IND-02`: For Gym, compute total sets, total reps, total volume (`sets × reps × weight`), and workout duration automatically.
  - `FR-IND-03`: For Swimming, compute total distance (`laps × pool length`) automatically and allow overriding duration or lap count before saving.
  - `FR-IND-04`: Allow saving incomplete drafts locally if the user switches apps or receives a call mid-session.
  - `FR-IND-05`: Allow editing and deleting completed Gym and Swimming sessions with recalculated totals/PRs.
  - `FR-IND-06`: Distinguish MVP manual tracking clearly from future wearable-assisted auto-lap / HR tracking.
- **Edge Cases:** Bodyweight gym exercises (`weight = 0` / bodyweight flag); mixed `kg`/`lb` display conversion; accidental negative/zero reps or pool length; rest timer notification while app is backgrounded; swim session entered directly post-workout vs. live timer.
- *Full per-sport specifications:* see [ACTIVITY_REQUIREMENTS.md](file:///d:/WORK/LFT-STRAVA/planning/ACTIVITY_REQUIREMENTS.md).

---

### Module 8: Activity History (`HIST`)
- **Purpose:** Provide a complete, searchable, filterable chronological archive of all saved outdoor and indoor activities *(addresses critical missing screen gap `C-05`)*.
- **Target Users:** All authenticated users.
- **Features:** Chronological activity list (grouped by week/month), sport-type filter chips (All + 6 sports), date range filter, search by title/notes, sync status badge (`Synced`, `Pending`, `Failed` + Retry), pagination/infinite scroll, pull-to-refresh, empty state.
- **User Actions:** Browse history, filter by sport/date, search, retry failed sync, tap item to open `Activity details`.
- **Inputs / Outputs:** *Inputs:* Filter criteria, pagination cursor, local pending-sync queue. *Outputs:* Unified ordered list of saved + unsynced local activities.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `DET`, local offline queue.
- **Functional Requirements:**
  - `FR-HIST-01`: Merge local `pending_sync` / `failed` activities seamlessly into the user's chronological history list with clear status indicators.
  - `FR-HIST-02`: Support filtering by any of the 6 Hybrid MVP activity types and searching by title.
  - `FR-HIST-03`: Preserve scroll position when returning from `Activity details`.
  - `FR-HIST-04`: Offer manual `Retry sync` for failed uploads directly from the list.
- **Edge Cases:** Brand-new user with 0 activities; deleted activity removed optimistically while offline; timezone shifts across travel days; very large histories (1,000+ workouts) requiring pagination.

---

### Module 9: Activity Details (`DET`)
- **Purpose:** Deliver an in-depth breakdown of any single saved activity, adapted to outdoor GPS vs. indoor manual data.
- **Target Users:** Activity owner + authorized viewers (per `Privacy`).
- **Features:** Top header with Back button + overflow menu (`Edit`, `Change Privacy`, `Share`, `Delete`), title/date/time/sport header, top-level summary KPIs (distance/time/pace/elevation/calories for GPS; volume/sets/reps for Gym; distance/laps/pool length for Swim), route map (GPS only; **privacy-masked for other viewers**), interactive pace & elevation charts (GPS only), **complete** splits list (all km/mi + partial split), exercise-by-exercise breakdown (Gym), PR badge highlight, GPS accuracy metadata, social reaction/comment shortcut.
- **User Actions:** Inspect stats/charts/splits/route, edit title/notes/privacy, share, delete (with confirmation), navigate to comments/reactions.
- **Inputs / Outputs:** *Inputs:* Activity ID, viewer permission context, unit preference. *Outputs:* Authorized activity detail payload (masked route if viewer ≠ owner and masking is On).
- **Dependencies:** `HIST`, `PRIV`, `PR`, `SOC`, Map SDK, Charting library.
- **Functional Requirements:**
  - `FR-DET-01`: Render sport-appropriate layouts (route + pace/elevation + full splits for Outdoor; sets/reps/volume for Gym; pool length + laps + distance for Swim).
  - `FR-DET-02`: Display **all** computed splits (fixing the truncated 3-of-5 splits bug noted in `UI_UX_AUDIT.md`) with clear axis labels and units on every chart.
  - `FR-DET-03`: Enforce server-side privacy masking when viewed by anyone other than the owner.
  - `FR-DET-04`: Support editing title, description/notes, and activity visibility, plus deleting with confirmation (recomputing downstream goals/PRs/challenges).
- **Edge Cases:** Activity recorded with partial GPS dropout (render gap segment cleanly without straight-line spike); viewer lacks access after privacy changed to `Only me`; deleting an activity that holds a PR or challenge contribution (recompute fallback PR/progress); no splits if distance < 1 km.

---

### Module 10: Performance Analytics (`ANLY`)
- **Purpose:** Aggregate training volume and trends over time across all sports so users can spot progress and consistency.
- **Target Users:** Registered User, Fitness Enthusiast, Athlete.
- **Features:** Segmented timeframe toggle (`Week` / `Month` / future `Year`), sport filter (`All sports` + individual 6 sports), summary KPI cards (Distance, Duration, Workouts — replacing run-only `"Runs"` label — plus Gym Volume in P1), interactive bar charts with X/Y axes, units, dates, and tap tooltips, cached offline view, insufficient-data empty state.
- **User Actions:** Switch timeframe, filter by sport, inspect bar tooltips, drill into `Performance intelligence`.
- **Inputs / Outputs:** *Inputs:* Timeframe, sport filter, user timezone, unit preference. *Outputs:* Bucketed aggregates and chart series.
- **Dependencies:** `HIST`, `ACT-OUT`, `ACT-IN`, Charting library.
- **Functional Requirements:**
  - `FR-ANLY-01`: Render a clear interactive segmented toggle (`Week` / `Month`) with unmistakable active state.
  - `FR-ANLY-02`: Include labeled axes, units (`km`/`mi`, `min`/`hr`), date ticks, and zero-baseline handling on every chart.
  - `FR-ANLY-03`: Aggregate duration and workout counts across all 6 sports; display distance charts for distance-based sports and avoid misleading `0 km` framing for Gym-only filters.
  - `FR-ANLY-04`: Use real aggregated data (replacing identical `"sample data"` placeholders).
- **Edge Cases:** New user with < 7 days of data; outlier single long ride dominating bar scale; DST/week-boundary alignment; offline viewing of cached previous week.

---

### Module 11: Personal Records (`PR`)
- **Purpose:** Automatically track, celebrate, and surface best performances across supported sports.
- **Target Users:** Fitness Enthusiast, Athlete, motivating beginners on milestones.
- **Features:** Running PRs (`1 km`, `5 km`, `10 km`, `Longest run`, `Best avg pace`), Walking (`Longest walk`), Cycling (`Longest ride`, future fastest 20/40 km), Hiking (`Longest hike`, `Highest elevation gain`), Swimming (`Longest swim`), Gym (`Heaviest weight / Max reps` per exercise — P1), date achieved & link to source activity, dynamic units (`km`/`mi`).
- **User Actions:** View PRs, filter by sport, tap PR card to open source `Activity details`.
- **Inputs / Outputs:** *Inputs:* Saved/edited/deleted activity telemetry & sport type. *Outputs:* Verified PR table with timestamps and source activity IDs.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `DET`, `ACH`, Anti-cheat anomaly check.
- **Functional Requirements:**
  - `FR-PR-01`: Detect new PRs automatically when an activity is saved and highlight them on `Activity summary` and `Activity details`.
  - `FR-PR-02`: Always display explicit distance/time/weight units on every PR card (fixing `Longest: 14.2` missing-unit gap).
  - `FR-PR-03`: Link each PR card to its source activity and display the date achieved.
  - `FR-PR-04`: Recompute PRs cleanly when the source activity is edited or deleted.
  - `FR-PR-05`: Exclude obviously anomalous GPS spikes (flagged for review) from silently overwriting legitimate PRs; allow user to keep/review if legitimately earned.
- **Edge Cases:** Very short workout with noisy 1 km GPS jump; deleted activity was current PR (revert to next-best valid record); indoor gym PRs across units (`kg` vs. `lb`); empty PR state for new user.

---

### Module 12: Goals and Progress (`GOAL`)
- **Purpose:** Help users set realistic personal fitness targets and track live progress across daily, weekly, monthly, and custom performance goals.
- **Target Users:** Beginners, Fitness Enthusiasts, Athletes.
- **Features:** Active goals list (`Weekly distance`, `Monthly activities`, `Custom time/distance target`; `Daily steps` enabled in `v1.1` w/ Health step sync), progress bars with percentages & units, **available both during onboarding (starter setup) AND post-onboarding dashboard (`CONF-09`)**, **Create Goal** / **Edit Goal** / **Delete Goal** modal sheet *(missing UI gap)*, goal-completion celebration/notification, unit conversion.
- **User Actions:** View goal progress, add goal, edit target, delete goal, receive near-completion nudges.
- **Inputs / Outputs:** *Inputs:* Goal type, target value, timeframe, eligible sport(s). *Outputs:* Live completion percentage, remaining target, status (`in_progress`, `achieved`, `missed`).
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `DEV` (step sync), `NOTIF`.
- **Functional Requirements:**
  - `FR-GOAL-01`: Update goal progress automatically upon saving, editing, or deleting qualifying activities or syncing steps.
  - `FR-GOAL-02`: Support creating, editing, and deleting personal goals via a dedicated modal/sheet.
  - `FR-GOAL-03`: Prevent duplicate counting across synced health steps/workouts and native GPS logs where source IDs match.
  - `FR-GOAL-04`: Display accurate remaining amounts using user's selected unit (`km` / `mi`).
- **Edge Cases:** Goal set to `0` or negative (reject); goal target changed mid-week (recalculate progress immediately); `Daily steps` unavailable when Health Data permission is denied; Gym user creating a `Monthly workouts` or `Weekly active time` goal instead of distance.

---

### Module 13: Community and Social Feed (`SOC`)
- **Purpose:** Foster motivation and accountability through friends' shared activities, reactions, comments, and sharing — while keeping privacy and safety central.
- **Target Users:** Registered User, Fitness Enthusiast, Athlete, Community Moderator.
- **Features:** Sub-navigation tabs (`Feed` / `Friends` / `Challenges`), paginated friend activity cards (avatar, timestamp, sport icon, summary metrics, **privacy-masked** route thumbnail where applicable), **3 separate interactive buttons** (`Like/React`, `Comment`, `Share` — fixing `C-02`), multi-reaction thread (`Likes`, `Fire`, `Claps` w/ active state), comment composer & thread, delete own comment, report/block/mute menu, pull-to-refresh, empty state. **`Explore` (`v1.0`, `CONF-14`):** People discovery search + curated route listings (`Riverside loop`, `Hill climb`).
- **User Actions:** Browse feed, toggle reactions, open thread, post/delete own comment, share post, report/block abusive content/users.
- **Inputs / Outputs:** *Inputs:* Viewer social graph, reaction type, comment text, report reason. *Outputs:* Authorized feed items (respecting visibility & route masking), updated counts, moderation tickets.
- **Dependencies:** `FRD`, `PRIV`, `DET`, `NOTIF`, Moderation tooling.
- **Functional Requirements:**
  - `FR-SOC-01`: Render `Like/React`, `Comment`, and `Share` as **three distinct interactive controls** with active toggled states and `≥ 44 × 44 pt` hit targets.
  - `FR-SOC-02`: Filter feed strictly server-side to exclude `Only me` activities, blocked users, and non-followed `Followers only` activities.
  - `FR-SOC-03`: Strip masked start/end route segments before sending any polyline/thumbnail to viewers other than the owner.
  - `FR-SOC-04`: Support consistent card layout across both GPS activities (map preview) and indoor Gym/Swim activities (clean metric highlight card — no blank route box).
  - `FR-SOC-05`: Provide `Report` and `Block` actions on posts/comments/profiles and `Delete` on user's own comments (App Store UGC safety requirement).
  - `FR-SOC-06`: Surface consistent relative timestamps (`2m ago`, `Today, 6:30 AM`) and athlete avatars/monograms.
- **Edge Cases:** Offline reaction/comment attempt (optimistic state or clear retry message); comment posted on activity whose owner just deleted it or flipped it to `Only me`; empty feed for new user with 0 friends; very long comment text/spam throttling.

---

### Module 14: Friends and Following (`FRD`)
- **Purpose:** Enable users to discover athletes, manage Following/Followers relationships, and control who sees their `Followers only` activities.
- **Target Users:** All authenticated users.
- **Features:** People search (name/`@username`), `Following` / `Followers` count & active tab toggle, explicit action buttons (`Follow`, `Following`, `Follow back`, `Requested` for private profiles), block/unblock management, **Public/Friend Profile view** *(missing screen)*, empty search/list states.
- **User Actions:** Search users, toggle Following/Followers lists, follow/unfollow, approve/reject follow requests (for private profiles), open another user's profile, block/report.
- **Inputs / Outputs:** *Inputs:* Search query, target user ID, relationship action. *Outputs:* Filtered user list, updated follower/following counts, relationship status.
- **Dependencies:** `SOC`, `PROF`, `PRIV`, `NOTIF`.
- **Functional Requirements:**
  - `FR-FRD-01`: Render explicit follow-state action buttons rather than plain grey subtitle text (`Follow back`).
  - `FR-FRD-02`: Respect `Public profile: Off` by requiring approval before revealing `Followers only` activities (`Pending` / `Requested` state).
  - `FR-FRD-03`: Immediately remove mutual visibility and feed/comment access when one user blocks another.
  - `FR-FRD-04`: Debounce people search and exclude blocked accounts from results.
- **Edge Cases:** Self-search/follow prevented; race condition double-tapping `Follow`; private account switches from Public→Private (existing followers retained unless manually removed); user with 0 followers/following.

---

### Module 15: Challenges and Leaderboards (`CHAL`)
- **Purpose:** Drive friendly competition and consistency through time-bound challenges, personal progress tracking, and fair ranked leaderboards.
- **Target Users:** All authenticated users; Platform Admin (catalog management); Community Moderator (flagged entries).
- **Features:** Challenge catalog with filters (`Active`, `Joined`, `Upcoming`, `Completed`), **distinct** `Unjoined` (`Challenge details` → `Join challenge`) vs. `Joined` (`Challenge progress` → `Leave challenge` / `View progress`) vs. `Completed` states, days left, participant count, reward badge preview, daily needed target math, daily distance bar chart, leaderboard (`Friends` vs `All` filter, highlighted `You` row, pagination), challenge rules & activity eligibility.
- **User Actions:** Browse/filter challenges, view details/rules, join, track daily progress, inspect leaderboard, leave challenge (with confirmation).
- **Inputs / Outputs:** *Inputs:* Challenge ID, user enrollment, qualifying saved activities, privacy toggle (`Show on leaderboards`). *Outputs:* Progress delta, daily pace target, ranked standings, finisher badge award.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `PRIV`, `ACH`, `NOTIF`, Anti-cheat service.
- **Functional Requirements:**
  - `FR-CHAL-01`: Maintain consistent enrollment state across `Challenges`, `Challenge details`, and `Challenge progress` (resolving the `50 km December` joined-vs-`Join challenge` contradiction).
  - `FR-CHAL-02`: Count **only eligible activity types** defined by the challenge (e.g., Running/Walking for `50 km December`; Cycling for `100 km Ride`).
  - `FR-CHAL-03`: Display challenge name and explicit units (`km`/`mi`) on `Challenge progress`.
  - `FR-CHAL-04`: Highlight the current user's row on `Leaderboard` and provide `Friends` / `All` scope filtering.
  - `FR-CHAL-05`: Exclude users with `Show on leaderboards: Off` from public/challenge rankings while still letting them earn the badge personally!
  - `FR-CHAL-06`: Hold flagged suspicious entries from public podium impact pending review rather than auto-banning users on a single GPS glitch.
- **Edge Cases:** Joining a challenge mid-month (define whether prior month activities count retroactively — see `PRODUCT_DECISIONS.md`); leaving & rejoining a challenge; deleting a qualifying activity (recalculate progress/rank); offline workout synced after challenge end date (grace period rule); tie-breaking rule on identical distances.

---

### Module 16: Achievements and Rewards (`ACH`)
- **Purpose:** Celebrate consistency, distance milestones, PRs, and completed challenges with motivating badges and record counts.
- **Target Users:** Beginners (early milestones like `First 5 km`), Enthusiasts (`7-day streak`, `100 km total`), Athletes (`Finisher` challenge badges).
- **Features:** Total badges & records counters, earned badges list with custom icons, category (`Milestone`, `Consistency`, `Distance`, `Challenge`), description & earned date, locked/in-progress badges (P1), link from `Records` card to `Personal records`, celebration toast/modal upon unlock.
- **User Actions:** Browse earned/locked badges, inspect badge criteria/date, jump to `Personal records`, share badge (P1).
- **Inputs / Outputs:** *Inputs:* Qualifying activities, streaks, challenge completions, PR updates. *Outputs:* Unlocked badge records, notification/celebration event.
- **Dependencies:** `ACT-OUT`, `ACT-IN`, `CHAL`, `PR`, `NOTIF`.
- **Functional Requirements:**
  - `FR-ACH-01`: Award badges deterministically from verified activity/streak/challenge milestones with idempotent server logic (no duplicate awards).
  - `FR-ACH-02`: Display badge title, category, description, visual icon, and date earned.
  - `FR-ACH-03`: Link `Records` count directly to `Personal records`.
  - `FR-ACH-04`: Ensure clean layout without edge cropping (fixing `Achievements.png` bottom-left artifact).
- **Edge Cases:** Offline activity synced late preserves correct streak day based on **activity local date**; deleted activity that triggered a milestone (decide policy: revoke vs. keep — recorded in `PRODUCT_DECISIONS.md`); zero badges Day-1 empty state.

---

### Module 17: Notifications (`NOTIF`)
- **Purpose:** Deliver timely, user-controlled alerts for social activity, goal nudges, challenge reminders, and critical offline sync status.
- **Target Users:** All authenticated users.
- **Features:** Bell icon + unread badge on `Home`, unified inbox (`Notifications.png`), read/unread visual state, `Mark all read`, deep links to source screen, push notification delivery (FCM/APNs), **local offline `Sync pending` card** merged into inbox, quiet/category preferences (P1).
- **User Actions:** Open inbox, tap notification to deep-link, mark read / mark all read, tap `Sync pending` to view/retry queue, toggle notifications in `Settings`.
- **Inputs / Outputs:** *Inputs:* Server notification events, local offline upload queue count, OS push permission status. *Outputs:* Push alerts, unified inbox list, unread count.
- **Dependencies:** `SOC`, `GOAL`, `CHAL`, `ACH`, `SET`, local sync queue, FCM/APNs.
- **Functional Requirements:**
  - `FR-NOTIF-01`: Provide a visible notification bell/badge on `Home` linking directly to `Notifications`.
  - `FR-NOTIF-02`: Merge real-time local offline queue state (`Sync pending / N activities will upload when online`) into `Notifications` even with no network.
  - `FR-NOTIF-03`: Distinguish unread vs. read notifications visually (non-color cue + green dot) and display timestamps on all items.
  - `FR-NOTIF-04`: Respect user `Notifications: Off` preference and OS notification permission state.
  - `FR-NOTIF-05`: Route notification taps safely (handle deleted target posts/challenges gracefully).
- **Edge Cases:** Tapping a push notification for a deleted comment/activity; duplicate notifications on rapid likes; user logs out (clear push token binding to prevent leaking next user's alerts on shared device); offline tap on social deep-link.

---

### Module 18: Connected Devices (`DEV`)
- **Purpose:** Manage platform health integrations (`Apple Health` / `Health Connect`) and external wearables/sensors (sports watches, BLE heart rate straps).
- **Target Users:** Enthusiasts and Athletes using wearables/health apps; Beginners syncing daily steps.
- **Features:** Platform-accurate health app card (`Apple Health` on iOS / `Health Connect` on Android), status rows (`Connected`, `Not connected`, `Syncing steps`) w/ colored status dots + icons + last-synced timestamp, manual `Sync now`, disconnect/unpair option, `Pair a device` flow (BLE scan/pairing — P2), battery indicator (P2).
- **User Actions:** Connect/disconnect Health platform, view sync status, trigger manual sync, pair/unpair BLE sensor (P2).
- **Inputs / Outputs:** *Inputs:* OS Health permissions, step/workout records, BLE device IDs/services. *Outputs:* Synced step totals for `Home`/`Goals`, sensor stream availability for `Live tracking` (P2).
- **Dependencies:** `HOME`, `GOAL`, `ONB` (`Permissions`), `ACT-OUT`, OS HealthKit/Health Connect, BLE stack (P2).
- **Functional Requirements:**
  - `FR-DEV-01`: Use platform-accurate naming (`Apple Health` on iOS; `Health Connect` on Android).
  - `FR-DEV-02`: In MVP, support **daily step-count sync** from OS health platform (with explicit permission + disconnect control).
  - `FR-DEV-03`: Deduplicate imported health workouts/steps against native LFT-STRAVA sessions so totals are never double-counted.
  - `FR-DEV-04`: Display clear connection status, last-synced timestamp, and actionable error recovery if permissions are revoked.
  - `FR-DEV-05`: Defer full BLE HR-strap/cadence streaming and third-party watch cloud imports (Garmin/Coros/Polar/Fitbit) cleanly to P2 *(see `MVP_SCOPE.md`)*.
- **Edge Cases:** `Health Connect` not installed on older Android versions; Bluetooth turned off during pairing attempt; health sync permission revoked in OS Settings; multiple sources reporting steps simultaneously (phone + watch).

---

### Module 19: Privacy and Security (`PRIV`)
- **Purpose:** Protect user location, personal data, social boundaries, and settings through transparent privacy-by-default controls.
- **Target Users:** All authenticated users; Community Moderator & Platform Admin (enforcement boundaries).
- **Features:** Default `Activity visibility` picker (`Everyone`, `Followers only`, `Only me`), `Hide route start and end` toggle (**default `500 m`, user-selectable `200 m`, `500 m`, or `1 km`**, `CONF-13`), `Show on leaderboards` toggle, `Public profile` toggle, per-activity visibility override, `Reduce motion` accessibility toggle, **Data export (`v1.1`)**, **Delete account (`v1.0`)**, **Terms & Privacy Policy**, blocked users list, `Save privacy settings` confirmation.
- **User Actions:** Choose default visibility, toggle route masking/leaderboard/public profile, adjust per-activity privacy, export own data, delete account, manage blocked users.
- **Inputs / Outputs:** *Inputs:* Privacy flags, masking radius, visibility tier. *Outputs:* Persisted server-enforced privacy rules, downloadable export archive, account deletion confirmation.
- **Dependencies:** `ACT-OUT`, `DET`, `SOC`, `CHAL`, `FRD`, `AUTH`.
- **Functional Requirements:**
  - `FR-PRIV-01`: Enforce `Activity visibility` (`Everyone`, `Followers only`, `Only me`) **strictly server-side** across feed, details, search, and profile endpoints.
  - `FR-PRIV-02`: Trim masked start and end coordinates **server-side** whenever `Hide route start and end` is enabled, before exposing routes or map thumbnails to any viewer ≠ owner.
  - `FR-PRIV-03`: Explain clearly what radius is hidden when `Hide route start and end` is `On`, and warn when switching to `Everyone` / `Public profile: On`.
  - `FR-PRIV-04`: Provide accessible native Switch controls (replacing bare `"On"/"Off"` text) and an explicit `Activity visibility` picker modal.
  - `FR-PRIV-05`: Allow users to request/download a copy of their personal activity data (JSON/GPX/CSV — P1) and permanently delete their account (P0 compliance).
  - `FR-PRIV-06`: Respect `Reduce motion` (`Settings.png`) across animations and decorative background motifs.
- **Edge Cases:** Activity starts and ends within the same short masking radius (hide full route map preview for others; keep summary stats); user toggles `Hide route start and end` ON retroactively (apply to previously shared activities too); user sets `Show on leaderboards: Off` mid-challenge (immediately hide from ranking while preserving personal progress).

---

### Module 20: AI Fitness Intelligence (`AI`)
- **Purpose:** Transform recorded training history into understandable, encouraging, **transparent, and non-medical** performance scores and coaching insights.
- **Target Users:** Fitness Enthusiasts, Athletes, motivated Beginners *(feature-flagged beyond `v1.0`: rule-based `Performance score` in `v1.1`; advanced AI coaching & insights in `Phase 2+`, `CONF-16`)*.
- **Features:** `Performance score · Experimental` (0–100 composite estimate from pace/consistency), amber `#FFB547` experimental badge, explicit *"Not a medical measure."* disclaimer, `Consistency` bar (`4 of 5 planned days`), `Weekly distance` 6-week trend chart, rule-based `Training insight` card, `"How is this calculated?"` methodology modal (P1), **future P2/P3:** adaptive training plans, recovery guidance, personalized AI coach chat, multi-sport load balance.
- **User Actions:** View score/trend/insight, inspect calculation explanation, tap `View personal records`.
- **Inputs / Outputs:** *Inputs:* Rolling 4–6 weeks of completed activities (pace, duration, consistency, planned days). *Outputs:* Score estimate (or `"Not enough data yet"`), trend chart, non-medical coaching tip.
- **Dependencies:** `ANLY`, `HIST`, `PR`, `GOAL`.
- **Functional Requirements:**
  - `FR-AI-01`: Always label the score/insight clearly as **`Experimental`** (using `#FFB547` accent) and display *"Not a medical measure."*
  - `FR-AI-02`: Display a transparent insufficient-data state for new users (e.g., fewer than minimum baseline workouts — threshold TBD in `PRODUCT_DECISIONS.md`) rather than fabricating a misleading score.
  - `FR-AI-03`: Start MVP/P1 with **deterministic, explainable, rule-based** scoring and insights — do **not** deploy unvalidated black-box medical/injury claims or auto-prescribe extreme training loads.
  - `FR-AI-04`: Never use sensitive location/social content unnecessarily inside insight generation; allow opting out of personalized AI features in future phases.
- **Edge Cases:** User returns from injury/illness break (gentle consistency insight, never shaming); Gym-only or Swim-only user (don't evaluate using running pace alone!); anomalous GPS spike distorting pace trend (exclude flagged outliers).

---

## 2. Complete Screen-to-Feature Mapping (32 Existing Approved Designs)

> Source baseline: [SCREEN_INVENTORY.md](file:///d:/WORK/LFT-STRAVA/planning/SCREEN_INVENTORY.md) & [USER_FLOWS.md](file:///d:/WORK/LFT-STRAVA/planning/USER_FLOWS.md).  
> **Note:** No unapproved screens are added to this table.

| # | Screen (`UI-desing/`) | Product Module(s) | Key User Action(s) | Required Functionality | Backend Requirement | Local Storage Requirement | Permission(s) | Related Screens |
|---:|---|---|---|---|---|---|---|---|
| 1 | `Splash.png` | `ONB`, `AUTH` | Launch app | Session gate, font/brand load | Session verification / token refresh | SecureStore auth token | None | `Welcome`, `Home` |
| 2 | `Welcome.png` | `ONB`, `AUTH` | Tap `Get started` / `Log in` | Route new vs. returning user | None | None | None | `Splash`, `Create account`, `Log in` |
| 3 | `Create account.png` | `AUTH` | Submit registration | Validate & create account | User registration API | Store tokens securely | None | `Welcome`, `Log in`, `Fitness profile` |
| 4 | `Log in.png` | `AUTH` | Email/OAuth login, `Forgot password` | Authenticate user | Login / OAuth / Reset APIs | Store tokens securely | None | `Welcome`, `Create account`, `Home` |
| 5 | `Fitness profile.png` | `ONB`, `PROF` | Set photo, name, level, sports, goal, units | Initial profile capture | Profile update & avatar upload | Draft cache, unit preference | Camera / Photo Library | `Create account`, `Fitness goals`, `Permissions` |
| 6 | `Fitness goals.png` | `ONB`, `GOAL` | View goals, tap `Add a goal` | Track goal progress (**onboarding + dashboard**, `CONF-09`) | Goals CRUD & progress calc | Cached goals | Health step read (`v1.1`) | `Fitness profile`, `Home`, `Permissions` |
| 7 | `Permissions.png` | `ONB`, `PRIV` | Tap `Allow access` / `Not now` | Prime & request OS permissions | Onboarding flag (optional) | Primer-shown flag | Location, Notifications, Health | `Fitness profile`, `Home`, `GPS signal lost` |
| 8 | `Home.png` | `HOME` | View stats, tap card/tab/CTA | Dashboard aggregation | Home summary aggregation API | Stale-while-revalidate snapshot | Health steps (optional) | `Choose activity`, `Activity details`, `Challenge details`, `Notifications`, `Analytics`, `Profile` |
| 9 | `Choose activity.png` | `SEL` | Pick 1 of 6 sports, start | Dual-engine router + GPS check | Default preference (optional) | Last-selected sport | Location (outdoor 4 only) | `Home`, `Live tracking`, *(Indoor tracker missing)* |
| 10 | `Live tracking.png` | `ACT-OUT` | Monitor, `Pause`, `Finish activity` | Active GPS tracking & map | None during active session | Incremental GPS log (WAL) | Fine + Background Location, Foreground Service | `Choose activity`, `Paused`, `GPS signal lost`, `Activity summary` |
| 11 | `Paused.png` | `ACT-OUT` | `Resume`, `Finish activity` | Freeze stats, pause timer | None during active session | Persist paused state | Retain foreground notification | `Live tracking`, `GPS signal lost`, `Activity summary` |
| 12 | `GPS signal lost.png` | `ACT-OUT` | Wait, `Pause`, `Finish activity` | Handle drop & recovery | None | Log gap markers, keep timer | Location accuracy listener | `Live tracking`, `Paused`, `Permissions` |
| 13 | `Activity summary.png` | `ACT-OUT` | Review, `Save activity`, `Share` | Post-workout stats & save | Activity ingestion + PR trigger | Offline-first upload queue | None (OS Share Sheet) | `Live tracking`, `Paused`, `Activity details`, `Home` |
| 14 | `Activity details.png` | `DET` | Inspect route, charts, splits, PR | Full workout breakdown | Activity detail/edit/delete | Cached details & polyline | None | `Activity summary`, `Home`, `Profile`, `Personal records` |
| 15 | `Explore.png` | `SOC` / `Explore` (`CONF-14`) | Search people & browse curated routes | **People discovery & curated routes (`v1.0`)** | User search & curated routes APIs | Cached curated route previews | Optional location (nearby, `v1.1+`) | `Home`, `Friends`, `Choose activity` |
| 16 | `Analytics.png` | `ANLY` | Toggle `Week`/`Month`, view charts | Multi-period aggregation | Training analytics API | Cached summaries | None | `Home`, `Performance intelligence`, `Personal records` |
| 17 | `Performance intelligence.png` | `AI` | Read score/insight, open PRs | Experimental score & tips | Scoring & insight engine | Cached score + disclaimer | None | `Analytics`, `Personal records`, `Home` |
| 18 | `Personal records.png` | `PR` | View PR cards across sports | Best-record tracking | PR engine API | Cached PR table | None | `Performance intelligence`, `Achievements`, `Activity details` |
| 19 | `Activity feed.png` | `SOC` | Like, comment, share, browse | Paginated masked feed | Social feed & reactions API | Page-1 cache, reaction queue | None | `Comments and reactions`, `Friends`, `Challenges` |
| 20 | `Comments and reactions.png` | `SOC` | React, read & post comment | Social thread & composer | Reactions, comments, report | Thread cache | None | `Activity feed`, `Friends` |
| 21 | `Friends.png` | `FRD` | Search, toggle lists, follow | Social graph management | Search & follow APIs | Cached counts/list | None | `Activity feed`, `Profile`, `Explore` |
| 22 | `Challenges.png` | `CHAL` | Browse & open challenge | Challenge catalog & status | Challenges list API | Cached catalog | None | `Challenge details`, `Challenge progress`, `Home` |
| 23 | `Challenge details.png` | `CHAL` | `Join challenge`, `View leaderboard` | Overview & enrollment | Join/leave/detail APIs | Cached detail | None | `Challenges`, `Challenge progress`, `Leaderboard` |
| 24 | `Challenge progress.png` | `CHAL` | Track done/left/daily pace | Personal challenge tracking | Challenge progress API | Cached progress + local delta | None | `Challenges`, `Challenge details`, `Leaderboard` |
| 25 | `Leaderboard.png` | `CHAL` | Inspect challenge ranks | Privacy-aware ranking | Leaderboard API | Cached rankings | None | `Challenge details`, `Challenge progress`, `Privacy` |
| 26 | `Profile.png` | `PROF` | View totals, open sub-screens | Athlete profile hub | Profile & latest activity API | Cached profile | None | `Edit profile`, `Achievements`, `Friends`, `Activity details`, `Settings` |
| 27 | `Edit profile.png` | `PROF` | Update photo/name/bio/email | Profile editing | Update profile & avatar API | Refresh local profile | Camera / Photo Library | `Profile`, `Settings`, `Fitness profile` |
| 28 | `Achievements.png` | `ACH` | View badge & record totals | Unlocked milestones | Achievements API | Cached badges | None | `Profile`, `Personal records`, `Challenges` |
| 29 | `Notifications.png` | `NOTIF` | Read & deep-link alerts, view sync | Unified inbox + offline status | Notifications API + sync merge | Read local upload queue | Push Notifications (FCM/APNs) | `Home`, `Comments and reactions`, `Fitness goals`, `Challenge progress` |
| 30 | `Settings.png` | `PRIV`, `PROF`, `AUTH` | Navigate, toggle prefs, `Log out` | App preferences & logout | Preferences & logout APIs | Local preference flags | OS `Reduce Motion` | `Profile`, `Edit profile`, `Privacy`, `Connected devices`, `Welcome` |
| 31 | `Connected devices.png` | `DEV` | View device status, `Pair a device` | Health sync & sensor mgmt | Device sync/integrations API | Paired IDs & sync timestamp | HealthKit / Health Connect, BLE (P2) | `Settings`, `Permissions`, `Choose activity` |
| 32 | `Privacy.png` | `PRIV` | Set visibility & toggles, save | Route masking & visibility | Privacy API + server masking | Cache privacy defaults | None | `Settings`, `Leaderboard`, `Activity feed`, `Profile` |

*\*`Fitness goals.png` placement remains an open decision in [PRODUCT_DECISIONS.md](file:///d:/WORK/LFT-STRAVA/planning/PRODUCT_DECISIONS.md).*

---

## 3. Missing Screens Identified in Gap Analysis *(NOT Yet in Approved Design)*

The following screens/modals are **required to fulfill this PRD** and were flagged in [UI_UX_GAP_ANALYSIS.md](file:///d:/WORK/LFT-STRAVA/planning/UI_UX_GAP_ANALYSIS.md). They are tracked separately so nothing is silently added to the 32 approved designs:

| Missing Screen / Modal | Related Module(s) | Priority | Gap Ref |
|---|---|---|---|
| **Gym Workout Logger** (exercises, sets, reps, weight, rest timer) | `ACT-IN` | **P0** | Hybrid MVP decision / H-04 |
| **Swimming Session Logger** (pool length, laps, distance, duration) | `ACT-IN` | **P0** | Hybrid MVP decision / H-04 |
| **Activity History List** (chronological, sport filters, sync badge) | `HIST` | **P0** | C-05 |
| **Forgot Password / Reset Password** flow | `AUTH` | **P0** | C-05 |
| **Change Password / Account Security** screen | `AUTH` / `PROF` | **P0** | C-05 |
| **Delete Account** confirmation flow | `AUTH` / `PRIV` | **P0** | C-06 |
| **Location Permission Denied / Approximate / Recovery** card | `ONB` / `ACT-OUT` | **P0** | C-07 |
| **Background Tracking Notification / Live Activity** spec | `ACT-OUT` | **P0** | C-08 |
| **Finish / Discard / Delete / Log out Confirmation Modals** | `ACT-OUT`, `ACT-IN`, `DET`, `PRIV` | **P0** | C-03 / H-09 |
| **Create / Edit Goal Modal Sheet** | `GOAL` | **P1** | H-01 |
| **Activity Visibility Picker Sheet** | `PRIV` | **P1** | M-07 |
| **Offline Sync Queue / Retry Screen** | `ACT-OUT`, `NOTIF` | **P1** | H-01 / H-05 |
| **Public / Friend Profile View** | `FRD`, `SOC` | **P1** | H-01 |
| **Route Detail & Search Results** views | `SOC` / `ACT-OUT` | **P1** | H-01 |
| **Share Card Preview** | `ACT-OUT`, `SOC` | **P1** | H-01 |
| **Report / Block Moderation Dialogs** | `SOC`, `FRD` | **P1** | M-06 |
| **Data Export Request Screen** | `PRIV` | **P1** | Store/GDPR best practice |
| **Terms of Service / Privacy Policy / Help** views | `PRIV` | **P0** | C-06 |
| **BLE Device Scan & Pairing Flow** | `DEV` | **P2** | H-01 |
| **Methodology Tooltip (`"How is this calculated?"`)** | `AI` | **P1** | `FR-AI-03` |
