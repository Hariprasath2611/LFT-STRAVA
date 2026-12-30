import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ProfilesService } from '../src/modules/profiles/profiles.service';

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
  throw new Error('DATABASE_URL must be configured for live PostgreSQL integration tests.');
}

describe('Live PostgreSQL Preferences integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let authRepo: AuthRepository;
  let profilesService: ProfilesService;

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
      GOOGLE_APPLICATION_CREDENTIALS: '',
      FIREBASE_CHECK_REVOKED: true,
      FIREBASE_AUTH_EMULATOR_HOST: '',
      JWT_ACCESS_SECRET: 'preferences-integration-test-secret-minimum-32-chars',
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

    usersRepo = new UsersRepository(db);
    authRepo = new AuthRepository(db);
    profilesService = new ProfilesService(db, usersRepo, authRepo, new AppLoggerService());
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  it('creates defaults, persists partial updates without overwriting omitted fields, and isolates users', async () => {
    const userA = await usersRepo.createUser({ email: `pref-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `pref-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const defaultsA = await profilesService.getMyPreferences(userA.id);
    expect(defaultsA).toMatchObject({
      distanceUnit: 'km',
      elevationUnit: 'm',
      gymMassUnit: 'kg',
      reduceMotion: false,
      notificationsEnabled: true,
      timezone: 'UTC',
    });
    expect(Number.isNaN(Date.parse(defaultsA.updatedAtUtc))).toBe(false);

    // Update gymMassUnit, reduceMotion, and notificationsEnabled
    const firstUpdate = await profilesService.updateMyPreferences(userA.id, {
      gymMassUnit: 'lb',
      reduceMotion: true,
      notificationsEnabled: false,
      timezone: 'Asia/Kolkata',
    });
    expect(firstUpdate).toMatchObject({
      distanceUnit: 'km',
      elevationUnit: 'm',
      gymMassUnit: 'lb',
      reduceMotion: true,
      notificationsEnabled: false,
      timezone: 'Asia/Kolkata',
    });

    // Partial update of distanceUnit preserves all previously saved values
    const secondUpdate = await profilesService.updateMyPreferences(userA.id, {
      distanceUnit: 'mi',
    });
    expect(secondUpdate).toMatchObject({
      distanceUnit: 'mi',
      elevationUnit: 'm',
      gymMassUnit: 'lb',
      reduceMotion: true,
      notificationsEnabled: false,
      timezone: 'Asia/Kolkata',
    });

    // User B remains strictly isolated at defaults
    const userBPrefs = await profilesService.getMyPreferences(userB.id);
    expect(userBPrefs).toMatchObject({
      distanceUnit: 'km',
      elevationUnit: 'm',
      gymMassUnit: 'kg',
      reduceMotion: false,
      notificationsEnabled: true,
      timezone: 'UTC',
    });
  });

  it('persists preferences on direct insert via UsersRepository.upsertPreferences', async () => {
    const user = await usersRepo.createUser({ email: `pref-c-${randomUUID()}@lft.test` });
    createdUserIds.push(user.id);

    const inserted = await usersRepo.upsertPreferences({
      userId: user.id,
      gymMassUnit: 'lb',
      reduceMotion: true,
    });
    expect(inserted.gym_mass_unit).toBe('lb');
    expect(inserted.reduce_motion).toBe(true);
    expect(inserted.distance_unit).toBe('km');
    expect(inserted.notifications_enabled).toBe(true);
  });
});
