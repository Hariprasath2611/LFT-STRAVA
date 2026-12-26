# LFT-STRAVA — Milestone 04 Mobile Shell Screen Mapping

> **Purpose:** Traces all 32 exported UI designs in `UI-desing/` plus gap-analysis additions to Milestone 04 React Native screens and clearly marks deferred Milestone 05+ screens.

---

## 1. Intentional Navigation Shell Alignment

Milestone 04 explicitly specifies 5 authenticated bottom tabs: **`Home`**, **`Activity`**, **`Explore`**, **`Challenges`**, and **`Profile`**.

| Approved PNG Tab Label | Milestone 04 Tab | Notes |
|---|---|---|
| `Home` | `Home` | Exact match |
| `Explore` | `Explore` | Exact match |
| `Record` *(green pill)* | **`Activity`** *(green pill)* | Preserves signature `#39E66B` pill prominence; opens 6-sport Hybrid MVP selector + History link |
| `Community` | **`Challenges`** | Milestone 04 specifies Challenges tab; social feed / friends connect in a later milestone |
| `Profile` | `Profile` | Exact match; adds Settings gear icon (`C-01`) |

---

## 2. Complete 32-PNG Mapping

| # | Design File (`UI-desing/`) | Milestone 04 Implementation | Status |
|---|---|---|---|
| 1 | `Splash.png` | `SplashLoadingScreen` in [RootNavigator.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/navigation/RootNavigator.tsx) | Implemented *(fixes `C-04` contrast defect)* |
| 2 | `Welcome.png` | Folded into auth landing / `LoginScreen` | Deferred as separate landing screen (keeps exact 3 auth screens) |
| 3 | `Log in.png` | [LoginScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/auth/screens/LoginScreen.tsx) | Implemented (design system + Milestone 03 auth) |
| 4 | `Create account.png` | [RegisterScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/auth/screens/RegisterScreen.tsx) | Implemented (adds OAuth parity + back + login link) |
| 5 | `Fitness profile.png` | Onboarding profile setup | Deferred (Profile/Onboarding milestone) |
| 6 | `Permissions.png` | Contextual `PermissionRequiredCard` shell component | Component ready; OS prompts deferred to Milestone 05+ |
| 7 | `Home.png` | [HomeScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/home/screens/HomeScreen.tsx) | Implemented shell *(Day-1 honest empty state; NO daily steps; adds bell icon)* |
| 8 | `Choose activity.png` | [ActivityOverviewScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityOverviewScreen.tsx) | Implemented shell *(6 Hybrid MVP sports; Outdoor GPS vs Indoor Manual badges)* |
| 9–12 | `Live tracking.png`, `Paused.png`, `GPS signal lost.png`, `Activity summary.png` | — | Deferred (Outdoor GPS / Indoor tracking milestones) |
| 13 | `Activity details.png` | — | Deferred (Activity recording/storage milestone) |
| 14 | `Explore.png` | [ExploreScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/explore/screens/ExploreScreen.tsx) | Implemented shell *(Curated routes & People segments; zero fake data)* |
| 15 | `Fitness goals.png` | [GoalsScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/goals/screens/GoalsScreen.tsx) | Implemented shell *(NO daily step goal; honest empty state)* |
| 16–18 | `Analytics.png`, `Performance intelligence.png`, `Personal records.png` | — | Deferred (Analytics `v1.0`/`v1.1` milestones) |
| 19–21 | `Activity feed.png`, `Comments and reactions.png`, `Friends.png` | — | Deferred (Social backend milestone) |
| 22 | `Challenges.png` | [ChallengesScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/challenges/screens/ChallengesScreen.tsx) | Implemented shell *(Active/Discover; zero fake standings)* |
| 23–25 | `Challenge details.png`, `Challenge progress.png`, `Leaderboard.png` | — | Deferred (Challenges engine milestone) |
| 26 | `Profile.png` | [ProfileScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/profile/screens/ProfileScreen.tsx) | Implemented shell *(real `AuthContext` user; adds Settings gear icon)* |
| 27 | `Edit profile.png` | [EditProfileScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/profile/screens/EditProfileScreen.tsx) | Implemented shell *(pre-filled read/preview; API pending)* |
| 28 | `Achievements.png` | — | Deferred (Achievements milestone) |
| 29 | `Notifications.png` | [NotificationsScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/notifications/screens/NotificationsScreen.tsx) | Implemented shell *(empty inbox + offline sync queue card)* |
| 30 | `Settings.png` | [SettingsScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/SettingsScreen.tsx) | Implemented shell *(native Switches + `ConfirmDialog` logout)* |
| 31 | `Connected devices.png` | Status row inside `SettingsScreen` marked `v1.1 / Phase 2+` | Deferred (`CONF-11`, `CONF-16`) |
| 32 | `Privacy.png` | [PrivacyScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/settings/screens/PrivacyScreen.tsx) | Implemented shell *(CONF-13 radii: `200 m / 500 m / 1 km`, default `500 m`)* |

---

## 3. Missing Screens & UX Defects Addressed in Milestone 04

- **Forgot Password (`C-05`):** [ForgotPasswordScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/auth/screens/ForgotPasswordScreen.tsx) integrated with Milestone 03 API.
- **Activity History (`C-05`):** [ActivityHistoryScreen.tsx](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/features/activity/screens/ActivityHistoryScreen.tsx) with `All / Outdoor / Indoor` filters and sync-queue badge.
- **Orphaned Navigation Triggers (`C-01`):** Bell icon on `Home`, Gear icon on `Profile`, `ScreenHeader` back navigation on all sub-screens, Android hardware Back support inside `MainTabsShell`.
- **Splash Contrast Defect (`C-04`):** Branded green accent lane placed safely above wordmark & tagline.
- **Accessible Native Switches (`M-03`):** `ToggleRow` replaces bare `"On"/"Off"` text.
- **Logout Confirmation (`H-09`):** `ConfirmDialog` protects `Log out` and `Log out from all devices`.
- **Reusable States (`C-09`, `H-05`–`H-08`):** `LoadingState`, `EmptyState`, `ErrorState`, `OfflineBanner` (explicitly states data has **not** synced), `SessionExpiredBanner`, and `PermissionRequiredCard`.
- **Bottom Tab Bar Consistency (`M-05`):** Single shared `BottomTabBar` with geometric icons, safe-area insets, and solid obsidian canvas scrim.
