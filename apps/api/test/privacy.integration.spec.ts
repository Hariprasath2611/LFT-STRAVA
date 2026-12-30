import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { runMigrationsUp } from '../src/database/migrator';
import { ActivitiesRepository } from '../src/database/repositories/activities.repository';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { AppLoggerService } from '../src/logger/app-logger.service';
import { PrivacyAccessPolicy } from '../src/modules/privacy/privacy-access.policy';
import { PrivacyService } from '../src/modules/privacy/privacy.service';
import { RouteMaskingService } from '../src/modules/privacy/route-masking.service';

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

/**
 * Generates an east-west LineStringZ along the equator (lat = 0) starting at lng = 0
 * with exact target geodesic length in meters (~111319.49 m per degree at equator).
 */
function buildEquatorialLineWkt(lengthMeters: number, pointCount = 31): string {
  const degreesPerMeter = 1 / 111319.49079327357;
  const totalDeg = lengthMeters * degreesPerMeter;
  const coords: string[] = [];
  for (let i = 0; i < pointCount; i += 1) {
    const frac = i / (pointCount - 1);
    const lng = (frac * totalDeg).toFixed(7);
    coords.push(`${lng} 0 10`);
  }
  return `SRID=4326;LINESTRING Z (${coords.join(', ')})`;
}

describe('Live PostgreSQL + PostGIS Privacy & Route Masking integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  const createdUserIds: string[] = [];

  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let activitiesRepo: ActivitiesRepository;
  let maskingService: RouteMaskingService;
  let privacyService: PrivacyService;
  let accessPolicy: PrivacyAccessPolicy;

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
      JWT_ACCESS_SECRET: 'privacy-integration-test-secret-minimum-32-chars',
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
    activitiesRepo = new ActivitiesRepository(db);
    maskingService = new RouteMaskingService(db, new AppLoggerService());
    privacyService = new PrivacyService(db, usersRepo, maskingService, new AppLoggerService());
    accessPolicy = new PrivacyAccessPolicy(db);
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    await db.close();
  });

  async function measureMaskedLength(activityId: string): Promise<{
    rawLength: number | null;
    maskedLength: number | null;
    maskedSrid: number | null;
    radiusApplied: number | null;
  }> {
    const res = await db.query<{
      raw_len: number | null;
      masked_len: number | null;
      masked_srid: number | null;
      mask_radius_applied_m: number | null;
    }>(
      `SELECT
         CASE WHEN raw_geom IS NOT NULL THEN ST_Length(raw_geom::geography) ELSE NULL END AS raw_len,
         CASE WHEN masked_geom IS NOT NULL THEN ST_Length(masked_geom::geography) ELSE NULL END AS masked_len,
         CASE WHEN masked_geom IS NOT NULL THEN ST_SRID(masked_geom) ELSE NULL END AS masked_srid,
         mask_radius_applied_m
       FROM activity_routes
       WHERE activity_id = $1`,
      [activityId],
    );
    const row = res.rows[0];
    return {
      rawLength: row?.raw_len === null || row?.raw_len === undefined ? null : Number(row.raw_len),
      maskedLength:
        row?.masked_len === null || row?.masked_len === undefined ? null : Number(row.masked_len),
      maskedSrid:
        row?.masked_srid === null || row?.masked_srid === undefined
          ? null
          : Number(row.masked_srid),
      radiusApplied: row?.mask_radius_applied_m ?? null,
    };
  }

  it('persists defaults, partial updates, and isolates privacy settings across users', async () => {
    const userA = await usersRepo.createUser({ email: `priv-a-${randomUUID()}@lft.test` });
    const userB = await usersRepo.createUser({ email: `priv-b-${randomUUID()}@lft.test` });
    createdUserIds.push(userA.id, userB.id);

    const defaultsA = await privacyService.getMyPrivacySettings(userA.id);
    expect(defaultsA).toMatchObject({
      defaultVisibility: 'followers_only',
      hideRouteStartEnd: true,
      maskRadiusM: 500,
      showOnLeaderboards: true,
      publicProfile: false,
    });

    await privacyService.updateMyPrivacySettings(userA.id, {
      defaultVisibility: 'everyone',
      maskRadiusM: 1000,
      publicProfile: true,
    });

    // Partial update preserves previously saved values
    const updatedA = await privacyService.updateMyPrivacySettings(userA.id, {
      showOnLeaderboards: false,
    });
    expect(updatedA).toMatchObject({
      defaultVisibility: 'everyone',
      hideRouteStartEnd: true,
      maskRadiusM: 1000,
      showOnLeaderboards: false,
      publicProfile: true,
    });

    // Concurrent partial updates succeed cleanly without corrupting state
    const concurrent = await Promise.all([
      privacyService.updateMyPrivacySettings(userA.id, { maskRadiusM: 200 }),
      privacyService.updateMyPrivacySettings(userA.id, { showOnLeaderboards: true }),
    ]);
    expect(concurrent).toHaveLength(2);
    const afterConcurrent = await privacyService.getMyPrivacySettings(userA.id);
    expect(afterConcurrent.maskRadiusM).toBe(200);
    expect(afterConcurrent.showOnLeaderboards).toBe(true);

    // User B stays strictly at defaults
    const userBPrivacy = await privacyService.getMyPrivacySettings(userB.id);
    expect(userBPrivacy).toMatchObject({
      defaultVisibility: 'followers_only',
      hideRouteStartEnd: true,
      maskRadiusM: 500,
      showOnLeaderboards: true,
      publicProfile: false,
    });
  });

  it('masks routes via PostGIS at 200 m, 500 m, and 1 km while preserving raw_geom and suppressing short routes', async () => {
    const owner = await usersRepo.createUser({ email: `mask-owner-${randomUUID()}@lft.test` });
    const viewer = await usersRepo.createUser({ email: `mask-viewer-${randomUUID()}@lft.test` });
    createdUserIds.push(owner.id, viewer.id);

    const longRun = await activitiesRepo.createActivity({
      userId: owner.id,
      clientActivityId: randomUUID(),
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Long 3km run',
      startedAtUtc: '2026-12-30T06:00:00.000Z',
      endedAtUtc: '2026-12-30T06:18:00.000Z',
      elapsedSeconds: 1080,
      movingSeconds: 1080,
      distanceMeters: 3000,
      visibility: 'everyone',
    });

    const shortRun = await activitiesRepo.createActivity({
      userId: owner.id,
      clientActivityId: randomUUID(),
      sportType: 'walking',
      engineType: 'outdoor_gps',
      title: 'Short 800m walk',
      startedAtUtc: '2026-12-30T07:00:00.000Z',
      endedAtUtc: '2026-12-30T07:10:00.000Z',
      elapsedSeconds: 600,
      movingSeconds: 600,
      distanceMeters: 800,
      visibility: 'everyone',
    });

    await activitiesRepo.saveRouteGeometryWkt(longRun.id, buildEquatorialLineWkt(3000), null, null);
    await activitiesRepo.saveRouteGeometryWkt(shortRun.id, buildEquatorialLineWkt(800, 11), null, null);

    // 1. Missing privacy_settings row -> fail-closed default (500 m, hideRouteStartEnd = true)
    const ownerBefore = await accessPolicy.getAuthorizedActivityRoute(owner.id, longRun.id);
    expect(ownerBefore.isOwner).toBe(true);
    expect(ownerBefore.isMasked).toBe(false);
    expect(ownerBefore.geometry).not.toBeNull();
    expect(ownerBefore.boundingBox).not.toBeNull();

    const viewerUncomputed = await accessPolicy.getAuthorizedActivityRoute(viewer.id, longRun.id);
    expect(viewerUncomputed.isOwner).toBe(false);
    expect(viewerUncomputed.isMasked).toBe(true);
    expect(viewerUncomputed.maskRadiusAppliedM).toBe(500);
    // Fail-closed: raw_geom never leaks even before masked_geom is populated
    expect(viewerUncomputed.geometry).toBeNull();
    expect(viewerUncomputed.boundingBox).toBeNull();
    expect(viewerUncomputed.routeSuppressed).toBe(true);

    // 2. Apply 200 m retroactively via PATCH privacy/me
    await privacyService.updateMyPrivacySettings(owner.id, {
      hideRouteStartEnd: true,
      maskRadiusM: 200,
    });
    const m200Long = await measureMaskedLength(longRun.id);
    expect(m200Long.rawLength).toBeCloseTo(3000, 0);
    expect(m200Long.maskedLength).toBeCloseTo(2600, 0);
    expect(m200Long.maskedSrid).toBe(4326);
    expect(m200Long.radiusApplied).toBe(200);

    const m200Short = await measureMaskedLength(shortRun.id);
    expect(m200Short.rawLength).toBeCloseTo(800, 0);
    expect(m200Short.maskedLength).toBeCloseTo(400, 0); // 800 > 2*200 -> 400 m visible

    // 3. Apply 500 m retroactively: 3000 -> 2000; 800 <= 2*500 -> SUPPRESSED (NULL)
    await privacyService.updateMyPrivacySettings(owner.id, { maskRadiusM: 500 });
    const m500Long = await measureMaskedLength(longRun.id);
    expect(m500Long.rawLength).toBeCloseTo(3000, 0);
    expect(m500Long.maskedLength).toBeCloseTo(2000, 0);
    expect(m500Long.radiusApplied).toBe(500);

    const m500Short = await measureMaskedLength(shortRun.id);
    expect(m500Short.rawLength).toBeCloseTo(800, 0);
    expect(m500Short.maskedLength).toBeNull();
    expect(m500Short.radiusApplied).toBe(500);

    const viewerShort = await accessPolicy.getAuthorizedActivityRoute(viewer.id, shortRun.id);
    expect(viewerShort.isMasked).toBe(true);
    expect(viewerShort.routeSuppressed).toBe(true);
    expect(viewerShort.geometry).toBeNull();
    expect(viewerShort.boundingBox).toBeNull();

    // Bounding box non-leakage: non-owner bbox strictly inside owner's raw bbox
    const viewerLong = await accessPolicy.getAuthorizedActivityRoute(viewer.id, longRun.id);
    expect(viewerLong.isMasked).toBe(true);
    expect(viewerLong.srid).toBe(4326);
    expect(viewerLong.geometry).not.toBeNull();
    expect(viewerLong.boundingBox).not.toBeNull();
    expect(viewerLong.boundingBox![0]).toBeGreaterThan(ownerBefore.boundingBox![0]);
    expect(viewerLong.boundingBox![2]).toBeLessThan(ownerBefore.boundingBox![2]);

    // 4. Apply 1 km (1000 m) retroactively: 3000 -> 1000; raw_geom still 3000!
    await privacyService.updateMyPrivacySettings(owner.id, { maskRadiusM: 1000 });
    const m1000Long = await measureMaskedLength(longRun.id);
    expect(m1000Long.rawLength).toBeCloseTo(3000, 0);
    expect(m1000Long.maskedLength).toBeCloseTo(1000, 0);
    expect(m1000Long.maskedSrid).toBe(4326);
    expect(m1000Long.radiusApplied).toBe(1000);

    // 5. Disabling hideRouteStartEnd clears masked_geom and allows authorized viewer full geometry
    await privacyService.updateMyPrivacySettings(owner.id, { hideRouteStartEnd: false });
    const unmaskedDb = await measureMaskedLength(longRun.id);
    expect(unmaskedDb.rawLength).toBeCloseTo(3000, 0);
    expect(unmaskedDb.maskedLength).toBeNull();

    const viewerUnmasked = await accessPolicy.getAuthorizedActivityRoute(viewer.id, longRun.id);
    expect(viewerUnmasked.isOwner).toBe(false);
    expect(viewerUnmasked.isMasked).toBe(false);
    expect(viewerUnmasked.boundingBox![0]).toBeCloseTo(ownerBefore.boundingBox![0], 5);
  });

  it('enforces only_me, followers_only (pending vs accepted), and user_blocks with uniform 404', async () => {
    const owner = await usersRepo.createUser({ email: `acl-owner-${randomUUID()}@lft.test` });
    const follower = await usersRepo.createUser({ email: `acl-follower-${randomUUID()}@lft.test` });
    const stranger = await usersRepo.createUser({ email: `acl-stranger-${randomUUID()}@lft.test` });
    const blocked = await usersRepo.createUser({ email: `acl-blocked-${randomUUID()}@lft.test` });
    createdUserIds.push(owner.id, follower.id, stranger.id, blocked.id);

    await privacyService.updateMyPrivacySettings(owner.id, {
      hideRouteStartEnd: true,
      maskRadiusM: 500,
    });

    const mkActivity = async (visibility: 'only_me' | 'followers_only' | 'everyone') => {
      const act = await activitiesRepo.createActivity({
        userId: owner.id,
        clientActivityId: randomUUID(),
        sportType: 'cycling',
        engineType: 'outdoor_gps',
        title: `Ride ${visibility}`,
        startedAtUtc: '2026-12-30T08:00:00.000Z',
        endedAtUtc: '2026-12-30T08:30:00.000Z',
        elapsedSeconds: 1800,
        movingSeconds: 1800,
        distanceMeters: 3000,
        visibility,
      });
      await activitiesRepo.saveRouteGeometryWkt(act.id, buildEquatorialLineWkt(3000), null, null);
      await maskingService.recomputeMaskedRouteForActivity(act.id, {
        hideRouteStartEnd: true,
        maskRadiusM: 500,
      });
      return act;
    };

    const privateAct = await mkActivity('only_me');
    const followersAct = await mkActivity('followers_only');
    const publicAct = await mkActivity('everyone');

    // Accepted follower + pending request
    await db.query(
      `INSERT INTO follows (follower_id, followee_id, status) VALUES ($1, $2, 'accepted')`,
      [follower.id, owner.id],
    );
    await db.query(
      `INSERT INTO follows (follower_id, followee_id, status) VALUES ($1, $2, 'requested')`,
      [stranger.id, owner.id],
    );
    await db.query(`INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2)`, [
      owner.id,
      blocked.id,
    ]);

    // only_me -> 404 even for accepted follower
    await expect(
      accessPolicy.getAuthorizedActivityRoute(follower.id, privateAct.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    // followers_only -> accepted follower gets masked route; pending follower gets 404
    const followerView = await accessPolicy.getAuthorizedActivityRoute(follower.id, followersAct.id);
    expect(followerView.isMasked).toBe(true);
    expect(followerView.geometry).not.toBeNull();
    await expect(
      accessPolicy.getAuthorizedActivityRoute(stranger.id, followersAct.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Blocked user gets 404 even on `everyone` activity
    await expect(
      accessPolicy.getAuthorizedActivityRoute(blocked.id, publicAct.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Owner always accesses own private activity unmasked
    const ownerPrivate = await accessPolicy.getAuthorizedActivityRoute(owner.id, privateAct.id);
    expect(ownerPrivate.isOwner).toBe(true);
    expect(ownerPrivate.isMasked).toBe(false);
    expect(ownerPrivate.geometry).not.toBeNull();
  });

  it('suppresses degenerate/empty routes cleanly without throwing', async () => {
    const owner = await usersRepo.createUser({ email: `deg-owner-${randomUUID()}@lft.test` });
    createdUserIds.push(owner.id);

    const act = await activitiesRepo.createActivity({
      userId: owner.id,
      clientActivityId: randomUUID(),
      sportType: 'hiking',
      engineType: 'outdoor_gps',
      title: 'Zero-length hike',
      startedAtUtc: '2026-12-30T09:00:00.000Z',
      endedAtUtc: '2026-12-30T09:01:00.000Z',
      elapsedSeconds: 60,
      movingSeconds: 60,
      distanceMeters: 0,
      visibility: 'everyone',
    });
    await activitiesRepo.saveRouteGeometryWkt(
      act.id,
      'SRID=4326;LINESTRING Z (10 10 5, 10 10 5)',
      null,
      null,
    );

    const result = await maskingService.recomputeMaskedRouteForActivity(act.id, {
      hideRouteStartEnd: true,
      maskRadiusM: 500,
    });
    expect(result.status).toBe('suppressed');
    const measured = await measureMaskedLength(act.id);
    expect(measured.maskedLength).toBeNull();
  });
});
