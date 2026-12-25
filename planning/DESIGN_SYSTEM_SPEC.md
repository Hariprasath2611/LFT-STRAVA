# LFT-STRAVA — Design System Specification

> **Brand:** LuminaryForge Tech — **LFT-STRAVA**  
> **Theme Direction:** Dark Obsidian + Athletic Green (Modern, Premium, Athletic, Clean)  
> **Source Viewport:** All 32 PNG exports are `780 × 1688 px` (2× scale of **`390 × 844` logical pt/dp**).  
> **Verification Legend:**
> - **Observed (Sampled):** Extracted directly via pixel sampling from exported PNGs.
> - **Estimated:** Visually derived or converted from `@2x` PNG pixels to `@1x` logical `pt/dp` (since Figma/source font files were not provided).
> - **Recommended:** Proposed standardizations to fix inconsistencies or missing tokens.

---

## 1. Color System

### 1.1 Observed Brand & Neutral Palette (Pixel-Sampled)

| Token Name | Hex Value | Source Sample | Role / Usage | Verification |
|---|---|---|---|---|
| `color.bg.canvas` | `#080B09` | `Home.png`, `Splash.png`, `Log in.png` | Primary app background (near-black with subtle green cast) | Observed (Sampled) |
| `color.brand.primary` | `#39E66B` | `Home.png` hero/CTA, `Splash.png` lane 4 | Athletic Green — primary CTAs, hero card, active tab, progress fills, route lines, bar charts, active toggles, score numeral | Observed (Sampled) |
| `color.surface.card` | `#151C17` | `Home.png` stat & goal cards | Default dark elevated card fill | Observed (Sampled) |
| `color.surface.input` | `#161D18` | `Log in.png` text fields | Input field interior *(1 RGB step from `#151C17` — recommend unifying)* | Observed (Sampled) |
| `color.surface.btnSecondary` | `#171F19` | `Welcome.png` `Log in` button | Dark filled secondary button *(2 RGB steps from `#151C17` — recommend unifying)* | Observed (Sampled) |
| `color.border.subtle` | `#28332B` | `Home.png`, `Log in.png`, `Welcome.png` | 1 px/dp card borders, input borders, dark button borders, progress tracks on dark cards | Observed (Sampled) |
| `color.track.onPrimary` | `#22813F` | `Home.png` hero card progress bar | Progress track background on `#39E66B` hero card *(dark green / semi-transparent black overlay)* | Observed (Sampled) |
| `color.bg.motifStripe` | `#0B1A0F` | `Activity feed.png` background | Subtle deep-green diagonal speed-stripe motif fill | Observed (Sampled) |
| `color.text.primary` | `#FFFFFF` | `Home.png` headline & values | Primary headings, body titles, KPI values on dark surfaces | Observed (Sampled) |
| `color.text.secondary` | `#A0AAA3` | `Home.png` `"Active time"` label | Muted labels, subtitles, inactive tab text, metadata | Observed (Sampled) |
| `color.text.inverse` | `#080B09` | `Home.png` hero & CTA text | High-contrast dark text rendered on `#39E66B` surfaces | Observed (Sampled) |
| `color.accent.experimental` | `#FFB547` | `Performance intelligence.png` | Amber warning/experimental label (`"Performance score · Experimental"`) | Observed (Sampled) |

### 1.2 Observed Inconsistency Notes
- Surface fills vary slightly between `#151C17` (cards), `#161D18` (inputs), and `#171F19` (dark buttons). These are indistinguishable visually and should be consolidated to a single semantic token (e.g., `color.surface.card = #151C17`).
- Secondary green-outlined buttons in `Log in.png` have a subtle dark green interior tint (`#0D2113` observed near the top border of `Forgot password`) caused by alpha/glow rendering against the stripe motif.

### 1.3 Missing Semantic Colors *(Recommended)*

The current 32 screens lack explicit semantic colors for system states. Recommend defining:

| Recommended Token | Suggested Role | Status |
|---|---|---|
| `color.status.error` | Validation errors, destructive `Delete`/`Discard`, revoked permissions | Missing from designs — needed |
| `color.status.warning` | Weak GPS warning, unsynced offline banner *(re-use `#FFB547`)* | Partially observed (`#FFB547`) |
| `color.status.success` | Saved confirmation, connected wearable indicator *(re-use `#39E66B`)* | Partially observed (`#39E66B`) |
| `color.status.info` | Syncing in progress, neutral informational banners | Missing from designs — needed |
| `color.text.disabled` | Disabled CTA/input states | Missing from designs — needed |
| `color.brand.pressed` | Pressed/active ripple or darkened green button state | Missing from designs — needed |

### 1.4 WCAG 2.1 Contrast Ratios (Calculated from Sampled Hex)

| Foreground / Background Pair | Ratio | Rating | Observed Where |
|---|---:|---|---|
| `#FFFFFF` on `#080B09` | **19.7 : 1** | AAA | Screen titles, body text |
| `#FFFFFF` on `#151C17` | **17.1 : 1** | AAA | Card titles, metric numerals |
| `#080B09` on `#39E66B` | **11.7 : 1** | AAA | Primary CTAs, Hero card, Record pill |
| `#39E66B` on `#080B09` | **11.7 : 1** | AAA | Active tabs, eyebrows, `On` toggles |
| `#FFB547` on `#151C17` | **10.0 : 1** | AAA | Experimental label |
| `#A0AAA3` on `#151C17` | **7.1 : 1** | AAA | Card secondary labels |
| `#A0AAA3` on `#39E66B` | **~1.6 : 1** | **FAIL** | **`Splash.png` tagline crossing green lane 4** |

---

## 2. Typography & Font Hierarchy

> **Important:** Because only flattened PNG exports were provided, exact typeface family names and precise point sizes cannot be verified programmatically. All font families/sizes below are **estimated** from visual proportions on the `390 × 844 pt` logical canvas.

### 2.1 Observed Font Styles (2-Family Athletic Pairing)
1. **Display / Metric Font (Estimated):** Heavy/Black Condensed Italic geometric sans-serif — strongly resembles athletic italic display faces (e.g., *Barlow Condensed ExtraBold Italic*, *Teko*, *Druk*, *Oswald Italic*, or custom italic display font). Used for:
   - Screen titles (`Good morning, Hari`, `Create account`, `Challenges`, `Paused`)
   - Oversized live timer (`28:14`) & hero KPI (`24.6 km`, `74`)
   - Stat card numeric values (`3h 12m`, `5`, `4.92`, `5:38`, `86`, `512`)
   - Experience tier labels (`New`, `Mid`, `Pro`)
2. **UI / Body Font (Estimated):** Clean neutral sans-serif (e.g., *Inter*, *SF Pro*, *Roboto*, or *Plus Jakarta Sans*). Used for:
   - Form labels, card subtitles, descriptions, metadata, button labels, bottom nav labels.

### 2.2 Estimated Type Scale (`@1x` Logical `pt/dp`)

| Role | Family Style | Estimated Size | Estimated Weight | Line Height (Est.) | Case / Tracking | Example Screen |
|---|---|---:|---|---|---|
| Live Timer | Display Condensed Italic | `56–64 pt` | Black / 900 | `1.0–1.05` | Tabular numerals | `Live tracking.png` (`28:14`) |
| Hero Metric | Display Condensed Italic | `48–56 pt` | Black / 900 | `1.05` | Tabular numerals | `Home.png` (`24.6`), `Performance intelligence.png` (`74`) |
| Hero Tagline | Display Condensed Italic | `36–40 pt` | ExtraBold / 800 | `1.1` | Title case | `Welcome.png` (`Move. Track. Compete. Evolve.`) |
| Screen Title (H1) | Display Condensed Italic | `28–32 pt` | ExtraBold / 800 | `1.15` | Sentence case | `Explore`, `Settings`, `Good morning, Hari` |
| Stat / KPI Value | Display Condensed Italic | `24–28 pt` | ExtraBold / 800 | `1.15` | Tabular numerals | `3h 12m`, `5`, `4.92`, `104`, `86` |
| Brand Eyebrow | UI Sans | `12–13 pt` | Bold / 700 | `1.2` | ALL CAPS, wide tracking (`+0.12em`) | `LFT-STRAVA` (`Welcome`, `Choose activity`, `Performance`) |
| Card Title / List Title | UI Sans | `16–17 pt` | SemiBold / 600 | `1.3` | Sentence case | `Morning run`, `Riverside loop`, `Account` |
| Button Label | UI Sans | `15–16 pt` | SemiBold / 600 | `1.2` | Sentence case | `Get started`, `Quick start activity`, `Save activity` |
| Body / Subtitle | UI Sans | `14 pt` | Regular / 400 | `1.4` | Sentence case | `5.2 km · 29:48 · 5:44 /km` |
| Field / Metric Label | UI Sans | `12–13 pt` | Regular–Medium | `1.3` | Sentence case | `Distance, km`, `Active time`, `Email` |
| Nav Tab Label | UI Sans | `11–12 pt` | Medium–SemiBold | `1.2` | Title case | `Home`, `Explore`, `Record`, `Community`, `Profile` |

### 2.3 Typographic Recommendations
- Enforce **tabular lining numerals** (`fontVariant: ['tabular-nums']`) on `Live tracking.png`, `Paused.png`, and `Activity summary.png` so timers (`28:14`) and pace (`5:38`) don't jitter horizontally every second.
- Standardize **unit casing & placement** (always `km`, `min`, `/km`, `km/h`, `m` — never omit units like `Done: 24.6` or `Longest: 14.2`).
- Respect OS **Dynamic Type / Font Scaling** (`allowFontScaling`) with max-width wrapping rules for narrow 2-column and 3-column stat cards.

---

## 3. Spacing, Grid & Layout System

### 3.1 Measured Layout Geometry (`@2x` PNG → `@1x` Logical `pt/dp`)

| Measurement | Raw PNG (`@2x` px) | Logical (`@1x` pt/dp) | Verification |
|---|---:|---:|---|
| Canvas dimensions | `780 × 1688 px` | `390 × 844 pt` | Observed (Measured) |
| Horizontal screen padding (left/right) | `32 px` | **`16 pt`** | Observed (Measured) — `x = 32..748` |
| Full-width component width | `716 px` | **`358 pt`** | Observed (Measured) |
| Vertical gap between stacked cards | `22–24 px` | **`12 pt`** | Observed (Measured) — `532−510=22`, `730−706=24`, `944−920=24` |
| Gap between stacked full-width buttons (`Welcome`) | `24 px` | **`12 pt`** | Observed (Measured) — `1544−1520=24` |
| 2-column stat card width (`Home`) | `352 px` | **`176 pt`** | Observed (Measured) — `384−32=352` |
| 2-column horizontal gutter (`Home`) | `14 px` | **`7–8 pt`** | Observed (Measured) — `398−384=14` |
| Primary CTA button height | `112–114 px` | **`56 pt`** | Observed (Measured) — `Welcome`: `112px`, `Home`: `114px` |
| Record nav pill height | `~93 px` | **`~46 pt`** | Observed (Measured) — `1654−1561=93` |
| Standard card height (`Home` list card) | `154–160 px` | **`77–80 pt`** | Observed (Measured) — `1280−1126=154` |
| Hero card height (`Home`) | `339 px` | **`~170 pt`** | Observed (Measured) — `509−170=339` |
| Internal card padding (est.) | `~32 px` | **`16 pt`** | Estimated |

### 3.2 Recommended 4pt/8pt Spacing Scale
`4 pt` (micro) · `8 pt` (tight/grid gutter) · `12 pt` (card stack gap) · `16 pt` (screen horizontal padding & card padding) · `20–24 pt` (section spacing) · `32 pt` (header-to-content / empty-state spacing).

*Note on Safe Areas:* None of the exported PNGs show an iOS status bar / Dynamic Island / home indicator or Android system navigation bar. Production layouts **must** add Safe Area insets (`top` & `bottom`) to prevent headers (`Good morning, Hari`) and bottom CTAs/nav bars from colliding with OS chrome.

---

## 4. Border Radius & Borders

| Element | Observed Corner Curve (`@2x` px) | Logical Radius (`@1x` pt/dp) | Verification |
|---|---:|---:|---|
| Hero green card (`Home.png`) | `r ≈ 24–28 px` | **`12–14 pt`** *(recommend `16 pt`)* | Observed (Measured) |
| Primary CTA button (`Home`, `Welcome`) | `r ≈ 22–30 px` | **`14–16 pt`** *(recommend `14 pt` or `16 pt`)* | Observed (Measured) |
| Standard stat/list cards | Visually matched to Hero | **`14–16 pt`** | Estimated |
| Text input fields | Visually softer than cards | **`12–14 pt`** | Estimated |
| `Record` nav center button | Full semicircular ends | **`999 pt` (pill)** | Observed (Measured) |
| `H` avatar badge (`Home.png`) | Perfect circle | **`999 pt` (circle)** | Observed (Measured) |
| Progress bars (outer & fill) | Full rounded ends | **`999 pt` (pill)** | Observed (Measured) |
| Borders (cards, inputs, secondary btns) | `~1–2 px` @2x | **`1 pt` (`#28332B` or `#39E66B`)** | Observed (Measured) |

---

## 5. Component Specifications

### 5.1 Buttons
Three visual styles appear across the 32 screens *(with inconsistent usage between `Paused` and `Live tracking`)*:

1. **Primary Solid Button:** `#39E66B` fill, `#080B09` bold text, `56 pt` height, `~14–16 pt` radius. Used for primary screen actions (`Get started`, `Create account`, `Log in`, `Continue`, `Allow access`, `Quick start activity`, `Start run`, `Pause`, `Resume`, `Save activity`, `Post`, `Join challenge`, `Add a goal`, `Save changes`, `Pair a device`, `Save privacy settings`).
2. **Secondary Dark Filled Button:** `#171F19` / `#151C17` fill, `1 pt` `#28332B` border, `#FFFFFF` text, `56 pt` height. Used in `Welcome.png` (`Log in`), `Live tracking.png` (`Finish activity`), `Activity summary.png` (`Share`), `Performance intelligence.png` (`View personal records`).
3. **Secondary Green-Outlined Button:** Transparent/dark tinted fill, `1 pt` `#39E66B` border, `#FFFFFF` text, `56 pt` height. Used in `Log in.png` (`Forgot password`, `Continue with Google`, `Continue with Apple`), `Fitness profile.png` (`Add profile photo`), `Permissions.png` (`Not now`), `Paused.png` (`Finish activity`), `GPS signal lost.png` (`Finish activity`), `Activity feed.png` (`Like · Comment · Share`), `Challenge details.png` / `Challenge progress.png` (`View leaderboard`), `Profile.png` (`Edit profile`), `Edit profile.png` (`Change photo`, `Cancel`), `Settings.png` (`Log out`).

**Recommended Button Standardization:**
- **Primary Solid (`#39E66B`)**: Single main forward action per screen.
- **Secondary Outlined (`#28332B` or `#39E66B`)**: Supporting actions (`View leaderboard`, `Share`, `Edit profile`).
- **Destructive (`color.status.error` outline/fill)**: `Discard activity`, `Delete`, `Log out` confirmation.
- **Ghost / Text Link**: `Forgot password?`, `Skip`, `Not now`, `Cancel` — removes oversized full-width box clutter.
- **OAuth Provider Buttons**: Include official Google and Apple brand marks.

### 5.2 Input Fields
- **Observed:** Solid `#161D18` fill, `1 pt` `#28332B` border, external label positioned above the box in `#A0AAA3` (`12–13 pt`), height `~52–56 pt` (est.).
- **Missing (Recommended):** Placeholder text, leading icons (search magnifying glass, mail, lock), password show/hide eye icon, clear button (`X`), focused border (`#39E66B`), error border + helper message, multiline styling for `Bio` (`Edit profile.png`), keyboard accessory bars.

### 5.3 Cards
- **Standard Card:** `#151C17` fill, `1 pt` `#28332B` border, `~14–16 pt` radius, `~16 pt` internal padding.
- **Hero Metric Card (`Home.png`):** `#39E66B` fill, `#080B09` typography, `#22813F` progress track.
- **KPI / Metric Stat Card (2-col / 3-col):** `#151C17` fill, top muted label (`#A0AAA3`), bottom heavy condensed italic numeral (`#FFFFFF`).
- **Selected Choice Card (`Choose activity.png`):** `#39E66B` fill, `#080B09` label *(contrasts against unselected `#151C17` tiles)*.
- **Missing (Recommended):** Leading/trailing icons, disclosure chevrons (`>`) for tappable rows, avatar slots, press/ripple state feedback.

### 5.4 Toggle / Preference Rows
- **Observed:** Full-width `#151C17` card with left label (`#FFFFFF`) and right status word (`On` in `#39E66B` or `Off` in `#A0AAA3`). Appears in `Fitness profile`, `Settings`, `Privacy`.
- **Recommended:** Replace bare text `"On"/"Off"` with accessible native Switch controls (`role="switch"`) using `#39E66B` active track and `#28332B` inactive track.

### 5.5 Progress Bars
- **Observed:** Horizontal pill track (`~8–10 pt` height est.), rounded ends.
  - On dark cards: `#28332B` track, `#39E66B` fill.
  - On green hero card: `#22813F` track, `#080B09` fill.

### 5.6 Bottom Navigation Bar
- **Observed Structure:** 5 slots across bottom:
  1. `Home`
  2. `Explore`
  3. **`Record`** (center prominent `#39E66B` pill button, `#080B09` bold text)
  4. `Community`
  5. `Profile`
- **Active State:** Label switches from `#A0AAA3` to `#39E66B`.
- **Inconsistency Observed:** `Activity feed.png` renders subtle dark pill containers behind inactive tabs and allows diagonal background stripes to show behind the bar; all other tabbed screens (`Home`, `Explore`, `Analytics`, `Friends`, `Challenges`, `Profile`, `Settings`) use a plain bar.
- **Missing (Recommended):** Navigation icons above labels, solid/blur background scrim separating scrolled content from nav bar, safe-area bottom inset padding.

### 5.7 Background Decorative Motifs
Four ambient low-opacity vector textures reinforce module identity:

| Motif Pattern | Screens Using Pattern | Visual Intent |
|---|---|---|
| Curved running track lanes (`1–7`) | `Splash`, `Welcome` | Brand launch & athletic storytelling |
| Diagonal speed stripes | `Create account`, `Log in`, `Choose activity`, `Activity feed`, `Comments and reactions`, `Leaderboard` | High-energy motion, competition, auth |
| Topographic contour lines | `Fitness profile`, `Fitness goals`, `Permissions`, `Home`, `Live tracking`, `Paused`, `GPS signal lost`, `Activity summary`, `Activity details`, `Explore`, `Friends`, `Profile`, `Edit profile`, `Notifications`, `Settings`, `Connected devices`, `Privacy` | Outdoor terrain, GPS routes, utility |
| Concentric radar/target arcs | `Analytics`, `Challenges`, `Challenge details`, `Challenge progress`, `Achievements`, `Personal records`, `Performance intelligence` | Performance targets, measurement, progression |

*Note:* Respect the `Reduce motion` setting (`Settings.png`) — ensure any animated versions of these motifs disable motion when enabled.

### 5.8 Charts & Maps *(Placeholder State — Requires Spec)*
- **Route Maps (`Live tracking`, `Paused`, `Activity summary`, `Activity details`, `Explore`, `Activity feed`):** All 6 use the same generic vector green S-curve (with dark grid + white dot only on `Live tracking` and `Activity summary`). Production requires a dark-styled vector map tile provider (e.g., Mapbox Dark, Google Maps Dark JSON, Apple Maps Dark) with route polyline (`#39E66B`, `3–4 pt`), start/end markers, live pulsing dot, privacy-zone trimming visual, and zoom/recenter controls.
- **Bar Charts (`Activity details`, `Analytics`, `Challenge progress`, `Performance intelligence`):** Flat `#39E66B` vertical bars with rounded top/bottom corners (`~4–6 pt` est.) inside a `#151C17` card. Except for `Performance intelligence.png` (`Weekly distance, km` / `Last 6 weeks: 14 to 25 km`), all charts place labels *below* the card with `"· sample data"`, no Y-axis ticks, no X-axis labels/dates, and no tap tooltip state.

### 5.9 Iconography *(Missing)*
No iconography exists in any of the 32 exported PNGs. Recommend adopting a unified **outlined athletic vector icon set** (`24 × 24 pt` grid, `1.75–2 pt` stroke, rounded caps/joins) covering:
- Nav tabs (Home, Explore/Compass, Record/Plus/Pulse, Community/Users, Profile/User)
- Header chrome (Back chevron, Close `X`, Notification bell, Settings gear, More `•••`, Share, Edit pencil, Filter)
- 6 Activity types (Running, Walking, Cycling, Swimming, Gym dumbbell, Hiking)
- Social actions (Heart/Like, Fire, Clap, Comment, Share)
- Utility (Search, Eye/Eye-off, GPS/Signal, Bluetooth/Watch/HR strap, Lock, Chevron right)
- OAuth marks (official Google "G", Apple logo)
- Achievement badge illustrations

### 5.10 Modals & Bottom Sheets *(Missing)*
Zero modals, bottom sheets, or dialogs appear in the exported set. Needed component specs:
- Confirmation Alert Modal (`Finish activity?`, `Discard workout?`, `Log out?`, `Leave challenge?`, `Delete activity?`)
- Action Bottom Sheet (`Activity visibility` picker: Everyone / Followers only / Only me; Activity options menu)
- Goal Creation / Edit Modal Sheet (`Add a goal`)
- Filter Bottom Sheet (`Explore` route filters, `Challenges` tabs)
- Password Reset / Forgot Password flow sheet or screen
