# LFT-STRAVA — Mobile Application Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval** (`Q-18` iOS deployment target intentionally open).  
> **Target Platforms:** Android & iOS (Cross-platform parity with native respect).

---

## 1. Framework Strategy: React Native + Expo Development Builds

### 1.1 Why Expo Go Is Insufficient
**Expo Go** is strictly a sandboxed preview runtime with pre-compiled native binaries. It **cannot** satisfy LFT-STRAVA `v1.0` requirements for:
1. Custom Android Foreground Service persistent notifications with live `Pause`/`Resume` workout controls & `FOREGROUND_SERVICE_LOCATION` typing.
2. iOS Background Location modes tuned for multi-hour tracking + optional **WidgetKit / Live Activity / Dynamic Island** native extensions (`Q-18`).
3. Native vector map SDKs requiring custom native binaries (e.g., `@rnmapbox/maps` or MapLibre GL).
4. Native `Google Sign-In` / `Sign in with Apple` configurations with custom URL schemes/entitlements.
5. Future `v1.1` **`Apple HealthKit`** and **`Android Health Connect`** native bridges, and `Phase 2+` BLE sensor stacks.

### 1.2 Proposed Approach: Expo Development Builds (CNG / Prebuild)
- Use **React Native + TypeScript + Expo Continuous Native Generation (CNG / Prebuild)** producing custom **Development Builds** (for daily testing) and signed **Release Builds** (`AAB` / `IPA`).
- Native customizations live cleanly inside **Config Plugins** or minimal, isolated Swift/Kotlin native modules (`LiveActivityModule`, `WorkoutServiceModule`) rather than fragile scattered edits.
- **No Expo lock-in trap:** CNG generates standard Xcode (`ios/`) and Gradle (`android/`) projects — the team can eject or build directly in Xcode/Android Studio at any time.

---

## 2. Logical Client Layering

```text
Presentation Layer     → Screens (32 baseline + missing v1.0 screens), Shared UI Kit,
                         Design Tokens (#080B09 / #39E66B), Navigation Shell
State & ViewModel      → Navigation state, Server-state cache (stale-while-revalidate),
                         Active Workout Store (isolated high-frequency ticks)
Domain Engines Layer   → [1] Outdoor GPS Engine (Run, Walk, Cycle, Hike)
                         [2] Indoor Manual Engine (Gym, Swim)
                         [3] Unit Conversion & Calculation Utilities (SI ↔ display)
                         [4] Privacy & Auth Session Manager
Data & Sync Layer      → SQLite (WAL mode) Repository, Persistent Sync Queue,
                         REST API Client (idempotency headers, token refresh),
                         SecureStore (tokens), Lightweight KV Prefs
Adapter / Native Layer → LocationAdapter, ForegroundNotificationAdapter,
                         LiveActivityAdapter (iOS 16.1+ gated), MapAdapter,
                         OAuthAdapter, ConnectivityAdapter, MediaAdapter,
                         (v1.1) HealthAdapter, PushAdapter
```

### Key Performance Rule for Live Tracking
- **Isolate high-frequency (`1 Hz`) timer and GPS coordinate updates** from the global React tree so only the timer text, metric cards, and route polyline re-render — keeping frame times smooth and battery impact low.
- Use **tabular numerals** (`tabular-nums`) for all live timers, paces, and speeds.

---

## 3. Dual Tracking Engine Design (Mobile)

| Concern | Outdoor GPS Engine (`ACT-OUT`) | Indoor Manual Engine (`ACT-IN`) |
|---|---|---|
| **Activities** | `Running`, `Walking`, `Cycling`, `Hiking` | `Gym`, `Swimming` |
| **Permissions** | Foreground Precise + Background Location *(contextual)* | **None** (zero Location prompt!) |
| **State Machine** | `IDLE → ACQUIRING_GPS → ACTIVE ↔ PAUSED / GPS_LOST → FINISHING → SUMMARY → SAVED / DISCARDED` | `IDLE → DRAFT_ACTIVE (live timer or quick manual) → SUMMARY → SAVED / DISCARDED` |
| **Crash Persistence** | Incremental SQLite WAL batch flush (every few points / seconds) + active-session pointer | Continuous debounced SQLite draft autosave after every set/lap edit |
| **Screen Lock / Sweat Guard** | In-app `Screen Lock` toggle + confirm/hold `Finish` | Standard form + rest timer alert (haptic/sound) |
| **Output Contract** | Canonical `ActivityEnvelope` (`sport`, `timestamps`, `duration`, `title`, `notes`, `visibility`, `masking_radius`) + `GpsTelemetryPayload` | Same `ActivityEnvelope` + `GymWorkoutPayload` or `SwimSessionPayload` |

---

## 4. Navigation Architecture

Maps cleanly to the ratified `REC-03` Navigation Shell:
- **Auth Gate (`Splash`):** Checks SecureStore token validity → routes either to **Unauthenticated Stack** (`Welcome`, `Log in`, `Create account`, `Forgot/Reset Password`) or **Onboarding Stack** (`Fitness profile` → skippable `Fitness goals` → `Permissions` + denial recovery) or **Authenticated App Tabs**.
- **Main 5-Slot Bottom Tab Bar** *(unified component w/ icons + solid scrim + safe-area insets)*:
  1. `Home` *(bell icon → `Notifications`; avatar → `Profile`; `Analytics` teaser; recent activity → `Activity Details` & `Activity History`)*
  2. `Explore` *(people discovery + curated routes — `CONF-14`)*
  3. **`Record`** *(center `#39E66B` pill → `Choose activity` modal/stack, or resumes active workout if one is running!)*
  4. `Community` *(sub-tabs: `Feed` / `Friends` / `Challenges`)*
  5. `Profile` *(gear icon → `Settings` → `Account` / `Privacy` / `Connected devices` (`v1.1`))*
- **Crash-Recovery Intercept:** On launch, if SQLite reports an uncommitted active workout session, immediately display the non-dismissible recovery modal (`Resume workout` vs. `Review & Save` vs. `Discard`) before landing on `Home`.

---

## 5. Android & iOS Platform Compatibility & Minimum OS Evaluation

### 5.1 Unresolved Decision `Q-18` — Minimum iOS Deployment Target (`iOS 15.0+` vs. `iOS 16.1+`)

> **Status:** **UNRESOLVED — Requires Owner & Technical Architecture Sign-Off.** Neither option is silently finalized here.

| Criterion | Option A: **`iOS 15.0+`** *(Graceful Fallback)* | Option B: **`iOS 16.1+`** *(Unified Modern Baseline)* |
|---|---|---|
| **Background GPS Tracking** | Supported (`NSLocationAlwaysAndWhenInUseUsageDescription`, `UIBackgroundModes: location`) | Supported (identical core GPS APIs) |
| **Live Activities & Dynamic Island** | **NOT available on `iOS 15.0–16.0`** — requires runtime version gate (`if #available(iOS 16.1, *)`) + fallback UX (blue status-bar location pill + tap to reopen) | **Available on ALL supported iPhones** (Dynamic Island on 14 Pro+/15/16; Lock-Screen Live Activity on all `iOS 16.1+` devices) |
| **Device Reach** | Slightly wider (includes older iPhone 6s/7/SE 1st gen stuck on iOS 15) | Drops devices unable to upgrade past iOS 15 *(verify current target-market iOS share before deciding)* |
| **Engineering & QA Overhead** | **Higher:** must build, test, and support 2 lock-screen tracking experiences (with & without Live Activity) and verify library compatibility on iOS 15 | **Lower:** single lock-screen UX path, simpler Swift/WidgetKit config, aligns better with current RN/Expo SDK support cycles |
| **HealthKit (`v1.1`)** | Supported | Supported (plus newer HealthKit workout APIs) |

**Architect Recommendation *(Awaiting Owner Approval — `Q-18`)*:**
- **Verify current iOS version share** of LFT's initial launch market (and confirm Expo SDK minimum iOS requirement when initializing Phase 4).
- If the chosen Expo SDK / target market supports it, **`iOS 16.1+`** reduces complexity and delivers uniform Live Activities; if older-device inclusion in emerging markets is a priority, adopt **`iOS 15.0+` with Background Location fallback and feature-gated Live Activities (`iOS 16.1+`)**.

### 5.2 Android Platform Requirements *(Recommended Baseline: `Android 10 / API 29+`)*

| Android API / Feature | Requirement & Handling |
|---|---|
| **Minimum API** | `API 29` (Android 10) covers scoped storage, dark theme, and modern `ACCESS_BACKGROUND_LOCATION` separation. *(Confirm exact `minSdk` against Expo SDK at project setup.)* |
| **Foreground Service (`API 34+` Android 14)** | Mandatory `FOREGROUND_SERVICE_LOCATION` permission + explicit service type `location` + persistent notification (`time`, `distance`, `Pause/Resume`) started while app is in foreground. |
| **Notifications (`API 33+` Android 13)** | Request `POST_NOTIFICATIONS` permission so workout foreground notification & alerts display reliably. |
| **Precise vs. Approximate (`API 31+` Android 12)** | Detect `ACCESS_COARSE_LOCATION`-only grant; show contextual recovery prompt requesting *Precise Location* for accurate route tracking (never crash; indoor modes remain usable). |
| **OEM Battery Killers** | Provide non-intrusive guidance card linking to OS Battery settings on aggressive OEMs (Xiaomi/Samsung/OnePlus/Oppo/Vivo) when starting long outdoor workouts. |
| **Hardware Back Gesture** | Intercept Back cleanly during `Live tracking` (minimize or prompt — **never** silently destroy an active run!). |

### 5.3 iOS & Android Permission Flow Summary
- **Never** request Background Location during `Permissions.png` onboarding if user only picks indoor sports — request **When In Use / Precise** first, then escalate to **Always / Background** contextually when starting the first outdoor GPS workout (or clearly explain OS settings path).
- Handle **`Denied`**, **`Permanently Denied` → Open Settings**, **`Approximate Only`**, and **`Revoked Mid-Run`** without crashes.

---

## 6. Design System, Accessibility & Responsive Rules (Mobile)

- **Tokens:** Centralize `#080B09` canvas, `#39E66B` athletic green, `#151C17` cards, `#28332B` borders, `#FFB547` experimental accent, `16 pt` screen margin, `12 pt` stack gap, `56 pt` CTA height per [DESIGN_SYSTEM_SPEC.md](file:///d:/WORK/LFT-STRAVA/planning/DESIGN_SYSTEM_SPEC.md).
- **Safe Areas:** Wrap all screens in Safe Area insets (top notch/Dynamic Island/status bar; bottom home indicator/Android gesture bar).
- **Small Phones (`360 × 640 dp`):** Test 2-col and 3-col stat cards (`Analytics`, `Activity details`, `Comments`) with dynamic wrapping and max font-scale constraints so KPIs never clip.
- **Accessibility:** Native Switch controls (`role="switch"`), `≥ 44×44 pt` / `48×48 dp` hit targets (fixing `Activity feed` combined button), screen-reader labels announcing units, `Reduce motion` synced with OS & `Settings.png`, Dynamic Type up to `200%`.

---

## 7. Native Modules / Capabilities Needed for `v1.0` vs. Later

| Phase | Required Native Capability |
|---|---|
| **`v1.0`** | Background Location + Foreground Service (`location`), SQLite (WAL), SecureStore (`Keychain`/`Keystore`), Vector Map SDK, Native OAuth (Google + Apple), Image Picker/Crop/Compression, Keep-Awake, Haptics, Share Sheet, Network Info, Optional Live Activity (`iOS 16.1+` per `Q-18`) |
| **`v1.1`** | `Apple HealthKit`, `Android Health Connect`, Remote Push Notifications (FCM/APNs) |
| **`Phase 2+`** | Bluetooth Low Energy (BLE HR/cadence), Offline Map Tile Downloader, Audio/TTS Cues, Watch companion apps |
