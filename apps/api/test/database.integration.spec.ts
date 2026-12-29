import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvConfig } from '../src/config/env';
import { DatabaseError } from '../src/database/database.errors';
import { DatabaseService } from '../src/database/database.service';
import {
  getMigrationStatus,
  runMigrationsDown,
  runMigrationsUp,
} from '../src/database/migrator';
import {
  ActivitiesRepository,
  ChallengesRepository,
  GoalsRepository,
  SocialRepository,
  UsersRepository,
} from '../src/database/repositories';
import { AppLoggerService } from '../src/logger/app-logger.service';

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

describe('Live PostgreSQL + PostGIS database integration tests', () => {
  const migrationsDir = path.resolve(__dirname, '../database/migrations');
  let db: DatabaseService;
  let usersRepo: UsersRepository;
  let activitiesRepo: ActivitiesRepository;
  let goalsRepo: GoalsRepository;
  let socialRepo: SocialRepository;
  let challengesRepo: ChallengesRepository;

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
      DATABASE_POOL_MAX: 5,
      DATABASE_IDLE_TIMEOUT_MS: 10000,
      DATABASE_CONNECT_TIMEOUT_MS: 5000,
      DATABASE_STATEMENT_TIMEOUT_MS: 10000,
      DATABASE_SSL: false,
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: 6379,
    });
    const logger = new AppLoggerService();
    db = new DatabaseService(config, logger);
    usersRepo = new UsersRepository(db);
    activitiesRepo = new ActivitiesRepository(db);
    goalsRepo = new GoalsRepository(db);
    socialRepo = new SocialRepository(db);
    challengesRepo = new ChallengesRepository(db);
  });

  afterAll(async () => {
    await db.close();
  });

  it('connects to PostgreSQL and reports PostGIS extension active', async () => {
    const health = await db.checkHealth();
    expect(health.ok).toBe(true);
    expect(health.postgisVersion).toMatch(/^3\.5/);
  });

  it('runs migrations up, checks status, rolls back 1 step, and re-applies cleanly', async () => {
    await runMigrationsUp(db.getPool(), migrationsDir);
    const afterUp = await getMigrationStatus(db.getPool(), migrationsDir);
    expect(afterUp.applied.map((m) => m.version)).toEqual(['001', '002', '003', '004', '005', '006', '007']);
    expect(afterUp.pending).toEqual([]);

    const rolled = await runMigrationsDown(db.getPool(), 1, migrationsDir);
    expect(rolled).toEqual(['007_sync_idempotency_keys']);

    const afterDown = await getMigrationStatus(db.getPool(), migrationsDir);
    expect(afterDown.pending).toEqual(['007_sync_idempotency_keys']);

    const reApplied = await runMigrationsUp(db.getPool(), migrationsDir);
    expect(reApplied).toEqual(['007_sync_idempotency_keys']);
  });

  it('enforces unique constraints, foreign keys, and check constraints', async () => {
    const email = `unique-${randomUUID()}@lft.test`;
    const user = await usersRepo.createUser({ email });

    try {
      // Case-insensitive unique email
      await expect(
        usersRepo.createUser({ email: email.toUpperCase() }),
      ).rejects.toMatchObject({ code: 'UNIQUE_VIOLATION' });

      // Invalid privacy masking radius (only 200, 500, 1000 allowed)
      await expect(
        db.query(
          `INSERT INTO privacy_settings (user_id, mask_radius_m) VALUES ($1, 350)`,
          [user.id],
        ),
      ).rejects.toMatchObject({ code: 'CHECK_VIOLATION' });

      // Default privacy settings match CONF-13 (500 m, followers_only, hide on)
      const privacy = await usersRepo.getOrCreateDefaultPrivacy(user.id);
      expect(privacy.default_visibility).toBe('followers_only');
      expect(privacy.hide_route_start_end).toBe(true);
      expect(privacy.mask_radius_m).toBe(500);

      // Foreign key violation for nonexistent user
      await expect(
        goalsRepo.createGoal({
          userId: randomUUID(),
          goalType: 'weekly_distance',
          targetValueSi: 30000,
        }),
      ).rejects.toBeInstanceOf(DatabaseError);
      await expect(
        goalsRepo.createGoal({
          userId: randomUUID(),
          goalType: 'weekly_distance',
          targetValueSi: 30000,
        }),
      ).rejects.toMatchObject({ code: 'FOREIGN_KEY_VIOLATION' });

      // Cross-column CHECK: gym cannot use outdoor_gps engine
      await expect(
        activitiesRepo.createActivity({
          userId: user.id,
          clientActivityId: randomUUID(),
          sportType: 'gym',
          engineType: 'outdoor_gps',
          title: 'Invalid gym engine',
          startedAtUtc: '2026-12-26T06:00:00Z',
          endedAtUtc: '2026-12-26T06:45:00Z',
        }),
      ).rejects.toMatchObject({ code: 'CHECK_VIOLATION' });

      // Self-follow forbidden
      await expect(socialRepo.upsertFollow(user.id, user.id)).rejects.toMatchObject({
        code: 'CHECK_VIOLATION',
      });
    } finally {
      await db.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    }
  });

  it('supports repository CRUD across GPS/PostGIS, Swim, Goals, Social, and Challenges', async () => {
    const u1 = await usersRepo.createUser({ email: `repo-a-${randomUUID()}@lft.test` });
    const u2 = await usersRepo.createUser({ email: `repo-b-${randomUUID()}@lft.test` });
    let challengeId: string | null = null;

    try {
      await usersRepo.upsertProfile({
        userId: u1.id,
        displayName: 'Hariprasath Test',
        username: `hari_${u1.id.slice(0, 8)}`,
        experienceLevel: 'mid',
        preferredSports: ['running', 'swimming'],
      });
      await usersRepo.upsertPreferences({
        userId: u1.id,
        distanceUnit: 'km',
        gymMassUnit: 'kg',
        timezone: 'Asia/Kolkata',
      });

      // Outdoor GPS activity + PostGIS LineStringZ + masked geometry + geography length
      const runClientId = randomUUID();
      const run = await activitiesRepo.createActivity({
        userId: u1.id,
        clientActivityId: runClientId,
        sportType: 'running',
        engineType: 'outdoor_gps',
        title: 'Morning Marina Run',
        startedAtUtc: '2026-12-26T01:00:00Z',
        endedAtUtc: '2026-12-26T01:30:00Z',
        localTimezone: 'Asia/Kolkata',
        elapsedSeconds: 1800,
        movingSeconds: 1788,
        distanceMeters: 5200,
      });

      // Duplicate offline sync replay rejected by (user_id, client_activity_id) unique constraint
      await expect(
        activitiesRepo.createActivity({
          userId: u1.id,
          clientActivityId: runClientId,
          sportType: 'running',
          engineType: 'outdoor_gps',
          title: 'Duplicate Replay',
          startedAtUtc: '2026-12-26T01:00:00Z',
          endedAtUtc: '2026-12-26T01:30:00Z',
        }),
      ).rejects.toMatchObject({ code: 'UNIQUE_VIOLATION' });

      const rawWkt = 'SRID=4326;LINESTRING Z (80.2707 13.0827 5, 80.2807 13.0827 8, 80.2907 13.0827 6)';
      const maskedWkt = 'SRID=4326;LINESTRING Z (80.2757 13.0827 6, 80.2857 13.0827 7)';
      const routeInfo = await activitiesRepo.saveRouteGeometryWkt(
        run.id,
        rawWkt,
        maskedWkt,
        500,
      );
      expect(routeInfo.rawLengthMeters).toBeGreaterThan(2000);
      expect(routeInfo.rawLengthMeters).toBeLessThan(2300);

      // Verify PostGIS GiST bounding-box query returns the route
      const spatialHit = await db.query<{ activity_id: string }>(
        `SELECT activity_id FROM activity_routes
         WHERE ST_Intersects(bounding_box, ST_SetSRID(ST_MakePoint(80.28, 13.0827), 4326))`,
      );
      expect(spatialHit.rows.map((r) => r.activity_id)).toContain(run.id);

      // Verify Swimming manual session preserves original pool_length_value & unit
      const swim = await activitiesRepo.createActivity({
        userId: u1.id,
        clientActivityId: randomUUID(),
        sportType: 'swimming',
        engineType: 'indoor_manual',
        title: 'Pool Session',
        startedAtUtc: '2026-12-26T02:00:00Z',
        endedAtUtc: '2026-12-26T02:28:00Z',
        elapsedSeconds: 1680,
        movingSeconds: 1680,
        distanceMeters: 1200,
      });
      await activitiesRepo.saveSwimSession({
        activityId: swim.id,
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        poolLengthMeters: 25,
        lapCount: 48,
        entryMode: 'manual',
        avgPaceSecPer100m: 140,
      });

      const list = await activitiesRepo.findByUser(u1.id);
      expect(list.length).toBe(2);

      // Verify idempotency lookup, optimistic concurrency conflict, and soft-delete tombstone
      const byClient = await activitiesRepo.findByClientActivityId(u1.id, swim.client_activity_id);
      expect(byClient?.id).toBe(swim.id);
      const updated = await activitiesRepo.updateWithVersionCheck(u1.id, swim.id, 1, {
        title: 'Updated Pool Session',
      });
      expect(updated.status).toBe('updated');
      if (updated.status === 'updated') {
        expect(updated.activity.version).toBe(2);
      }
      expect(
        await activitiesRepo.updateWithVersionCheck(u1.id, swim.id, 1, { title: 'Stale' }),
      ).toEqual({ status: 'conflict', currentVersion: 2 });
      expect(await activitiesRepo.softDeleteWithTombstone(u1.id, swim.id, 1)).toBe('conflict');
      expect(await activitiesRepo.softDeleteWithTombstone(u1.id, swim.id, 2)).toBe('deleted');
      expect(await activitiesRepo.findByIdForUser(u1.id, swim.id)).toBeNull();
      expect(await activitiesRepo.findByIdForUser(u1.id, swim.id, true)).not.toBeNull();

      // Goals, Social & Challenges
      await goalsRepo.createGoal({
        userId: u1.id,
        goalType: 'weekly_distance',
        targetValueSi: 30000,
      });
      expect((await goalsRepo.listActiveByUser(u1.id)).length).toBe(1);

      await socialRepo.upsertFollow(u2.id, u1.id, 'accepted');
      await socialRepo.addReaction(run.id, u2.id, 'like');

      const challenge = await challengesRepo.createChallenge({
        title: '50 km December Test',
        eligibleSports: ['running', 'walking'],
        metricType: 'distance',
        targetValueSi: 50000,
        startsAtUtc: '2026-12-01T00:00:00Z',
        endsAtUtc: '2026-12-31T23:59:59Z',
      });
      challengeId = challenge.id;
      await challengesRepo.joinChallenge(challenge.id, u1.id, false);
    } finally {
      if (challengeId) {
        await db.query(`DELETE FROM challenges WHERE id = $1`, [challengeId]);
      }
      await db.query(`DELETE FROM users WHERE id = ANY($1::UUID[])`, [[u1.id, u2.id]]);
    }
  });

  it('rolls back transactions completely when an inner statement fails', async () => {
    const email = `tx-rollback-${randomUUID()}@lft.test`;
    await expect(
      db.withTransaction(async (client) => {
        await usersRepo.createUser({ email }, client);
        // Trigger CHECK violation inside the same transaction
        await client.query(`INSERT INTO goals (user_id, goal_type, target_value_si) VALUES ($1, 'weekly_distance', -10)`, [
          randomUUID(),
        ]);
      }),
    ).rejects.toBeInstanceOf(DatabaseError);

    const check = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
    expect(check.rows.length).toBe(0);
  });
});
