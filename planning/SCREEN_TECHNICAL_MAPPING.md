# LFT-STRAVA — Screen-to-Technical Mapping

> **Project:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Scope:** Planning-level architecture mapping connecting all 32 exported UI screens (`UI-desing/`) to potential frontend, backend, storage, offline, permission, native, and external integration requirements.  
> **Important:** These are **planning recommendations**, not implementation instructions or final database/API contracts. No code, schemas, or dependencies have been created.

---

## 1. Module-Level Summary Matrix

| UI Module | Screens | Backend Module(s) | Primary Client/Native Capabilities |
|---|---|---|---|
| **Launch & Onboarding** | `Splash`, `Welcome`, `Fitness profile`, `Permissions` | Auth/Session, User Profile | Secure token storage, OS permissions, image picker |
| **Authentication** | `Create account`, `Log in` | Authentication & Identity | Google Sign-In, Sign in with Apple, secure storage |
| **Home Dashboard** | `Home` | Activity Aggregation, Goals, Challenges | Caching, health step sync, pull-to-refresh |
| **Activity Tracking & States** | `Choose activity`, `Live tracking`, `Paused`, `GPS signal lost`, `Activity summary` | Activity Ingestion, PR/Highlight Calc | High-accuracy GPS, background location, foreground service / Live Activity, offline queue, maps, native share |
| **Activity History & Details** | `Activity details` *(+ missing History list)* | Activity Retrieval, Media/Telemetry | Route map rendering, charting library, split telemetry cache |
| **Discovery / Explore** | `Explore` | Route Discovery, Search | Interactive dark vector maps, geolocation, debounced search |
| **Goals, Analytics & Performance** | `Fitness goals`, `Analytics`, `Performance intelligence`, `Personal records` | Goals Service, Analytics Engine, Scoring Engine, PR Engine | Chart rendering, step counter / health sync, metric unit conversion |
| **Community & Social** | `Activity feed`, `Comments and reactions`, `Friends` | Social Graph, Feed, Reactions, Comments, Moderation | Optimistic UI updates, image/avatar caching, pagination, share sheet |
| **Challenges & Competition** | `Challenges`, `Challenge details`, `Challenge progress`, `Leaderboard` | Challenge Engine, Leaderboard Engine | Real-time/cached rankings, push reminders |
| **Profile & Achievements** | `Profile`, `Edit profile`, `Achievements` | User Profile, Achievements/Badges Engine | Photo upload/crop, media CDN |
| **Notifications & Settings** | `Notifications`, `Settings`, `Connected devices`, `Privacy` | Notifications, Preferences, Privacy, Device Sync | Push notifications (FCM/APNs), BLE wearables, Apple Health / Health Connect, Reduce Motion listener |

---

## 2. Detailed Screen-by-Screen Technical Mapping

| # | Screen (`UI-desing/`) | Frontend Needs | Potential Backend Module & API Operations | Local Storage / Offline | Permissions / Native / External |
|---:|---|---|---|---|---|
| 1 | `Splash.png` | Bootloader, brand view, auth-gate router | Session validation / token refresh (`verifySession`, `refreshToken`) | SecureStore token + cached user bootstrap | App splash config (iOS/Android), font preload |
| 2 | `Welcome.png` | Hero track view, CTA routing | None required | None | None |
| 3 | `Create account.png` | Registration form, validation, error states | Auth API (`registerUser`, email uniqueness check) | Store auth tokens securely on success | Secure keychain/keystore; password autofill |
| 4 | `Log in.png` | Login form, OAuth triggers, forgot-password link | Auth API (`loginEmail`, `oauthGoogle`, `oauthApple`, `requestPasswordReset`) | Store auth tokens securely | Google OAuth SDK, Apple Sign-In SDK (iOS req.), biometric optional |
| 5 | `Fitness profile.png` | Onboarding form, avatar picker, unit & tier selection | Profile API (`updateProfile`, `uploadAvatar`, `updatePreferences`) | Cache onboarding draft locally; store metric/imperial unit | Camera / Photo Library permission; image compression |
| 6 | `Fitness goals.png` | Progress list, goal creation trigger | Goals API (`listGoals`, `createGoal`, `updateGoal`, `deleteGoal`) | Cache active goals; sync step goal locally | Health step read (`Apple Health` / `Health Connect`) |
| 7 | `Permissions.png` | Pre-permission primer & callback orchestrator | Optional analytics / onboarding status flag | Persist primer-shown flag | Location (When in Use / Always), Notifications, Health Data permissions |
| 8 | `Home.png` | Dashboard aggregator, hero card, quick-start CTA, tabs | Dashboard Aggregation API (`getHomeSummary`: weekly km, time, count, latest activity, suggested challenge) | Cache last dashboard snapshot for instant offline load | Health step count sync; pull-to-refresh; haptics |
| 9 | `Choose activity.png` | 2×3 sport grid, GPS lock indicator, dynamic CTA | Optional user default-activity preference | Read local cached activity preference + sensor state | Foreground Location accuracy listener; GPS readiness check; Bluetooth status |
| 10 | `Live tracking.png` | Real-time timer, live metrics, route polyline, controls | None during active session *(optional live beacon later)* | **High-frequency local GPS track log** (crash-resilient write queue, SQLite/WAL) | **Foreground + Background Location**, Android Foreground Service, iOS Live Activity / Dynamic Island, Keep-Awake screen, Haptics, Audio cues (optional), Map SDK, BLE HR strap |
| 11 | `Paused.png` | Pause duration timer, frozen stats, resume/finish | None during active session | Persist paused state & pause timestamps locally | Pause background GPS high-freq polling; retain foreground service notification |
| 12 | `GPS signal lost.png` | Recovery alert state, running timer, troubleshooting card | None | Continue timer; log signal-drop gap markers | GPS accuracy/signal listener; OS Location Settings deep link |
| 13 | `Activity summary.png` | Final stats, elevation/calorie est., highlight calc, save/share | Activity Ingestion API (`createActivity` w/ compressed trackpoints + computed splits/PR trigger) | Save activity locally first (**offline-first queue**); mark `pending_sync` until uploaded | Map snapshot renderer; OS Native Share Sheet |
| 14 | `Activity details.png` | Route view, pace/elevation charts, split breakdown, PR & GPS meta | Activity API (`getActivityDetail`, `updateActivity`, `deleteActivity`) | Cache recent activity details + route polyline | Map SDK, Charting library, Share Sheet |
| 15 | `Explore.png` | Search box, dark map, route cards | Route & Search API (`searchRoutes`, `searchUsers`, `listNearbyRoutes`) | Cache viewed route geometry/metadata | Location (for nearby routes), Interactive Map SDK |
| 16 | `Analytics.png` | Timeframe toggle, KPI row, distance/duration charts | Analytics API (`getTrainingSummary`: week/month buckets, sport filter) | Cache computed summaries for offline viewing | Charting library |
| 17 | `Performance intelligence.png` | Score card (`Experimental`), consistency bar, 6-wk trend, insight | Performance Engine API (`getPerformanceScore`, `getWeeklyTrends`, `getInsights`) | Cache latest score & disclaimer metadata | Charting library; *note: server-side rule/model calculation* |
| 18 | `Personal records.png` | PR cards across sports | PR Engine API (`listPersonalRecords`) | Cache PR table locally | Deep link to source activity |
| 19 | `Activity feed.png` | Paginated social feed, route previews, independent reaction/comment/share controls | Social Feed API (`getFeed`, `toggleReaction`, `shareActivity`, `reportItem`) | Cache feed page 1; queue offline reactions | Map snapshot / lightweight route renderer, Share Sheet, Push notification deep link |
| 20 | `Comments and reactions.png` | Reaction breakdown cards, comment thread, composer | Social API (`getReactions`, `toggleReaction`, `listComments`, `createComment`, `deleteComment`, `reportComment`) | Cache thread; optimistic comment post | Keyboard-avoiding input; push notification routing |
| 21 | `Friends.png` | People search, Following/Followers counts & toggle, follow actions | Social Graph API (`searchUsers`, `listFollowers`, `listFollowing`, `followUser`, `unfollowUser`) | Cache follower/following snapshot | Debounced search |
| 22 | `Challenges.png` | Challenge list w/ progress bars & states | Challenge API (`listChallenges`: active, upcoming, joined, completed) | Cache challenge catalog & user progress | Push reminder deep links |
| 23 | `Challenge details.png` | Rules/days/participants/reward view, join/leaderboard actions | Challenge API (`getChallengeDetail`, `joinChallenge`, `leaveChallenge`) | Cache detail state | Push reminder opt-in |
| 24 | `Challenge progress.png` | Done/left metrics, daily bar chart, needed-per-day calc | Challenge API (`getChallengeProgress`) | Cache progress & offline workout delta | Charting library |
| 25 | `Leaderboard.png` | Ranked participant list | Leaderboard API (`getChallengeLeaderboard` w/ pagination + scope filter) | Cache last fetched leaderboard | Pull-to-refresh; respects `Show on leaderboards` privacy |
| 26 | `Profile.png` | Stats grid, badges shortcut, latest workout, edit CTA | Profile API (`getUserProfile`), Activity API (`getLatestActivity`) | Cache own profile & totals | Avatar CDN caching |
| 27 | `Edit profile.png` | Editable profile form, photo picker, save/cancel | Profile API (`updateProfile`, `uploadAvatar`, email re-verification) | Clear/refresh cached profile after save | Camera / Photo Library permission; image crop/resize |
| 28 | `Achievements.png` | Badge & PR counts, unlocked badge list | Achievements API (`listAchievements`) | Cache earned badges | Badge asset caching |
| 29 | `Notifications.png` | Inbox list, pending sync item, deep links | Notifications API (`listNotifications`, `markRead`, `markAllRead`) + local sync-queue status merge | Read **local offline upload queue** to render `"Sync pending"` item | Push Notification SDK (FCM / APNs) + deep link routing |
| 30 | `Settings.png` | Navigation rows, toggle preferences, logout | Preferences API (`getSettings`, `updateSettings`), Auth API (`logout`) | Local preference persistence (`kilometres`, `reduceMotion`, `notifications`) | OS `Reduce Motion` / Accessibility API sync; clear tokens on logout |
| 31 | `Connected devices.png` | Device/sensor status rows, pair CTA | Integrations API (`listConnectedDevices`, `registerDevice`, `syncDeviceData`, `disconnectDevice`) | Store paired BLE device IDs & last sync timestamp | **Bluetooth (BLE)** permissions & scanning (HR straps, watches); **Apple Health (HealthKit)** / **Android Health Connect** |
| 32 | `Privacy.png` | Visibility selector, privacy toggles, save | Privacy API (`getPrivacySettings`, `updatePrivacySettings`) | Cache privacy defaults for offline activity saves | Server-side route start/end **geospatial trimming** before sharing |

---

## 3. Core Backend Modules & Conceptual Capabilities

*(High-level planning domains — not database schemas or endpoint specifications)*

1. **Identity & Authentication:** Email/password auth, password reset, email verification, Google/Apple OAuth, JWT/refresh token lifecycle, account deletion (store compliance).
2. **User Profile & Preferences:** Display name, username uniqueness, bio, avatar media URL, experience tier, preferred sports, unit preference (`km`/`mi`), accessibility flags.
3. **Activity Engine & Geospatial Processing:** High-volume GPS trackpoint ingestion, pause/gap filtering, distance/pace/speed/elevation/split calculation, route simplification/polyline encoding, **start/end privacy trimming** for public/follower feeds.
4. **Goals & Health Sync Engine:** Daily step goals, weekly distance, monthly activity counts, custom time/distance goals, deduplication between phone GPS workouts and imported watch/health-app workouts.
5. **Analytics, Performance & PR Engine:** Rolling week/month/year aggregations across sports, automatic personal record detection (`1 km`, `5 km`, `10 km`, longest distance, best pace, sport-specific PRs), experimental **Performance Score** computation (with explicit non-medical disclaimer).
6. **Social & Moderation:** Bidirectional or follower/following graph, paginated activity feed, multi-type reactions (`Like`, `Fire`, `Clap`), comments, content reporting, user blocking/muting.
7. **Challenges, Leaderboards & Achievements:** Challenge enrollment, eligibility filtering (e.g., running/walking only vs. cycling), automated progress rollups on activity save, ranked leaderboards respecting privacy toggles, milestone/streak/finisher badge award rules.
8. **Notifications & Delivery:** Push notification registration (`FCM` / `APNs`), preference-gated triggers (likes, comments, goal nudges, challenge reminders), persistent inbox with read state.
9. **Media Storage:** Secure upload pipeline for profile avatars (and future activity photos) with image resizing and CDN delivery.

---

## 4. Local Database & Offline-First Requirements

`Notifications.png` (*"Sync pending — 1 activity will upload when online."*) explicitly confirms **offline capability** as a product requirement.

| Data Category | Offline Strategy | Key Considerations |
|---|---|---|
| **Active Workout Telemetry** | Local persistent write-ahead log (e.g., SQLite) | Flush GPS trackpoints incrementally every few seconds so OS crashes or battery death never lose an in-progress run. |
| **Completed Unsynced Activities** | Persistent Upload Queue (`pending`, `uploading`, `failed`, `synced`) | Retry with exponential backoff on reconnect; surface count inside `Notifications.png` and warn user before `Log out`. |
| **User Profile, Preferences & Privacy** | Cached locally on disk | Keep `km`/`mi`, `Reduce motion`, and privacy defaults available immediately offline. |
| **Recent Dashboard / History / Goals** | Stale-while-revalidate cache | Render cached metrics instantly while fetching fresh totals in background. |
| **Auth Tokens** | OS encrypted storage (`Keychain` / `Keystore`) | Never store plaintext tokens in unencrypted preferences. |
| **Social Mutations (Optional)** | Optimistic UI + retry queue | Reactions can queue cleanly; comments/follows should clearly indicate offline failure if unsent. |

---

## 5. Device Permissions Matrix (iOS & Android)

| Permission | Trigger Screen(s) | iOS Key / Behavior | Android Permission / Behavior | Fallback If Denied |
|---|---|---|---|---|
| **Location (Foreground / Precise)** | `Permissions`, `Choose activity`, `Live tracking` | `NSLocationWhenInUseUsageDescription` (+ Precise toggle) | `ACCESS_FINE_LOCATION` (vs. `COARSE`) | Show recovery card + `Open Settings`; allow manual/indoor workouts only |
| **Location (Background)** | `Live tracking` (first outdoor workout) | `NSLocationAlwaysAndWhenInUseUsageDescription` + Background Mode `location` | `ACCESS_BACKGROUND_LOCATION` (separate prompt on Android 10+) + Foreground Service (`FOREGROUND_SERVICE_LOCATION`) | Warn that tracking pauses when screen locks |
| **Notifications** | `Permissions`, `Settings` | Push authorization (`UNUserNotificationCenter`) | `POST_NOTIFICATIONS` (Android 13+) | In-app inbox still works; reminders disabled |
| **Health Data** | `Permissions`, `Connected devices`, `Home` | Apple **HealthKit** read/write permissions | **Health Connect** read/write permissions | Manual tracking only; step goal disabled |
| **Motion / Fitness Activity** *(Recommended)* | `Permissions`, `Home` | `NSMotionUsageDescription` | `ACTIVITY_RECOGNITION` (Android 10+) | Fallback to GPS-only or Health Connect |
| **Bluetooth (BLE)** | `Connected devices` (`Pair a device`) | `NSBluetoothAlwaysUsageDescription` | `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` (Android 12+) | Phone GPS tracking only; external HR strap unavailable |
| **Camera / Photo Library** | `Fitness profile`, `Edit profile` | `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` | System Photo Picker / `CAMERA` | Keep monogram avatar (e.g., `"H"`) |

---

## 6. External Services & Native Integrations *(Options for Approval)*

| Capability | Candidate Options (To Be Selected in Architecture Phase) | Related Screens |
|---|---|---|
| **Maps & Route Rendering** | Mapbox GL (strong dark styling & offline tiles), Google Maps SDK, Apple Maps (iOS) | `Live tracking`, `Paused`, `Activity summary`, `Activity details`, `Explore`, `Activity feed` |
| **OAuth Identity** | Google Sign-In, Sign in with Apple *(required on iOS if social login is provided)* | `Log in`, *(recommended on `Create account`)* |
| **Push Notifications** | Firebase Cloud Messaging (FCM) + Apple Push Notification service (APNs) / Expo Push | `Permissions`, `Notifications`, `Settings` |
| **Health Platforms** | Apple HealthKit (iOS), Android Health Connect (Android) | `Permissions`, `Connected devices`, `Home`, `Fitness goals` |
| **Wearables / Sensors** | Standard BLE Heart Rate / Cadence profiles; optional future cloud APIs (Garmin, Polar, Coros, Fitbit, Strava import) | `Connected devices`, `Live tracking` |
| **Charting Library** | Native SVG/Skia charting (`victory-native`, `react-native-gifted-charts`, or custom Skia) | `Analytics`, `Activity details`, `Challenge progress`, `Performance intelligence` |
| **Crash Reporting & Telemetry** | Sentry / Crashlytics (non-PII crash diagnostics, GPS drop tracking) | App-wide (`Live tracking` stability critical) |
| **Media Storage & CDN** | S3-compatible object storage + CDN (signed uploads, thumbnail generation) | `Fitness profile`, `Edit profile`, `Profile`, `Activity feed` |
| **Email Service** | Transactional email provider (verification, password reset) | `Create account`, `Log in` (`Forgot password`) |

---

## 7. Security, Privacy & Compliance Checklist

- **Route Privacy Zone Enforcement:** Trim start/end coordinates server-side (per `Privacy.png` — *"Hide route start and end"*) before exposing GPX/polyline data to any other user.
- **Data Access Control:** Enforce `Activity visibility` (`Everyone`, `Followers only`, `Only me`) and `Public profile: Off` strictly on backend APIs — never rely on client-side hiding.
- **Leaderboard Opt-Out:** Respect `Show on leaderboards: Off` server-side across all challenge rankings.
- **Account Deletion Compliance:** Provide complete in-app account & personal-data deletion (Apple App Store & Google Play Store requirement).
- **Medical Disclaimer:** Keep `"Not a medical measure."` visible wherever `Performance score` or estimated calories/insights are displayed.
- **Non-GPS / Rate-Limiting / Anti-Cheat:** Validate unrealistic activity speeds/distances server-side before awarding `Challenges` progress or `Leaderboard` rankings.
