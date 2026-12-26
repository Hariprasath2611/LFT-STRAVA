# LFT-STRAVA — Authentication & Identity Implementation Reference (Milestone 03)

> **Status:** Implemented in Milestone 03 (Email auth, session rotation/revocation, RBAC guards, mobile auth foundation, and isolated OAuth provider adapters).  
> **OAuth Live Verification Notice:** Google and Apple OAuth developer-console credentials are **not** configured in this repository. Server-side JWT verification and account-linking safety are verified with unit tests (ephemeral RSA-2048 JWKS) and live PostgreSQL integration tests (mocked verifier). End-to-end provider sign-in requires configuring real credentials and testing on a custom Expo development build.

---

## 1. Architecture Summary

```
apps/mobile (Expo CNG / SecureStore)
  ├── AuthContext (cold-start restore, loading/error/auth states)
  ├── AuthApiClient (single-flight refresh lock on 401, offline preservation)
  └── oauthAdapters.ts (isolated Google/Apple native SDK boundary)
            │ HTTPS / Bearer JWT (15 min) + Rotating Refresh Token (30 d)
            ▼
apps/api/src/modules/auth
  ├── AuthController (/api/v1/auth/*, @Throttle limits, Cache-Control: no-store)
  ├── JwtAuthGuard (verifies HS256 JWT + active DB session + active user status)
  ├── RolesGuard (user | moderator | admin — guest unauthenticated)
  ├── OwnershipGuard (assertOwnershipOrAdmin helper + @RequireOwnership)
  ├── AuthService (email auth, OAuth linking safety, refresh rotation & reuse detection)
  ├── AuthRepository (parameterized SQL over users, auth_identities, refresh_sessions, auth_action_tokens)
  ├── ScryptPasswordHasher (node:crypto RFC 7914 scrypt behind PasswordHasher interface — ADR-014)
  ├── TokenService (HS256 JWT + 256-bit opaque tokens + SHA-256 hashing)
  ├── RemoteOAuthVerifier (Google & Apple JWKS RS256/ES256, iss/aud/exp/nonce + PKCE exchange)
  └── DefaultEmailSenderAdapter (provider-independent EmailSenderAdapter)
```

---

## 2. Database Schema Added (`004_auth_sessions_and_tokens`)

Milestone 02 migrations (`001`–`003`) are unchanged. Migration `004` adds:

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `refresh_sessions` | Tracks rotating refresh token families, device metadata, expiry, and revocation. | `token_hash UNIQUE`, `family_id`, `replaced_by_session_id` self-FK, `CHECK (expires_at_utc > created_at)`, partial index on active sessions per user, index on `family_id` & `expires_at_utc`. |
| `auth_action_tokens` | Single-use hashed tokens for email verification and password reset. | `purpose CHECK ('email_verification', 'password_reset')`, `token_hash UNIQUE`, `consumed_at_utc`, `CHECK (expires_at_utc > created_at)`, partial index on unconsumed tokens. |

---

## 3. API Endpoint Reference (`/api/v1/auth`)

All auth responses set `Cache-Control: no-store`. Global `ValidationPipe` enforces `whitelist: true` and `forbidNonWhitelisted: true`, preventing self-assignment of privileged fields such as `role`.

| Method | Path | Auth | Rate Limit | Behavior |
|---|---|---|---|---|
| `GET` | `/auth/providers` | Public | Default | Returns `{ googleConfigured, appleConfigured }`. |
| `POST` | `/auth/register` | Public | 5 / min | Creates `user` + profile + prefs + default privacy (`500 m`, `followers_only`), issues verification token, returns `201 AuthSessionResponse`. Rejects duplicate email with `409`. |
| `POST` | `/auth/login` | Public | 10 / min | Verifies scrypt hash (constant-time dummy check on missing/OAuth-only accounts). Rejects invalid creds with generic `401`. Rejects `suspended`/`pending_deletion` with `403` only after valid password. |
| `POST` | `/auth/oauth` | Public | 10 / min | Verifies Google/Apple ID token (or Google PKCE `authorizationCode`). Rejects unconfigured providers with `503`. Enforces safe account linking. |
| `POST` | `/auth/refresh` | Public | 20 / min | Atomically rotates refresh token within `family_id`. Replaying a rotated token revokes the entire `family_id` (`token_reuse_detected`) and commits the revocation before returning `401`. |
| `POST` | `/auth/verify-email` | Public | 10 / min | Atomically consumes hashed single-use verification token and sets `email_verified_at`. |
| `POST` | `/auth/resend-verification` | Public | 3 / min | Anti-enumeration generic message; invalidates prior unconsumed verification tokens when user exists & is unverified. |
| `POST` | `/auth/resend-verification/me` | Bearer | 3 / min | Same flow scoped to authenticated user. |
| `POST` | `/auth/forgot-password` | Public | 3 / min | Anti-enumeration generic message; sends short-lived single-use reset token when user exists & is active. |
| `POST` | `/auth/reset-password` | Public | 5 / min | Consumes reset token, updates password hash, revokes **all** refresh sessions. |
| `POST` | `/auth/change-password` | Bearer | 5 / min | Verifies current password, rejects reuse of same password, updates hash, revokes **all** refresh sessions. |
| `GET` | `/auth/me` | Bearer | Default | Returns `AuthUserSummary`. |
| `POST` | `/auth/logout` | Bearer | Default | Revokes current session (`reason = 'logout'`). |
| `POST` | `/auth/logout-all` | Bearer | Default | Revokes all active sessions for the user (`reason = 'logout_all'`). |
| `GET` | `/auth/sessions` | Bearer | Default | Lists active sessions for the user with `isCurrent`. |
| `DELETE` | `/auth/sessions/:sessionId` | Bearer | Default | Revokes a specific session owned by the user (`404` otherwise). |
| `POST` | `/auth/admin/cleanup-sessions` | Bearer (`admin`) | Default | Deletes expired/revoked sessions and action tokens past retention (`7 days`). |

---

## 4. Token Lifecycle & Session Security

- **Access Token (JWT, HS256):** Default TTL `900 s` (`15 min`). Claims: `sub`, `role`, `sid`, `iss`, `aud`, `iat`, `exp`, `jti`. Zero email, GPS, or sensitive PII inside JWT payload. `JwtAuthGuard` also verifies that session `sid` is unrevoked and user status is `active`, so logout / logout-all / reuse detection revoke access immediately.
- **Refresh Token (Opaque 256-bit):** Stored only as SHA-256 hex hash in `refresh_sessions.token_hash`. Default TTL `30 days`. One-time rotation on every refresh call; old row records `replaced_by_session_id` and `revoked_reason = 'rotated'`.
- **Reuse Detection:** Replaying a rotated refresh token triggers `revokeSessionFamily(family_id, 'token_reuse_detected')` inside a committed transaction before rejecting with `401`.
- **Password Policy:** Minimum `10` characters, maximum `128`, requiring uppercase, lowercase, and digit.
- **Log Redaction:** `AppLoggerService` redacts `password`, `newPassword`, `currentPassword`, `passwordHash`, `accessToken`, `refreshToken`, `idToken`, `resetToken`, `verificationToken`, `tokenHash`, `authorization`, `authorizationCode`, `codeVerifier`, `nonce`, `secret`, `clientSecret`, `privateKey`, and `cookie`.

---

## 5. OAuth Account Linking Safety

When `/auth/oauth` resolves a verified identity `(provider, sub)`:
1. Existing `auth_identities(provider, sub)` → signs into that account (after verifying `status = 'active'`).
2. New identity whose email matches an existing `users` row:
   - Auto-links **only** if `claims.emailVerified === true` **AND** `existingUser.email_verified_at !== null` **AND** `!claims.isPrivateRelayEmail`.
   - Otherwise rejects with `409 Conflict` to prevent account takeover via unverified email collision.
3. New identity with no matching user → creates `users` (`password_hash = NULL`), `auth_identities`, `user_profiles`, `user_preferences`, and `privacy_settings` inside one transaction. Apple private relay emails (`@privaterelay.appleid.com`) are stored as-is and flagged `isPrivateRelayEmail: true`.

---

## 6. Developer-Console Configuration Checklist (External — Not Yet Provisioned)

### Google OAuth
1. Create a Google Cloud Console project and configure the OAuth consent screen.
2. Create OAuth 2.0 Client IDs for:
   - **Android** (package name + debug/release SHA-1 fingerprints).
   - **iOS** (bundle ID; configure reversed client ID URL scheme in Expo CNG config).
   - **Web** (used for server `audience` validation and optional PKCE code exchange).
3. Populate `GOOGLE_OAUTH_CLIENT_IDS` (comma-separated Web/iOS/Android IDs) and, if exchanging authorization codes on the backend, `GOOGLE_OAUTH_CLIENT_SECRET`.
4. Populate `apps/mobile/.env` with `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID`.
5. Install the native Google Sign-In SDK and replace `unconfiguredGoogleOAuthAdapter` in `apps/mobile/src/features/auth/oauth/oauthAdapters.ts`. Build with `expo run:android` / EAS dev build (not Expo Go).

### Apple OAuth (Sign in with Apple)
1. Enable **Sign in with Apple** capability on your Apple Developer App ID / Bundle ID.
2. Create a Services ID (if performing web/code exchange) and a `.p8` Sign in with Apple key.
3. Configure verified email relay domains in Apple Developer Portal if sending transactional emails to `@privaterelay.appleid.com`.
4. Populate `APPLE_OAUTH_CLIENT_IDS` (Bundle ID / Service ID comma-separated) and, if exchanging auth codes server-side, `APPLE_OAUTH_TEAM_ID`, `APPLE_OAUTH_KEY_ID`, and `APPLE_OAUTH_PRIVATE_KEY`.
5. Install `expo-apple-authentication` with an Expo config plugin on macOS/EAS dev build and replace `unconfiguredAppleOAuthAdapter`. Pass a raw random nonce to the server alongside Apple's identity token (server accepts both raw and SHA-256 hex nonce).

---

## 7. Environment Variables Reference

### `apps/api/.env`
- `JWT_ACCESS_SECRET` — Required unique secret (`>= 32` chars) in `staging`/`production`. Default dev fallback is rejected in `staging`/`production`.
- `JWT_ISSUER` (default `lft-strava-api`), `JWT_AUDIENCE` (default `lft-strava-mobile`).
- `JWT_ACCESS_TTL_SECONDS` (default `900`, bounds `60–3600`).
- `REFRESH_TOKEN_TTL_DAYS` (default `30`, bounds `1–90`).
- `EMAIL_VERIFY_TTL_HOURS` (default `24`, bounds `1–168`).
- `PASSWORD_RESET_TTL_MINUTES` (default `30`, bounds `5–120`).
- `EMAIL_PROVIDER` (`console` | `noop`). Production transactional email provider (Resend / Postmark / SES) plugs into `EMAIL_SENDER_ADAPTER`.
- `GOOGLE_OAUTH_CLIENT_IDS`, `GOOGLE_OAUTH_CLIENT_SECRET`.
- `APPLE_OAUTH_CLIENT_IDS`, `APPLE_OAUTH_TEAM_ID`, `APPLE_OAUTH_KEY_ID`, `APPLE_OAUTH_PRIVATE_KEY`.

### `apps/mobile/.env`
- `EXPO_PUBLIC_API_BASE_URL` (Android emulator: `http://10.0.2.2:3000/api/v1`).
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.

---

## 8. Mobile Integration Notes

- Tokens are persisted exclusively in OS hardware-backed storage via `expo-secure-store` (`lft_strava.auth.*`).
- `AuthApiClient` serializes concurrent `401` refreshes through a **single-flight promise** so parallel requests never replay a rotated refresh token.
- Offline/network failures (`status === 0`) preserve stored tokens so offline recording and queued sync items are never discarded.
- Minimal foundation screens (`LoginScreen`, `RegisterScreen`, `ForgotPasswordScreen`) use `#080B09` / `#39E66B` design tokens without redesigning the approved mockups.
- **Expo Go warning:** Do not treat Expo Go as verification of native OAuth or production Keychain/Keystore behavior; use `expo-dev-client` development builds.

---

## 9. Local Verification Commands

```powershell
# 1. Start local PostgreSQL/PostGIS (port 5433) and Redis (port 6379)
pnpm infra:up

# 2. Build and apply migrations (includes 004_auth_sessions_and_tokens)
pnpm build
pnpm db:migrate
pnpm db:status

# 3. Run typecheck, lint, unit tests, and live PostgreSQL integration tests
pnpm typecheck
pnpm lint
pnpm test
pnpm test:db
```
