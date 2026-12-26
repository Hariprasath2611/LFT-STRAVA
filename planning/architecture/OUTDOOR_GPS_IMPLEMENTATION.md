# LFT-STRAVA — Outdoor GPS Tracking Engine Implementation Reference (Milestone 06)

> **Status:** Implemented locally on `main` (automated tests & Android CNG prebuild/export verified; physical-device field testing remains outstanding).  
> **Scope:** Single reusable `OutdoorGpsEngine` serving **`running`**, **`walking`**, **`cycling`**, and **`hiking`**. Indoor manual engines (`gym`, `swimming`) belong to Milestone 07.

---

## 1. Installed Native Dependencies (Expo SDK 58 Compatible)

Verified directly against `expo@58.1.5` `bundledNativeModules.json`:
- **`expo-location`**: `~58.0.24`
- **`expo-task-manager`**: `~58.0.17`

*(Intentionally did **not** install `expo-background-task`, which is designed for periodic deferred jobs rather than continuous workout GPS streaming.)*

**Expo Go Notice:** Production Android Foreground Service notifications and iOS background location updates require a **custom Expo Development Build (`expo-dev-client` / CNG)**, not Expo Go.

---

## 2. Layered Architecture

```text
LiveTrackingScreen / ActivityOverviewScreen (UI, zero GPS math)
        │
GpsTrackingContext (1 Hz display tick while in_progress, permission escalation)
        │
OutdoorGpsEngine (implements OutdoorGpsActivityEngine from @lft-strava/shared)
  ├── gpsConfig.ts           → sport-tuned conservative thresholds
  ├── gpsCalculations.ts     → Haversine, fix evaluation, hysteresis elevation, pace, ElapsedSessionClock
  ├── locationProvider.ts    → LocationProviderAdapter + ExpoLocationProviderAdapter
  ├── backgroundLocationTask → single named TaskManager task (LFT_STRAVA_BACKGROUND_GPS_TASK)
  ├── LocalActivityRepository (reused from Milestone 05)
  └── LocalGpsPointRepository (SQLite migration v3, batched inserts, recovery stats)
```

---

## 3. Filtering & Calculation Thresholds (`gpsConfig.ts`)

| Sport | Interval | Distance Filter | Max Horiz. Accuracy | Max Plausible Speed | Stationary Floor | Elev. Hysteresis | Signal-Loss Timeout |
|---|---:|---:|---:|---:|---:|---:|---:|
| `running` | `1.0 s` | `2 m` | `25 m` | `12.5 m/s` | `3.0 m` | `4 m` | `12 s` |
| `walking` | `2.5 s` | `4 m` | `30 m` | `5.5 m/s` | `3.5 m` | `4 m` | `15 s` |
| `cycling` | `1.0 s` | `5 m` | `30 m` | `30.0 m/s` | `4.0 m` | `4 m` | `12 s` |
| `hiking` | `4.0 s` | `6 m` | `35 m` | `6.0 m/s` | `4.0 m` | `5 m` | `20 s` |

- Distance is computed solely via **Haversine** (`R = 6,371,008.8 m`) between accepted points **within contiguous segments** (never across pause/resume boundaries).
- Rejected fixes (invalid coords, invalid/duplicate/out-of-order timestamps, poor accuracy, stationary drift, implausible jumps) **never** add distance and retain diagnostic `rejection_reason` in SQLite when coordinates are structurally valid.
- Duration uses a **monotonic clock (`ElapsedSessionClock`)** immune to wall-clock jumps and pause inflation; UTC timestamps are used strictly for persistence.
- Pace returns `null` (`—` in UI) when distance `< minDistanceForPaceMeters` or duration `≤ 0`.

---

## 4. SQLite Migration `v3` (`003_gps_point_diagnostics`)

Migrations `v1` and `v2` remain untouched. Migration `v3` safely rebuilds `local_gps_points` inside a transaction to:
1. Add `point_id TEXT UNIQUE`, `activity_id TEXT REFERENCES local_activities(id) ON DELETE CASCADE`, `heading_deg`, `accepted`, and `rejection_reason`.
2. **Remove `ON DELETE CASCADE` from `local_active_session`**, preventing `completeActivity()` from wiping committed GPS points when the transient active-session row is deleted.
3. Add ordered lookup indexes for session recovery and activity playback.

Batch buffer flushes every **`5` points** OR **`5 seconds`**, and **always flushes immediately** on `pause`, `resume`, and `finish`.

---

## 5. Platform Configuration & Known OS Limits

### Android (`app.config.ts`)
- Permissions: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`.
- Foreground Service notification displays `"LFT-STRAVA · <Sport>"` while background tracking is active.
- Hardware Back press during active recording opens Finish confirmation rather than killing the workout.
- **Limits:** Aggressive OEM battery savers (Xiaomi/Samsung/OnePlus/Vivo/Oppo) can still kill background services unless users exempt the app.

### iOS (`app.config.ts`)
- `infoPlist` includes `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, and `UIBackgroundModes: ['location']`.
- `showsBackgroundLocationIndicator: true`, `pausesUpdatesAutomatically: false`, `activityType: Fitness`.
- **Unresolved `Q-18` / `ADR-010`:** Minimum `ios.deploymentTarget` remains intentionally unlocked pending Live Activities (`iOS 16.1+`) evaluation.
- **Limits:** Force-quitting from the iOS app switcher terminates location delivery; users see the recovery prompt on next cold launch.

---

## 6. Runtime Verification Status (Honest Separation)

- **Automated unit & real SQLite integration tests:** Verified via Jest + deterministic `MockLocationProvider` + real Node 24 `node:sqlite` (including disk close/reopen restart recovery).
- **Android physical device / emulator GPS test:** **Outstanding** (no device/emulator attached on this Windows host).
- **iOS physical device / Xcode test:** **Outstanding** (Windows host; no macOS/Xcode toolchain).
