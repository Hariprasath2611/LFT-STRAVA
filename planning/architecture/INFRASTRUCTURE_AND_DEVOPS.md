# LFT-STRAVA — Infrastructure, Cloud & DevOps Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval (`CONF-15` / `Q-13`).**  
> **Pricing Disclaimer:** No vendor pricing numbers are invented. Verify current official pricing, egress fees, and free tiers prior to provisioning.  
> **Strict Notice:** No cloud resources, CI/CD workflows, credentials, or deployments are created in this phase.

---

## 1. Infrastructure Requirements by Workload

**Why Vercel (or pure serverless functions) is NOT suitable as the sole backend:**
1. **`worker` process requires persistent execution:** `BullMQ` queues (trackpoint verification, PostGIS masking, EXIF stripping, scheduled deletion purges) need long-running workers, not short stateless request timeouts.
2. **Database connection pooling:** Managed PostgreSQL + PostGIS performs best with persistent pooled connections rather than bursty cold-start serverless connections.
3. **Predictable heavy GPS payload handling:** Long rides/hikes send compressed chunked uploads and run spatial computation better inside persistent containers.

*(Vercel/Cloudflare Pages could only host a future marketing site or web privacy policy pages — not the core API/worker stack.)*

---

## 2. Cloud Hosting Options Compared

| Option | Strengths | Weaknesses | Fit for LFT-STRAVA |
|---|---|---|---|
| **Option A: Managed Container PaaS** *(e.g., `Render` / `Railway` / `Fly.io`)* + Managed `Postgres/PostGIS` + `Redis` + `Cloudflare R2` *(Recommended for `v1.0`)* | Fastest setup, zero VPC/IAM/Terraform drudgery, native persistent `api` + `worker` containers, easy staging/prod environments, predictable early monthly spend (*verify current pricing*). | Less fine-grained network isolation / enterprise compliance knobs than raw AWS/GCP at large scale. | **Best `v1.0` launch fit** for lean team focusing on mobile & core reliability. |
| **Option B: AWS** (`ECS Fargate` + `RDS Postgres/PostGIS` + `ElastiCache Redis` + `S3`/`CloudFront` + `SES`) | Best long-term scalability, strong India (`ap-south-1` Mumbai) & global regions, mature IAM/VPC/backup/KMS tooling. | Steep initial Terraform/VPC/networking setup; higher baseline idle cost (*verify current pricing*). | **Best `Phase 2` / growth-scale target** once user volume & ops bandwidth justify it. |
| **Option C: Google Cloud** (`Cloud Run` + Worker GCE/Jobs + `Cloud SQL PostGIS` + `Memorystore` + `GCS`) | Clean container DX, strong global CDN & Maps adjacency (if Google Maps chosen). | `Cloud Run` needs careful min-instance / worker setup; `Memorystore` has higher baseline minimum (*verify current pricing*). | Viable alternative to AWS if team prefers GCP. |
| **Option D: Microsoft Azure** (`Container Apps` + `Azure Database for Postgres` + `Blob` + `Cache for Redis`) | Strong enterprise compliance & identity ecosystem. | Less common community ecosystem for indie RN/Expo startups; higher config friction. | Overweight unless existing Azure credits/relationships apply. |
| **Option E: Hybrid (`Supabase` Postgres+PostGIS host ONLY + PaaS `api`/`worker` + `R2`)** | Managed PostGIS + dashboard + backups quickly while keeping backend portable in NestJS. | Verify compute/egress tiers & ensure domain logic stays portable (avoid proprietary Auth/RLS lock-in). | **Strong pragmatic `v1.0` DB option** paired with Option A. |

### Recommended Path *(Awaiting Owner Approval — `Q-13`)*
- **`v1.0`:** **Option A (or Option E)** — containerized `api` + `worker` + managed **PostgreSQL + PostGIS** + small managed **Redis** + **S3-compatible Object Storage (`R2`/`S3`) + CDN** + **Sentry** + **Resend/Postmark**, deployed in a single region closest to launch users (verify data-residency needs, e.g., India `ap-south-1` / EU / US).
- **Portability guarantee:** Everything runs in standard Docker containers + standard Postgres/PostGIS + S3 API, so migrating from PaaS → AWS/GCP later is a clean infra move without rewriting code!

---

## 3. Environment Separation

| Environment | Purpose | Data & Isolation |
|---|---|---|
| **`dev` (Local / Preview)** | Engineer feature dev & automated testing | Local Docker Postgres/PostGIS + Redis + seeded synthetic test workouts; Expo Dev Build pointing to local/tunnel API. |
| **`staging`** | QA, real-device GPS field testing, pre-release store builds (`TestFlight` / Play Internal Testing) | Separate DB, Redis, bucket, OAuth dev apps, and Sentry environment. **Never** shares secrets or prod user GPS data! |
| **`prod`** | Live Android & iOS users | Strict least-privilege credentials, automated daily backups + PITR, restricted admin access, alerts enabled. |

---

## 4. Planned CI/CD & Release Pipeline *(Design Only — Do Not Initialize Yet)*

### 4.1 Backend & Monorepo CI (`GitHub Actions`)
- On **Pull Request:** Lint → TypeScript typecheck → Unit tests (distance, pace, splits, masking math, unit conversions, Gym volume, Swim distance) → Integration tests (auth, RBAC, `PrivacyAccessPolicy`, offline idempotency against ephemeral PostGIS container) → Security/dependency audit.
- On **Merge to `main`:** Build Docker image → Run DB migrations safely (**expand-and-contract**, never destructive without backup) → Deploy `staging` → Run smoke health checks (`/health/ready`).
- On **Release Tag:** Manual owner approval gate → Deploy `prod` rolling restart (`api` then `worker`, graceful `SIGTERM` drain) → Post-deploy synthetic check.

### 4.2 Mobile Build & Store Release (`GitHub Actions` + `EAS Build / Submit`)
- **Development Build:** Built whenever native modules/config plugins change; fast JS/TS reloads during daily dev.
- **Staging Build (`TestFlight` / Play Internal):** Automated on release candidate tag; tested on **physical Android + iOS devices** (real outdoor GPS run + screen lock + Airplane Mode sync + Gym + Swim + VoiceOver/TalkBack!).
- **Production Build:** Staged rollout (Google Play `10% → 50% → 100%`; Apple Phased Release `7-day` rollout) so any unexpected GPS/crash regression can be halted immediately.
- **OTA JS Updates (`EAS Update`):** Reserve strictly for urgent tiny JS/UI bug fixes matching the native binary fingerprint — **never** bypass native compatibility or store review rules for major features.

---

## 5. Secrets, Backups, Monitoring & Rollback Strategy

| Pillar | Architecture Standard |
|---|---|
| **Environment & Secrets** | `.env.example` committed with dummy keys only; real secrets injected via platform secret manager / GitHub encrypted environments; zero secrets in mobile JS bundles. |
| **Database Migrations** | Versioned forward-only migrations; backup snapshot immediately prior to prod migrations; separate **expand** (add nullable col) from **contract** (drop old col in later release) so app rollback doesn't crash against new schema! |
| **Monitoring & Alerting** | **Sentry** (RN mobile + Node API/worker) for crash-free rate (`≥ 99.5%` overall / `≥ 99.8%` active tracking target) + structured JSON logs + uptime checks on `/health/ready` + alerts on: `5xx` spike, queue dead-letter growth, GPS upload error rate, disk/DB saturation, failed backup. |
| **Disaster Recovery** | Automated encrypted daily Postgres backups + PITR (`7–14 days` MVP); quarterly restore drill into isolated staging DB; document RPO/RTO targets (*recommended MVP: RPO ≤ 15 min w/ PITR, RTO ≤ 2 hrs*). |
| **Rollback Strategy** | **Backend:** Redeploy previous immutable container image tag (safe because migrations follow expand-and-contract). **Mobile:** Halt staged store rollout immediately; ship hotfix patch (or safe OTA JS revert for JS-only bugs). **Feature Flags:** Server-controlled flags disable non-critical features (`Explore` curated items, `v1.1` score) instantaneously without app update. |
