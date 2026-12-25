# LFT-STRAVA — GPS, Geospatial & Maps Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval.**  
> **Scope:** Outdoor GPS Engine (`Running`, `Walking`, `Cycling`, `Hiking`) + Curated Routes (`Explore`, `v1.0`) + Server-Side Route Privacy Masking (`200 m / 500 m / 1 km`, default `500 m`).

---

## 1. Outdoor GPS Tracking Engine Lifecycle

1. **Pre-Start (`Choose activity`):**
   - Check Foreground Precise Location permission & GNSS availability.
   - Start low-overhead warm-up listener showing live accuracy (`Searching…`, `Weak ±25 m`, `Ready ±4 m`).
   - Do **not** block start indefinitely if signal is weak — warn clearly and allow starting.
2. **Active Recording (`Live tracking`):**
   - Start OS persistent background session (**Android** Foreground Service w/ `Pause/Resume`; **iOS** Background Location + optional `iOS 16.1+` Live Activity per `Q-18`).
   - Receive raw GNSS fixes (`lat`, `lng`, `alt`, `horizontalAccuracy`, `verticalAccuracy`, `speed`, `bearing`, `timestamp`, `isMocked`).
   - Run through the **On-Device Filtering Pipeline** (Section 2).
   - Flush accepted points in batches to local **SQLite WAL** (never lose more than a few seconds on sudden kill).
3. **Stationary / Pause / Resume:**
   - **Manual Pause:** Freeze `distance` and `movingTime`; increment `pausedDuration`; throttle GPS polling to save battery; log pause segment boundary (`segment_index++`).
   - **Resume:** Restore sport sampling interval; start new contiguous segment so pause-walked distance **never** draws a false straight line.
   - *(v1.1 Optional)* **Auto-Pause:** Configurable speed threshold (default OFF for `Walking`/`Hiking`).
4. **GPS Signal Loss (`GPS signal lost`):**
   - Trigger when fix age exceeds timeout or accuracy exceeds threshold continuously (e.g., tunnel, deep canyon, garage).
   - Keep **Elapsed Timer running**; freeze distance; record a **gap marker**.
   - On recovery, **do not draw/count an implausible straight-line teleport** across long blind gaps; start a fresh visual segment if speed across the gap violates sport sanity.
5. **Finish & Summary:**
   - Require confirmation guard (or hold-to-finish) to exit active recording.
   - Stop all OS location listeners & foreground service immediately.
   - Compute final summary metrics (`movingTime`, `elapsedTime`, `distance`, `avgPace/Speed`, smoothed `elevationGain`, `splits`, `est. calories`), persist atomically to SQLite as `pending_sync`, and enqueue upload.

---

## 2. Sport-Specific GPS Sampling & Battery Strategy

| Activity | Target Sampling (Moving) | Distance Filter | Battery Profile | Notes |
|---|---|---|---|---|
| **Running** | ~1 s | ~2–3 m | High accuracy (`≤ 6–8%/hr` target*) | Crisp pacing, 1 km splits |
| **Cycling** | ~1 s | ~5 m | High accuracy (`≤ 6–8%/hr` target*) | Higher speed ceiling (allows fast descents), 5 km splits |
| **Walking** | ~2–3 s | ~4–5 m | Balanced (`≤ 4–5%/hr` target*) | Longer casual battery life |
| **Hiking** | ~3–5 s | ~8–10 m | Endurance (`≤ 4–5%/hr` target*) | Multi-hour trail survival + smoothed elevation priority |
| **Paused (any)** | Minimal / paused | Large / idle | Very low | Keep foreground service alive without burning GPS radio |

*\*Targets are recommended planning benchmarks — must be validated via real-device field testing on mid-tier Android & iOS phones.*

---

## 3. On-Device Filtering, Distance, Pace/Speed & Elevation Pipeline

```text
Raw OS GNSS Fix
  ├─► 1. Accuracy Gate        → Reject fixes with poor horizontalAccuracy (sport-tuned ceiling)
  ├─► 2. Timestamp / Order    → Drop out-of-order or duplicate timestamps; track mock-location flag
  ├─► 3. Teleport/Speed Guard → Reject physically impossible single-point jumps
  ├─► 4. Stationary Deadzone  → Suppress tiny jitter circles (< noise floor) when stationary
  ├─► 5. Segment Accumulation → Haversine / geodesic distance within active segment only
  ├─► 6. Rolling Smoothing    → Exponential/windowed smoothing for live Pace & Speed display
  └─► 7. Elevation Smoothing  → Low-pass / hysteresis threshold filter (phone GPS altimeter is noisy!)
```

### Key Math Rules
- **Canonical storage:** Always compute and store **meters**, **seconds**, **m/s**, **meters elevation** internally; convert at UI presentation layer (`km`/`mi`, `m`/`ft`).
- **Elapsed vs. Moving Time:** `avgPace = movingTime / distance`; `avgSpeed = distance / movingTime`.
- **Splits:** Compute exact interpolated crossing timestamps for each `1 km` (or `1 mi`) boundary (`5 km`/`5 mi` for Cycling), preserving the final partial split (e.g., `0.20 km` on a `5.20 km` run — fixes `Activity details.png` gap!).
- **Elevation Gain:** Never sum raw 1-second altitude jitter; apply rolling median + hysteresis threshold (e.g., count climbs only above ~`3–5 m` cumulative change) and clearly note phone-GPS altitude variance vs. future barometric/DEM server enrichment (`Phase 2+`).

---

## 4. Server-Side Validation & Fair Anti-Cheat Pipeline

Runs asynchronously in the **Background Worker** upon activity upload:

1. **Structural Validation:** Verify timestamps monotonic, bounds valid (`lat ∈ [-90, 90]`, `lng ∈ [-180, 180]`), sport type valid, payload size sane.
2. **Track Re-Verification:** Recompute canonical total distance, moving time, elevation gain, and splits server-side from uploaded trackpoints (never blindly trust client summary totals for challenges/PRs!).
3. **Advisory Anomaly Screening** *(strictly adhering to `CONF-07` — **never** auto-ban/penalize a single anomaly!)*:
   - Check for isolated speed spikes, sustained vehicle-like average speeds relative to sport, absurd elevation climbs, `isMocked` flags, and overlapping duplicate activity timestamps.
   - Isolated spikes → smoothed/excluded from PR segment calc.
   - Whole-session implausibility → set `verification_status = 'soft_flagged'`, temporarily exclude from public **leaderboard podiums**, and notify owner privately with options: **`Switch sport type`**, **`Make private`**, or **`Request review`**.
4. **Future Enhancement (`Phase 2+`):** Digital Elevation Model (DEM) lookup to correct noisy phone-GPS altitude for `Hiking` and `Cycling`.

---

## 5. Server-Side Route Privacy Masking (`CONF-13`)

**Critical Security Rule:** Masking runs **strictly on the server** — raw unmasked coordinates **MUST NEVER** leave the backend to any viewer ≠ owner (including feed APIs, activity detail APIs, thumbnail renderers, or public Explore endpoints).

### Masking Algorithm (PostGIS-Backed)
1. Retrieve user's effective `mask_radius_m` (**default `500 m`**, user-selectable **`200 m`**, **`500 m`**, or **`1000 m`**).
2. Also apply **randomized slight offset** *(optional defense-in-depth so an attacker cannot triangulate exact home at the center of a clipped circle!)* — keep the exact deterministic cut point **never** aligned directly to raw start/end + fixed radius.
3. Compute geodesic distance from start point along the route (`ST_Distance` / cumulative line length): trim all leading vertices until cumulative distance exits the start privacy zone.
4. Repeat symmetrically from the end point backward to trim the ending privacy zone.
5. **Short-Route Safety:** If the entire route lies inside the masking zone (or remaining visible length falls below a safe floor, e.g., `< 200 m`), **return `masked_polyline = null`** (display summary stats only — no map exposed to others!).
6. **Cache Invalidated on Privacy Change:** Store/generate `masked_polyline` per activity using the owner's current radius; regenerate immediately whenever the owner toggles `Hide route start and end` or changes `200 m ↔ 500 m ↔ 1 km`.
7. **Owner View:** Authenticated owner (`viewer_id === owner_id`) always receives their full unmasked `raw_polyline` (never cached on shared/public CDN URLs!).

### Curated Routes (`Explore`, `v1.0`, `CONF-14`)
- Curated routes (`Riverside loop`, `Hill climb`) are public non-personal geometries stored in a separate `curated_routes` table (admin-managed, zero personal home coordinates) and never inherit private user traces.

---

## 6. Mapping SDK Comparison

| Criterion | **Mapbox GL** *(Primary Candidate)* | **MapLibre GL + Managed OSM Tiles** *(Alt Candidate)* | **Google Maps SDK** | **Apple Maps (MapKit)** |
|---|---|---|---|---|
| **RN / Expo Support** | `@rnmapbox/maps` (Dev Build) | `@maplibre/maplibre-react-native` (Dev Build) | `react-native-maps` (Dev Build) | iOS only (`react-native-maps`) |
| **Android + iOS Parity** | ✅ Full parity | ✅ Full parity | ✅ Full parity | ❌ **No Android SDK** |
| **Dark Athletic Styling** | Excellent (custom vector style `#080B09` + `#39E66B`) | Excellent (custom open vector style) | Good (JSON styling) | Good (iOS only) |
| **Offline Tile Support (`Phase 2+`)** | ✅ Built-in offline regions | ✅ Full control (depends on tile host license) | ⚠️ Strict ToS caching limits | Limited OS control |
| **Static Feed Thumbnails** | Static Images API | Server-side/tile renderer or client SVG | Static Maps API | Snapshot API (iOS only) |
| **Vendor Lock-In** | Moderate | **Very Low (open source)** | Moderate–High | High (iOS only) |
| **Pricing & Licensing** | Free tier + metered MAU/loads *(verify current official pricing)* | Free SDK + tile hosting cost *(verify tile provider pricing)* | Metered loads *(verify current official pricing)* | Free w/ Apple devices |

### Proposed Strategy *(Awaiting Approval — `Q-13`)*
- Wrap all mobile map rendering behind a **`MapAdapter`** component (`LiveRouteMap`, `RoutePreviewCard`, `CuratedRouteMap`).
- Prototype **Mapbox GL** vs. **MapLibre + OSM vector tile host** during Phase 4 setup after verifying current vendor pricing and attribution requirements.
- For **Feed cards (`Activity feed.png`)** during `v1.0`, consider rendering lightweight **SVG vector polylines** on a dark styled card grid (zero map-load billing, instant offline render, identical Obsidian + Green aesthetic!) and reserving full interactive Map SDK loads for `Live tracking`, `Activity details`, and `Explore`.
