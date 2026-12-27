import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { ActivitiesRepository } from '../src/database/repositories/activities.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { FirebaseIdentityService } from '../src/modules/auth/services/firebase-identity.service';

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(__dirname, '../.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('DATABASE_URL=')) {
        return trimmed.slice('DATABASE_URL='.length).trim();
      }
    }
  }
  throw new Error('DATABASE_URL must be configured in env or apps/api/.env for live DB tests.');
}

describe('Live PostgreSQL Firebase UID identity mapping integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let authRepo: AuthRepository;
  let activitiesRepo: ActivitiesRepository;
  let identityService: FirebaseIdentityService;

  beforeAll(async () => {
    const config = new ConfigService<ApiEnvConfig, true>({
      NODE_ENV: 'test',
      API_PORT: 3000,
      LOG_LEVEL: 'error',
      CORS_ORIGINS: 'http://localhost:3000',
      RATE_LIMIT_TTL_MS: 60000,
      RATE_LIMIT_LIMIT: 100,
      DATABASE_URL: loadDatabaseUrl(),
      DATABASE_POOL_MIN: 1,
      DATABASE_POOL_MAX: 6,
      DATABASE_IDLE_TIMEOUT_MS: 10000,
      DATABASE_CONNECT_TIMEOUT_MS: 5000,
      DATABASE_STATEMENT_TIMEOUT_MS: 10000,
      DATABASE_SSL: false,
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: 6379,
      FIREBASE_PROJECT_ID: 'demo-lft-strava',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      FIREBASE_CHECK_REVOKED: true,
      FIREBASE_AUTH_EMULATOR_HOST: '',
      JWT_ACCESS_SECRET: 'unused-legacy-secret-minimum-thirty-two-chars-0001',
      JWT_ISSUER: 'lft-strava-api',
      JWT_AUDIENCE: 'lft-strava-mobile',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      EMAIL_VERIFY_TTL_HOURS: 24,
      PASSWORD_RESET_TTL_MINUTES: 30,
      EMAIL_PROVIDER: 'noop',
      GOOGLE_OAUTH_CLIENT_IDS: '',
      GOOGLE_OAUTH_CLIENT_SECRET: '',
      APPLE_OAUTH_CLIENT_IDS: '',
      APPLE_OAUTH_TEAM_ID: '',
      APPLE_OAUTH_KEY_ID: '',
      APPLE_OAUTH_PRIVATE_KEY: '',
    });

    db = new DatabaseService(config, new AppLoggerService());
    await runMigrationsUp(db.getPool(), migrationsDir);
    authRepo = new AuthRepository(db);
    activitiesRepo = new ActivitiesRepository(db);
    identityService = new FirebaseIdentityService(db, authRepo);
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  it('provisions a single internal user safely under concurrent first-login requests', async () => {
    const uid = `fb-conc-${randomUUID()}`;
    const email = `fb-conc-${randomUUID()}@lft.test`;
    const token = {
      uid,
      email,
      emailVerified: true,
      displayName: 'Concurrent Runner',
      signInProvider: 'password',
      audience: 'demo-lft-strava',
      issuer: 'https://securetoken.google.com/demo-lft-strava',
    };

    const [a, b] = await Promise.all([
      identityService.resolveOrProvisionUser(token),
      identityService.resolveOrProvisionUser(token),
    ]);
    createdUserIds.push(a.user.id);

    expect(a.user.id).toBe(b.user.id);
    expect(a.user.firebase_uid).toBe(uid);
    expect(a.user.password_hash).toBeNull();
    expect(a.user.role).toBe('user');
  });

  it('refuses auto-linking an existing legacy unverified account by email (prevents takeover)', async () => {
    const email = `legacy-${randomUUID()}@lft.test`;
    const legacy = await authRepo.createEmailUser({
      email,
      passwordHash: 'legacy-nonportable-hash',
      displayName: 'Legacy User',
      username: `legacy_${randomUUID().slice(0, 8)}`,
    });
    createdUserIds.push(legacy.id);

    // Even if Firebase says verified, legacy account is unverified -> MUST reject with 409
    await expect(
      identityService.resolveOrProvisionUser({
        uid: `fb-attacker-${randomUUID()}`,
        email,
        emailVerified: true,
        displayName: 'Attacker',
        signInProvider: 'password',
        audience: 'demo-lft-strava',
        issuer: 'https://securetoken.google.com/demo-lft-strava',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks suspended / pending_deletion accounts mapped to Firebase UID', async () => {
    const uid = `fb-del-${randomUUID()}`;
    const created = await identityService.resolveOrProvisionUser({
      uid,
      email: `fb-del-${randomUUID()}@lft.test`,
      emailVerified: true,
      displayName: 'Deleting User',
      signInProvider: 'password',
      audience: 'demo-lft-strava',
      issuer: 'https://securetoken.google.com/demo-lft-strava',
    });
    createdUserIds.push(created.user.id);

    await authRepo.markAccountPendingDeletion(created.user.id);

    await expect(
      identityService.resolveOrProvisionUser({
        uid,
        email: created.user.email,
        emailVerified: true,
        displayName: 'Deleting User',
        signInProvider: 'password',
        audience: 'demo-lft-strava',
        issuer: 'https://securetoken.google.com/demo-lft-strava',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('resolves repeated auth to the same internal user, preserves activity ownership, and blocks cross-user reads', async () => {
    const uidA = `fb-owner-a-${randomUUID()}`;
    const emailA = `fb-owner-a-${randomUUID()}@lft.test`;
    const tokenA = {
      uid: uidA,
      email: emailA,
      emailVerified: true,
      displayName: 'Owner A',
      signInProvider: 'password',
      audience: 'demo-lft-strava',
      issuer: 'https://securetoken.google.com/demo-lft-strava',
    };

    const first = await identityService.resolveOrProvisionUser(tokenA);
    createdUserIds.push(first.user.id);
    expect(first.isNewUser).toBe(true);

    const activity = await activitiesRepo.createActivity({
      userId: first.user.id,
      clientActivityId: randomUUID(),
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Private Morning Run',
      startedAtUtc: '2026-12-27T05:00:00.000Z',
      endedAtUtc: '2026-12-27T05:30:00.000Z',
      elapsedSeconds: 1800,
      movingSeconds: 1750,
      distanceMeters: 5000,
      visibility: 'only_me',
    });

    // Repeated authentication maps to the exact same internal UUID & preserves activity ownership
    const second = await identityService.resolveOrProvisionUser(tokenA);
    expect(second.isNewUser).toBe(false);
    expect(second.user.id).toBe(first.user.id);
    expect(await activitiesRepo.findByIdForUser(second.user.id, activity.id)).not.toBeNull();

    // Another authenticated Firebase user CANNOT access Owner A's activity
    const userB = await identityService.resolveOrProvisionUser({
      uid: `fb-owner-b-${randomUUID()}`,
      email: `fb-owner-b-${randomUUID()}@lft.test`,
      emailVerified: true,
      displayName: 'Owner B',
      signInProvider: 'password',
      audience: 'demo-lft-strava',
      issuer: 'https://securetoken.google.com/demo-lft-strava',
    });
    createdUserIds.push(userB.user.id);

    expect(await activitiesRepo.findByIdForUser(userB.user.id, activity.id)).toBeNull();
  });
});
