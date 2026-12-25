# LFT-STRAVA — Security, Authentication & Privacy Architecture

> **Status:** **Proposed Architecture — Awaiting Owner Approval.**  
> **Authoritative Constraints:** Email + Google + Apple OAuth (`CONF-10`) · 4 IAM roles + non-privileged `new`/`mid`/`pro` tiers (`REC-04`) · Server-side route masking `200 m / 500 m / 1 km`, default `500 m` (`CONF-13`) · In-app account deletion (`v1.0`) · Fair anti-cheat (`CONF-07`).

---

## 1. Authentication Flows (`CONF-10`)

### 1.1 Supported Methods (Parity Across Login & Signup)
1. **Email + Password:**
   - Passwords hashed server-side using **Argon2id** (preferred) or bcrypt with strong cost factor.
   - Generic login error (*"Invalid email or password"*) prevents account enumeration.
   - **Soft email verification (`Q-04`):** allow personal/offline recording immediately; require verified email before posting publicly, following, or entering public leaderboards.
2. **Google OAuth (`Continue with Google`):**
   - Native SDK obtains Google ID token → backend verifies signature, issuer, audience, and expiry via Google JWKS → matches `auth_identities(google, sub)` or links safely (see 1.2).
3. **Apple OAuth (`Continue with Apple` — Mandatory on iOS for Parity):**
   - Native Apple Authentication obtains identity token (+ nonce!) → backend verifies via Apple JWKS → handles Apple private relay emails seamlessly.
4. **Password Recovery & Change:**
   - `Forgot password` sends single-use, time-limited (e.g., `30 min`), hashed reset token via email; neutral confirmation response always returned.
   - Successful password reset or change **revokes all existing refresh sessions**.

### 1.2 OAuth Account Linking Safety
- If an OAuth login returns an email that already belongs to an existing password account, **do not silently auto-merge** unless the email is verified on both sides (or prompt the user to confirm ownership by signing in with their password once).

---

## 2. Session, Token & Device Storage Strategy

| Token / Artifact | Lifetime *(Recommended)* | Storage Location | Security Rule |
|---|---|---|---|
| **Access Token (JWT)** | Short-lived (`15 min`) | Memory + OS Secure Storage (`Keychain`/`Keystore`) | Signed (`ES256`/`RS256` or strong secret); carries `sub`, `role`, `sid`, `exp`. Never includes email/GPS/sensitive PII. |
| **Refresh Token** | Rotating (`30 days` rolling, hashed in DB) | OS Secure Storage (`Keychain`/`Keystore`) | **One-time rotation on every use**; replay of a rotated token revokes the entire session family (detects token theft!). |
| **Device ID / Push Token (`v1.1`)** | App install lifecycle | Secure Storage / Prefs | Unbound from user on `Log out` or `Delete Account` so shared devices never leak notifications. |

- **Offline Auth Expiry:** If access/refresh tokens expire while offline, mobile **preserves all local workouts and `sync_queue` items intact**, pauses uploads, and prompts re-authentication upon reconnect.

---

## 3. Authorization Boundaries (4 IAM Roles + Relationship Policy)

### 3.1 Role-Based Access Control (RBAC)
Strictly **4 IAM roles** (`REC-04` refined):
- **`guest`** — Unauthenticated; only auth endpoints, health checks, and public legal docs.
- **`user`** — Authenticated account; owns personal resources (`experience_level`: `new` | `mid` | `pro` has **zero** privilege effect!).
- **`moderator`** — Scoped internal access to report queue & soft-flagged anomaly queue; **cannot** view unmasked private coordinates, **cannot** adjudicate own content, **cannot** delete accounts.
- **`admin`** — Internal operator for challenges, badges, suspensions, appeals, account-deletion fulfillment, and audit logs. Any privileged data inspection requires explicit audit-logged justification.

### 3.2 Centralized Resource / Relationship Policy (`PrivacyAccessPolicy`)
Every read endpoint returning user data invokes **one shared server-side policy** checking, in order:
1. Is `viewer_id === owner_id`? → Full access (including **unmasked** own route).
2. Does a `user_blocks` record exist in **either direction**? → **DENY (`404`)**.
3. Is target activity `deleted_at_utc IS NOT NULL` or `Only me`? → **DENY (`404`)**.
4. Is target activity `Followers only`? → Require `follows(status = 'accepted')`.
5. Is target user's `public_profile = false` for profile browse? → Hide activity list unless accepted follower.
6. **Route Projection:** If `viewer_id !== owner_id` AND `hide_route_start_end = true` → return **ONLY `masked_encoded_polyline`** (or `null` if entire route falls inside `200 m / 500 m / 1 km` zone!). Never return `raw_geom` or `raw_encoded_polyline`!

---

## 4. Account Deletion Flow (`v1.0` Store Compliance)

1. User navigates to `Settings → Account → Delete account`.
2. Re-authenticate (password or fresh OAuth token) to prevent hijacked deletion.
3. Clear confirmation explaining permanent removal & unsynced-local-workout impact.
4. Backend immediately: marks user `pending_deletion`, revokes **all** refresh sessions, unbinds push tokens, hides profile/activities/comments from all users, schedules permanent purge job (`deletion_requests`, window pending legal check `Q-10`).
5. Purge worker deletes database rows, raw GPS chunks, object-storage avatars/exports, and records non-PII completion tombstone in `audit_logs`.

---

## 5. API Security, Encryption, Secrets & Logging

| Control | Design Standard |
|---|---|
| **Transport Encryption** | HTTPS / `TLS 1.2+` enforced end-to-end; HSTS enabled; reject plaintext HTTP. |
| **Encryption at Rest** | Managed AES-256 disk encryption on PostgreSQL, Redis, backups, and Object Storage. |
| **Input Validation** | Strict schema validation (allow-list DTOs, max string/array/payload lengths, reject unknown fields) on every endpoint. |
| **Rate Limiting** | Redis-backed sliding-window limits: strict on `/auth/login`, `/auth/forgot-password`, `/auth/register`, `/comments`, `/reports`, and `/search` (prevent credential stuffing & spam). |
| **Image / Upload Safety** | Signed direct-to-bucket uploads with size/MIME allow-lists; worker validates magic bytes, re-encodes image, and **strips EXIF/GPS metadata** before publishing! |
| **Secret Management** | Zero secrets in Git, mobile bundles, or client logs; inject via cloud secret manager / CI encrypted secrets; rotate JWT signing keys & OAuth credentials periodically. |
| **Mobile App Secrets** | Remember: mobile bundles are public! Never embed DB passwords, server API keys, or private bucket secrets in React Native (restrict any public Map SDK client token by bundle ID/package name!). |
| **CORS & Security Headers** | Strict API headers (`X-Content-Type-Options`, `Cache-Control: no-store` on auth & unmasked owner route responses!). |
| **Audit Logging** | Append-only `audit_logs` capturing actor, role, action, target ID, timestamp, reason (for mod/admin actions, role changes, bans, account deletions). **Never log passwords, tokens, or raw home coordinates!** |
