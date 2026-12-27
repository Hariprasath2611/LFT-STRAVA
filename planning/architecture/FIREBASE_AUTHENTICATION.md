# LFT-STRAVA — Firebase Authentication & Identity Architecture (Milestone 09)

> **Status:** Code migration complete on `main` (Firebase JavaScript SDK `13.5.1` on mobile, Firebase Admin SDK `14.7.0` on NestJS API, PostgreSQL migration `006_firebase_uid_mapping`).  
> **CRITICAL:** Live authentication against Firebase Console requires configuring your project's Web App keys (`EXPO_PUBLIC_FIREBASE_*`) and backend service-account credentials. **Do NOT follow Firebase Console's generic native Android Gradle instructions.**

---

## 1. Approved Identity Architecture

| Layer | Technology | Role |
|---|---|---|
| **Mobile Auth** | **Firebase JavaScript SDK (`firebase@13.5.1`)** | Email/password, password reset, email verification, OAuth credential sign-in, persistent state (`expo-sqlite/kv-store`), short-lived ID tokens. **Expo Go compatible.** |
| **Backend Verification** | **Firebase Admin SDK (`firebase-admin@14.7.0`)** | Singleton ID-token verification (signature, issuer, audience, expiry, revocation check via `FIREBASE_CHECK_REVOKED=true`). |
| **Identity Mapping** | **PostgreSQL `users.firebase_uid`** (migration `006`) | Maps verified Firebase UID → stable internal `users.id` UUID. Profiles, goals, activities, and all relationships keep internal UUID FKs. |
| **Offline Activity Data** | **SQLite (`expo-sqlite`)** | Unchanged. No Firestore, no Firebase Realtime Database. |

---

## 2. Android Package & Expo Go Compatibility

- **Verified `expo.android.package`:** `com.luminaryforgetech.lftstrava` ([app.config.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/app.config.ts))
- **Verified `expo.ios.bundleIdentifier`:** `com.luminaryforgetech.lftstrava`
- **Why NO native Gradle setup:** Because we use the **Firebase JavaScript SDK** (not `@react-native-firebase/*`):
  - Do **NOT** add `com.google.gms.google-services` Gradle plugin.
  - Do **NOT** add Firebase Android BoM dependencies.
  - Do **NOT** manually edit `android/build.gradle` or `android/app/build.gradle`.
  - `google-services.json` is **NOT** required for Firebase JavaScript SDK authentication.
- **Expo Go status:** Supported for email/password auth, password reset, verification, and session persistence via `expo-sqlite/kv-store`. *(Note: background GPS tracking still requires a custom Expo development build.)*

---

## 3. Firebase Console Setup (Manual Steps Still Required)

1. **Register a Web App** (required for the JS SDK):
   - Firebase Console → Project Settings → Your apps → **Add app → Web (`</>`)**.
   - Copy the config values into `apps/mobile/.env`:
     ```env
     EXPO_PUBLIC_FIREBASE_API_KEY=...
     EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=...
     EXPO_PUBLIC_FIREBASE_PROJECT_ID=...
     EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=...
     EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
     EXPO_PUBLIC_FIREBASE_APP_ID=...
     ```
2. **Android App Registration** (already in progress):
   - Package name: `com.luminaryforgetech.lftstrava`
   - App nickname: `LFT-STRAVA Android`
   - Skip the generic Gradle / BoM wizard steps.
3. **Enable Authentication Providers** (Authentication → Sign-in method):
   - **Email/Password:** Enable.
   - **Google:** Enable and configure OAuth client IDs + Authorized Domains + Expo redirect URIs when ready for live Google Sign-In. *(Currently isolated as an unconfigured adapter in [firebaseOAuthAdapters.ts](file:///d:/WORK/LFT-STRAVA/apps/mobile/src/services/auth/firebaseOAuthAdapters.ts).)*
   - **Apple:** Enable and configure Apple Developer Services ID + redirect URL when ready for live Apple Sign-In. *(Currently isolated as an unconfigured adapter.)*
4. **Backend Service Account (Server-Side Only — NEVER commit or put in `apps/mobile`):**
   - Firebase Console → Project Settings → Service accounts → Generate new private key.
   - Configure `apps/api/.env` using one of:
     - `GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json` (recommended locally), **or**
     - `FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'`, **or**
     - `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` (local emulator).
   - Set `FIREBASE_PROJECT_ID=<your-project-id>` and `FIREBASE_CHECK_REVOKED=true`.

---

## 4. Existing Account Migration & Retired Custom Auth

- **Local DB state at migration:** Zero production users (`1` local dev user: `testrunner@lftstrava.local`, `email_verified_at: NULL`).
- **Safety policy:** Legacy custom password hashes are **never** transferred to Firebase and **never** auto-linked by unverified email. Existing users remain untouched (`firebase_uid IS NULL`) and must re-verify or re-register through Firebase Authentication.
- **Retired endpoints (`410 Gone`):** `POST /auth/register`, `/auth/login`, `/auth/oauth`, `/auth/refresh`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/change-password`.
- **Active endpoints (Firebase Bearer ID Token):**
  - `GET /api/v1/auth/providers` (public)
  - `GET /api/v1/auth/me`
  - `POST /api/v1/auth/sync-profile`
  - `POST /api/v1/auth/logout` / `POST /api/v1/auth/logout-all`
  - `DELETE /api/v1/auth/account`

---

## 5. Emulator & Release Testing

- **Local Emulator:** Run Firebase Auth Emulator on `127.0.0.1:9099`, set `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` on API and `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://10.0.2.2:9099` (Android Emulator) or LAN IP on mobile.
- **Release:** Configure `FIREBASE_PROJECT_ID` + ADC / IAM workload identity in cloud runtime; set `EXPO_PUBLIC_FIREBASE_*` via EAS environment secrets; never commit `.env` or service-account JSON files.

---

## 6. Retained Legacy Files (Intentionally Not Deleted)

`apps/api/src/modules/auth/services/{password-hasher,token,oauth-verifier,email-sender}.service.ts` and `auth.service.ts` remain temporarily on disk only so historical Milestone 03 unit/integration reference tests stay reproducible while **zero active controllers or guards wire them**. Mobile `authStorage.ts` and `oauth/oauthAdapters.ts` are no longer imported anywhere in active code.
