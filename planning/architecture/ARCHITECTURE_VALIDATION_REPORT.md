# LFT-STRAVA — Architecture Validation Report

> **Phase:** Phase 3 — Technical Architecture & System Design *(Planning Only)*  
> **Baseline:** [FINAL_PRODUCT_BASELINE.md](file:///d:/WORK/LFT-STRAVA/planning/FINAL_PRODUCT_BASELINE.md)  
> **Status:** **Proposed Architecture Validated — Ready for Owner Review & Vendor/iOS Evaluation**

---

## 1. Executive Validation Verdict

**ARCHITECTURE PASS (Conditional on Pending Pre-Build Decisions `Q-13`, `Q-18`, `Q-10`, `Q-17`).**  
Every confirmed `v1.0` product requirement — including all **6 Hybrid MVP activities**, offline-first crash-resilient recording, server-side route privacy masking (`200 m / 500 m / 1 km`, default `500 m`), Email + Google + Apple OAuth, basic analytics/PRs, onboarding + dashboard goals, basic challenges, `Explore` (people + curated routes), and fair anti-cheat — maps cleanly to the proposed **React Native (Expo Dev Build) + NestJS Modular Monolith + BullMQ Worker + PostgreSQL/PostGIS + SQLite (WAL)** architecture without premature microservices.

---

## 2. `v1.0` Requirement-to-Architecture Traceability

| Baseline Requirement / Module | Covered By Architecture Document(s) | Status |
|---|---|---|
| **6 Hybrid MVP Activities (`CONF-01`, `CONF-02`)** | `MOBILE`, `GPS_AND_MAPS`, `OFFLINE_SYNC`, `DATABASE`, `API` | ✅ Complete (Dual Engines) |
| **Offline Recording & Crash Recovery (`CONF-06`)** | `OFFLINE_SYNC` (SQLite WAL, batching, idempotent chunks, cold-start recovery) | ✅ Complete |
| **Background GPS (Android + iOS)** | `MOBILE` (Android FGS `location`, iOS BG mode + `Q-18` Live Activity eval), `GPS_AND_MAPS` | ⚠️ Pending `Q-18` iOS target |
| **Route Privacy Masking (`CONF-13`: `200 m/500 m/1 km`, default `500 m`)** | `GPS_AND_MAPS` §5, `SECURITY_AND_AUTH` §3.2, `DATABASE` (`raw_geom` vs `masked_polyline`), `BACKEND` (`privacy-remask`) | ✅ Complete |
| **Email + Google + Apple OAuth (`CONF-10`)** | `SECURITY_AND_AUTH` §1–2, `DIAGRAMS` #7 | ✅ Complete |
| **4 IAM Roles + Non-privileged `new/mid/pro` (`REC-04`)** | `SECURITY_AND_AUTH` §3, `DATABASE` §2.1 | ✅ Complete |
| **Account Deletion (`v1.0` compliance)** | `SECURITY_AND_AUTH` §4, `BACKEND` (`account-lifecycle`), `DATABASE` (`deletion_requests`) | ⚠️ Grace window legal check (`Q-10`) |
| **Fitness Goals: Onboarding + Dashboard (`CONF-09`)** | `MOBILE` §4, `BACKEND` (`goals`), `DATABASE` §2.3, `DIAGRAMS` #10 | ✅ Complete |
| **Basic Analytics & PRs incl. `Longest swim` (`CONF-17`)** | `BACKEND` (`analytics`, `records`), `DATABASE` (`activity_period_rollups`, `personal_records`) | ✅ Complete |
| **Social Feed (3 separate buttons) + Report/Block** | `BACKEND` (`social`, `moderation`), `MOBILE` §6, `API` §2 | ✅ Complete |
| **Basic Challenges (`CONF-12`)** | `BACKEND` (`challenges`), `DATABASE` (`challenges`, `challenge_participants`) | ✅ Complete |
| **Explore: People + Curated Routes (`CONF-14`)** | `BACKEND` (`explore`), `DATABASE` (`curated_routes`, `pg_trgm`), `GPS_AND_MAPS` §5 | ✅ Complete |
| **Fair Anti-Cheat (`CONF-07` — no single-anomaly ban)** | `GPS_AND_MAPS` §4, `BACKEND` (`moderation`), `ADR-012` | ✅ Complete |
| **`v1.1` Extension Seams (Health, Adv Leaderboards, Score, Push, Export)** | `BACKEND` (stubs/events), `API` (`HealthAdapter`, `PushAdapter`), `DATABASE` (`source_type`, `external_source_id`) | ✅ Ready w/o `v1.0` bloat |
| **`Phase 2+` Extension Seams (BLE, Watch Clouds, Nav, AI Coach)** | `TECHNOLOGY_EVALUATION`, `MOBILE` §7, `GPS_AND_MAPS` (`MapAdapter` offline tiles), `BACKEND` (`integrations` stub) | ✅ Ready w/o `v1.0` bloat |

---

## 3. Technical Feasibility Check

| Technical Area | Feasibility | Notes |
|---|---|---|
| **Offline Outdoor GPS + Indoor Gym/Swim** | **High** | Standard SQLite WAL + OS GNSS/form state; proven pattern across major fitness apps. |
| **Background GPS on Android 14+ (`API 34+`)** | **Medium–High** | Requires Expo Dev Build (NOT Expo Go), `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`, and OEM battery-killer guidance + physical-device testing across multiple Android brands. |
| **Background GPS + Live Activities on iOS** | **Medium–High** | Core GPS is mature; **Live Activities (`iOS 16.1+`)** require custom WidgetKit Swift target inside CNG/prebuild config plugin — resolve `Q-18` before scaffolding. |
| **Server-Side Route Masking (`PostGIS`)** | **High** | Clean, well-supported PostGIS operation; short-route edge case handled (`masked_polyline = null`). |
| **EXIF Stripping & Image Safety** | **High** | Standard image processing job inside `worker` (`media` queue). |
| **In-App Data Export (`v1.1`)** | **High** | Async worker packages JSON/CSV/GPX into temporary signed private object-storage link. |

---

## 4. Key Risks, Bottlenecks & Mitigations

| ID | Category | Risk / Bottleneck | Severity | Mitigation |
|---|---|---|---|---|
| **RK-01** | **Reliability** | Aggressive Android OEM background killers (Xiaomi/Oppo/Vivo/Samsung) terminating GPS mid-hike/run. | **High** | Proper `FOREGROUND_SERVICE_LOCATION`, periodic SQLite heartbeat, crash-recovery prompt on reopen, and contextual battery-optimization guidance card. |
| **RK-02** | **Security / Privacy** | Accidental leak of `raw_geom` / unmasked coordinates via a new API endpoint or shared CDN thumbnail. | **High** | Single `PrivacyAccessPolicy` service, strict read-model projection excluding `raw_geom` for non-owners, `Cache-Control: no-store` on owner routes, automated integration tests asserting zero coordinate leakage. |
| **RK-03** | **iOS Compatibility** | `Q-18` minimum iOS version conflict with Live Activities & Expo SDK version. | **Medium–High** | Keep open until pre-Phase-4 Expo SDK check + target-market OS share review; design graceful fallback if `iOS 15.0+` is selected. |
| **RK-04** | **Data Quality** | Noisy phone-only GPS altitude inflating `Hiking` elevation gain or triggering false PRs. | **Medium** | Apply rolling median + hysteresis smoothing before summing climbs; mark GPS-derived calories `est.`; advisory anomaly filtering only (`CONF-07`). |
| **RK-05** | **Cost** | Unexpected metered **Map SDK load** or **cloud egress** bills on social feed / viral growth. | **Medium** | Render **zero-cost SVG polylines** on `Activity feed` cards in `v1.0` instead of live Map SDK embeds; choose low/zero-egress S3-compatible storage (`R2` candidate); set billing alerts early. |
| **RK-06** | **Operations** | Single-point database failure or broken untested backups. | **Medium** | Managed Postgres + daily snapshots + PITR + **quarterly actual restore drill**. |
| **RK-07** | **Compliance** | App Store / Play Store rejection (Sign in with Apple, Account Deletion, UGC Report/Block, Location strings, Age policy). | **Medium** | Built into `v1.0` baseline; verify `Q-10` (deletion grace window) and `Q-17` (minimum age) before submission! |
| **RK-08** | **Performance** | Slow `Activity History` / `Home` / `Feed` queries if computed dynamically from raw GPS points. | **Low–Medium** | Compressed `gps_track_chunks` + pre-aggregated `activity_period_rollups` + cursor pagination + GiST/B-tree indexes. |

---

## 5. Cost Considerations *(Qualitative — Verify Official Pricing)*

- **Lowest-cost `v1.0` levers:** Modular monolith (only 2 small containers: `api` + `worker`!), compressed trackpoint chunks in Postgres (avoids separate time-series DB), **SVG polylines on social feed cards** (cuts metered Map SDK loads sharply!), S3-compatible zero/low-egress storage, deferring BLE/AI/push/Health SDKs.
- **Items requiring current pricing verification before procurement:** Mapbox vs. MapLibre tile server, managed Postgres+PostGIS + PITR, managed Redis, `R2`/`S3` + CDN, `Sentry`, `Resend`/`Postmark`, and `EAS Build`.

---

## 6. Cross-Document Consistency Checks Performed

- Verified all **13** files inside `planning/architecture/` align with `FINAL_PRODUCT_BASELINE.md` (`CONF-01`–`CONF-17`).
- Verified all **10** Mermaid diagrams in `ARCHITECTURE_DIAGRAMS.md` use consistent module, table, and flow names matching the written architecture docs.
- Verified **no** confirmed product decision was silently altered, **no** `v1.1`/`Phase 2+` feature crept into `v1.0` critical path, and **no** recommendation is falsely marked owner-approved.
- Verified **zero** pricing numbers were invented.

---

## 7. Unresolved Technical Decisions Requiring Owner Sign-Off Before Phase 4

1. **`Q-18` / `ADR-010`:** Minimum iOS deployment target (**`iOS 15.0+` w/ fallback** vs. **`iOS 16.1+` w/ Live Activities**).
2. **`Q-13` / `ADR-009` / `ADR-011`:** Final vendor selection after current pricing checks (Cloud PaaS vs. AWS/GCP, DB host, primary region, Mapbox vs. MapLibre tiles, Storage, Email, Sentry, EAS Build).
3. **`Q-10`:** Legal confirmation of `30-day` account-deletion grace period vs. immediate purge.
4. **`Q-17`:** Copy locale (`en-GB` `kilometres` vs. `en-US`) & minimum user age policy (`13+` / `16+`).
5. **`REC-02` detail:** Confirm single primary finish guard (**Confirmation Modal** vs. **Press & Hold**) alongside in-app `Screen Lock`.
6. **Formal approval of `ADR-001` through `ADR-013`** and completion of the **UI Redesign Gate** (fixing `Splash.png`, `Achievements.png`, and designing missing `v1.0` screens).
