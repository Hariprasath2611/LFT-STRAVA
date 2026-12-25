# LFT-STRAVA — Activity Functional Requirements (All 6 Sports)

> **Product:** LFT-STRAVA — LuminaryForge Tech (LFT)  
> **Confirmed Approach:** **HYBRID MVP** — Two logically separated tracking engines:
> 1. **Outdoor GPS Tracking Engine:** Running, Walking, Cycling, Hiking  
> 2. **Indoor Workout Tracking Engine:** Gym, Swimming  
> **Status:** Draft for Owner Review & Approval  

---

## 1. Dual-Engine Architectural Separation

| Dimension | Outdoor GPS Engine | Indoor Manual Engine |
|---|---|---|
| **Activities** | **Running, Walking, Cycling, Hiking** | **Gym, Swimming** |
| **Location / GPS Required?** | **Yes** (Precise + Background Location) | **No** (Zero Location permission prompt) |
| **Primary Data Source** | Continuous GPS stream (`lat, lng, alt, accuracy, ts`) | User-entered structured workout logs & session timer |
| **Map & Route Masking** | Yes (polyline, start/end masking for others) | No map (renders clean metric card in Feed/Details) |
| **Battery Profile** | High-priority concern (adaptive polling / screen-off tracking) | Negligible |
| **Offline Requirement** | 100% offline recording + crash-safe telemetry log + queue | 100% offline entry + draft autosave + queue |
| **Shared Output Contract** | Standardized activity summary ingested by History, Home, Goals, Analytics, PRs, Challenges *(eligibility-gated)*, Achievements, Social | Same unified downstream record layer |

---

## 2. Outdoor GPS Activities (Shared Baseline Requirements)

These requirements apply identically to **Running, Walking, Cycling, and Hiking** unless overridden in Section 3:

| Capability | Functional Requirement |
|---|---|
| **Activity Start** | User selects sport on `Choose activity.png` → engine verifies Foreground Precise Location permission & initializes GPS listener. CTA displays sport-specific verb (`Start run`, `Start walk`, `Start ride`, `Start hike`). If a session is already active, prompt to resume it instead of creating a duplicate. |
| **GPS Acquisition** | Show real-time pre-start GPS status (`Searching…`, `Weak signal ±25 m`, `GPS ready · High accuracy ±4 m`). Allow user to start immediately with warning if signal is weak rather than blocking indefinitely. |
| **GPS Accuracy & Signal Quality** | Filter out anomalous coordinates (excessive accuracy radius, impossible teleport jumps). Display live accuracy badge (`±m`) during tracking using color + text (accessible, non-color-only). |
| **Live Distance** | Accumulate filtered geodesic distance incrementally (`m` stored internally; displayed in user's `km` or `mi` unit). Freeze distance accumulation while paused or during GPS loss. |
| **Duration** | Track **Elapsed Time** (total since start) and **Moving Time** (excluding manual/auto pauses). Display in tabular numerals (`MM:SS` or `H:MM:SS` past 1 hour) to avoid layout jitter. |
| **Pace or Speed** | Calculate **Current Pace/Speed** (smoothed rolling window to avoid wild jumps) and **Average Pace/Speed** (moving distance ÷ moving time). Use **Pace (`/km` or `/mi`)** for Running/Walking/Hiking and **Speed (`km/h` or `mph`)** primary for Cycling. |
| **Pause & Resume** | `Pause` stops distance & moving-time accumulation, starts a visible `Paused for MM:SS` counter, and lowers GPS polling frequency to save battery. `Resume` restores high-accuracy tracking and smoothly continues the same session. *(Optional P1: auto-pause toggle.)* |
| **Background Tracking** | Continue GPS sampling when user switches apps or turns off screen. On **Android**, run a persistent Foreground Service notification (`time`, `distance`, `Pause/Resume`). On **iOS**, use Background Location Mode + Live Activity / Dynamic Island (P0/P1). |
| **Screen-Lock Behavior** | Provide an in-app **Screen Lock** toggle on `Live tracking` to prevent accidental sweat/pocket taps. While device is OS-locked, timer & GPS remain active and resume instant display on unlock. |
| **GPS Loss Recovery** | If GPS accuracy drops below usable threshold or stalls past timeout (e.g., tunnel, dense forest), transition cleanly to `GPS signal lost.png`: timer keeps running, distance freezes, troubleshooting hint displays (`Open sky / Check location`), **no straight-line spike** is added unless recovery distance is plausible; auto-resume `Live tracking` immediately upon fix return. |
| **App Termination Recovery** | Persist session state + trackpoints incrementally to local disk every few seconds (crash-safe write log). If OS kills the app, battery dies, or phone reboots mid-workout, relaunch prompts: **`Resume interrupted workout`** or **`Review & Save / Discard`**. |
| **Offline Recording** | Zero internet required to acquire GPS (device GNSS works offline), start, pause, resume, finish, or save. Map tiles degrade gracefully to cached/dark-grid route preview when offline. |
| **Local Persistence** | Completed workouts save atomically to local DB with a client-generated idempotency key and status `pending_sync` before attempting any API upload. |
| **Synchronization** | Automatically upload `pending_sync` workouts when connectivity returns using exponential backoff; surface count in `Notifications.png` (`Sync pending`) and status badge in `Activity History`; offer manual `Retry sync`. |
| **Finish Confirmation** | Tapping `Finish activity` must **never** stop immediately on a single accidental tap. Require either **confirmation dialog** (`Continue` / `Finish`) or **Press & Hold to Finish** gesture on both `Live tracking` and `Paused`. |
| **Save & Discard** | `Activity summary` displays final stats + editable title/notes/privacy override (P0/P1) with **`Save activity`** (persists locally + queues sync) and destructive **`Discard`** (requires confirmation; warns data cannot be recovered). Short accidental recordings (`< 50 m` or `< 30 s`) warn before saving. |
| **Activity Summary** | Display sport title, timestamp, route preview, Distance, Time (moving/elapsed), Avg Pace or Speed, Elevation Gain, Estimated Calories (labeled `est.`), and any PR/Highlight earned. |
| **Route Privacy** | Apply user's default `Activity visibility` and **`Hide route start and end`** rule (masking performed server-side before sharing to any viewer ≠ owner). Owner always sees their own complete route. |

---

## 3. Differences Between the 4 Outdoor GPS Activities

| Attribute | **1. Running** | **2. Walking** | **3. Cycling** | **4. Hiking** |
|---|---|---|---|---|
| **Primary Metric** | **Pace** (`/km` or `/mi`) | **Pace** (`/km` or `/mi`) + Step estimate | **Speed** (`km/h` or `mph`) | **Distance + Elevation Gain** (`m` / `ft`) |
| **Secondary Metrics** | Distance, Time, Avg Pace, Speed, Elevation, Splits | Distance, Time, Avg Pace, Est. Steps, Calories | Distance, Time, Avg Speed, Max Speed, Elevation | Moving Time, Total Time, Pace, **Altitude**, **Elev. Gain/Loss** |
| **Default GPS Sampling** | High precision (~1 s moving) | Balanced (~2–3 s moving, better battery) | High precision + higher speed filter (~1 s moving) | **Battery-optimized** (~3–5 s or distance-based for multi-hour hikes) |
| **Auto-Pause Default (P1)** | On/Optional (`< 1.0 km/h`) | Off (slow pauses/crosswalks common) | On/Optional (`< 3.0 km/h`) | Off (steep slow climbs shouldn't auto-pause!) |
| **GPS Anomaly Speed Guard** | Flag extreme vehicle-like speeds *(review only — see NFR)* | Lower realistic walking ceiling | Higher cycling speed ceiling (downhills allowed!) | Low walking/climbing speed ceiling; steep elevation tolerated |
| **Split Granularity** | Every `1 km` (or `1 mi`) | Every `1 km` (or `1 mi`) | Every `5 km` (or `5 mi`, toggleable) | Every `1 km` (or `1 mi`) w/ elevation delta per split |
| **Calorie Estimation** | Weight-optional MET/pace running estimate *(clearly `est.`)* | Lower MET walking estimate *(clearly `est.`)* | Speed/elevation cycling estimate *(clearly `est.`)* | Pack-free incline/elevation hiking estimate *(clearly `est.`)* |
| **PR Categories** | `1 km`, `5 km`, `10 km`, Longest run, Best avg pace | Longest walk | Longest ride *(P1: Fastest 20/40 km)* | Longest hike, Highest elevation gain |
| **Special UX Focus** | Fast glanceable splits & timer, lock screen | Beginner-friendly tone, step goal synergy | Horizontal glance speed, mount/landscape future note | **Low-battery endurance mode**, prominent elevation chart & offline trail reliability |

> **Important Note on Calorie & Elevation Estimates:** Phone-only GPS altitude can be noisy (`±10–25 m`). Apply smoothing before summing Elevation Gain (especially for Hiking), and label calories strictly as **`Calories (est.)`** matching `Activity summary.png`.

---

## 4. Indoor Activity 5: **Gym** *(Manual Workout Engine)*

> **No GPS / No Location Permission Required.** Operates 100% offline.

### 4.1 MVP Functional Requirements (`P0`)

| Requirement | Description |
|---|---|
| **Workout Creation** | User selects `Gym` on `Choose activity.png` → taps **`Log gym workout`** → opens dedicated Gym Logger (zero GPS wait). Allows naming workout (default e.g., *"Evening gym"* / *"Upper body"*), starts live elapsed workout timer (or allows entering total duration post-workout). |
| **Exercise Selection** | Searchable built-in exercise catalog categorized by muscle group (Chest, Back, Legs, Shoulders, Arms, Core, Full Body, Cardio/Conditioning) + **`Create custom exercise`** (name + category + equipment type: barbell, dumbbell, machine, cable, bodyweight). |
| **Sets** | Add, duplicate, reorder, check off (`completed`), and delete sets per exercise. Support normal working sets (optional P1 tags: warm-up, drop-set, failure). |
| **Repetitions** | Enter integer repetitions per set (`≥ 1`; prevent negative/non-numeric entries). Pre-fill from previous set/workout for fast thumb entry during gym breaks. |
| **Weight** | Enter weight in user's preferred mass unit (`kg` or `lb` — distinct from `km`/`mi` preference; configurable). Support **Bodyweight (`BW` / `0`)** flag so push-ups/pull-ups calculate cleanly without fake weight numbers. |
| **Rest Periods** | Built-in configurable rest timer (e.g., `30 s`, `60 s`, `90 s`, `120 s`, custom) triggered manually or automatically upon checking off a set. Support `+15 s` / `Skip` controls and audio/haptic alert (respecting silent/reduce-motion settings). |
| **Workout Duration** | Live elapsed timer from start to finish (with pause/resume) **plus** manual edit/override for users logging workouts retroactively after leaving the gym. |
| **Summary & Save/Discard** | Computed totals: Total Exercises, Completed Sets, Total Reps, **Total Volume** (`Σ reps × weight`), Duration, optional Notes. `Save workout` saves locally (`pending_sync`) and queues upload; `Discard` requires confirmation. |
| **Workout History** | Saved Gym sessions appear chronologically in unified `Activity History` with Gym icon and summary (`e.g., 45 min · 18 sets · 4,250 kg`). Filterable under `Gym` chip. |
| **Editing & Deleting Sessions** | Open any saved Gym session in `Activity details` → edit title, notes, duration, exercises, sets, reps, weights, or visibility; or delete session (confirmation modal required). Downstream totals/volume/streak/PRs recompute automatically. |
| **Offline & Draft Recovery** | Auto-save in-progress workout draft continuously so phone calls, screen locks, or app kills never lose logged sets. Syncs automatically when back online. |

### 4.2 MVP vs. Future Wearable-Assisted Gym Features

| **MVP (P0 — Manual)** | **Phase 2 / Future (P2/P3 — Wearable / Smart)** |
|---|---|
| Manual exercise picker & custom exercises | Wearable/watch companion set confirmation & live HR overlay |
| Manual sets, reps, weight (`kg`/`lb`/BW) | Auto-rep / exercise detection via smartwatch IMU |
| Configurable phone rest timer + haptics | Superset/circuit builders, plate calculator, 1RM estimator |
| Session duration, notes, full edit/delete | Rest-HR recovery tracking, AI progressive-overload suggestions |
| Total volume & sets analytics | BLE gym-equipment FTMS integration (smart treadmills/rowers) |

---

## 5. Indoor Activity 6: **Swimming** *(Manual Pool Session Engine)*

> **No GPS / No Location Permission Required for MVP Pool Mode.** Operates 100% offline.

### 5.1 MVP Functional Requirements (`P0`)

| Requirement | Description |
|---|---|
| **Pool Session Creation** | User selects `Swimming` on `Choose activity.png` → taps **`Log swim session`** → opens dedicated Swimming Logger (zero GPS wait). Offer two clear entry modes: **Live Timer + Lap Counter** (poolside/break tap) OR **Quick Manual Log** (enter after exiting water — essential because phones are rarely in the pool!). |
| **Pool Length Configuration** | Required preset selector: **`25 m`**, **`50 m`**, **`25 yd`**, **`33.3 m`**, or **Custom** (`5 m–100 m` / `yd`). Persist last-used pool length as default. |
| **Lap Count** | Enter total integer laps (`≥ 1`) directly or increment via large **`+1` / `-1`** controls (one lap = **one length** of the pool — clearly labeled *"1 lap = 1 pool length"* to avoid lap-vs-down-and-back confusion!). |
| **Distance** | Automatically calculate total distance: `Distance = Laps × Pool Length`, converting cleanly to user display unit (`m` / `km` / `yd` / `mi`) while preserving raw pool length & lap count. Also allow optional **Distance-first entry** (e.g., enter `1,200 m` in a `25 m` pool → auto-computes `48 laps`). |
| **Duration** | Live session timer (start/pause/stop) OR manual duration entry (`HH:MM:SS` / `MM:SS`). Automatically calculate **Average Pace per `100 m` (or `100 yd`)** when both distance and duration > 0. |
| **Manual Session Completion** | Review screen showing Pool Length, Laps, Total Distance, Duration, Avg Pace `/100 m`, optional Stroke Type (`Freestyle`, `Backstroke`, `Breaststroke`, `Butterfly`, `Mixed` — P1) and Notes. **`Save session`** stores locally (`pending_sync`) + queues sync; **`Discard`** requires confirmation. |
| **Workout History** | Saved Swim sessions appear chronologically in unified `Activity History` with Swim icon and summary (`e.g., 1.2 km · 48 laps · 28:30`). Filterable under `Swimming` chip. Feeds `Personal records` (`Longest swim`), `Goals`, `Analytics` (duration/workouts/distance), and `Achievements`. |
| **Editing & Deleting Sessions** | Open any saved Swim session in `Activity details` → edit title, pool length (auto-recomputes distance or laps), duration, notes, visibility; or delete with confirmation. |
| **Privacy & Social** | Respects `Activity visibility`. Displays clean Swim metric card in Community Feed (no blank GPS route box!). |

### 5.2 MVP vs. Future Wearable-Assisted Swimming Features

| **MVP (P0 — Manual)** | **Phase 2 / Future (P2/P3 — Wearable / Open-Water)** |
|---|---|
| Manual pool length presets & custom length | Automatic pool lap counting via waterproof smartwatch (`Apple Watch` / `Garmin` / `Wear OS`) |
| Manual lap count / distance-first entry | Automatic stroke recognition & drill/rest split detection |
| Live timer OR post-swim manual entry | SWOLF efficiency score & underwater heart rate import |
| Avg pace `/100 m` or `/100 yd` | **Open-water GPS swimming** mode (separate future GPS activity variant) |
| Offline persistence, edit & delete | HealthKit / Health Connect full swim-workout import (with deduplication) |

---

## 6. Cross-Activity Rules for Unified Downstream Modules

| Downstream Module | How Outdoor (4 GPS) & Indoor (2 Manual) Combine |
|---|---|
| **Home Dashboard** | `Active time` & `Activities` count include **all 6**. `This week km` includes Running, Walking, Cycling, Hiking, Swimming (distance-based); Gym contributes to `Active time` & `Activities`. |
| **Activity History** | Single chronological list across all 6 sports, filterable individually. |
| **Challenges** | Each challenge defines an explicit **eligible activity list** (e.g., `50 km December` = Running + Walking; `100 km Ride` = Cycling only; `10-day Streak` = all 6 or specified). |
| **Analytics** | Label count as **`Workouts` / `Activities`** (not `"Runs"`!) when `All sports` is selected. |
| **Personal Records** | Separate sport-appropriate PR categories — never mix cycling speeds into running pace PRs or Gym reps into distance PRs. |
