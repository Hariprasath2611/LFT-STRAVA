import {
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { randomUUID } from 'node:crypto';
import type { DatabaseService } from '../src/database/database.service';
import type {
  ActivitiesRepository,
  ActivityRecord,
} from '../src/database/repositories/activities.repository';
import type { UsersRepository } from '../src/database/repositories/users.repository';
import type { AppLoggerService } from '../src/logger/app-logger.service';
import type { RouteMaskingService } from '../src/modules/privacy/route-masking.service';
import {
  DeleteActivityQueryDto,
  ListActivitiesQueryDto,
  UpdateActivityDto,
} from '../src/modules/activities/dto/activity-mutation.dto';
import {
  SyncActivityEnvelopeDto,
  SyncGpsBatchDto,
  SyncSwimDetailsDto,
} from '../src/modules/activities/dto/activity-sync.dto';
import type { ActivitySyncRepository } from '../src/modules/activities/repositories/activity-sync.repository';
import type { SyncIdempotencyRepository } from '../src/modules/activities/repositories/sync-idempotency.repository';
import {
  ActivitySyncService,
  computeActivityPayloadHash,
  computeMutationRequestHash,
  decodeActivityCursor,
  encodeActivityCursor,
  parseIfMatchVersion,
  requireIdempotencyKey,
} from '../src/modules/activities/services/activity-sync.service';

function makeActivityRow(overrides: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    user_id: '22222222-2222-4222-8222-222222222222',
    client_activity_id: '33333333-3333-4333-8333-333333333333',
    sport_type: 'running',
    engine_type: 'outdoor_gps',
    title: 'Morning Run',
    notes: 'Original notes',
    started_at_utc: new Date('2026-12-28T05:00:00.000Z'),
    ended_at_utc: new Date('2026-12-28T05:30:00.000Z'),
    local_timezone: 'Asia/Kolkata',
    elapsed_seconds: 1800,
    moving_seconds: 1750,
    distance_meters: 5000,
    elevation_gain_meters: 42,
    visibility: 'followers_only',
    processing_status: 'ready',
    version: 1,
    deleted_at_utc: null,
    updated_at: new Date('2026-12-28T05:31:00.000Z'),
    ...overrides,
  };
}

function makeMockService(options: {
  row?: ActivityRecord | null;
  listRows?: ActivityRecord[];
  updateResult?:
    | { status: 'updated'; activity: ActivityRecord }
    | { status: 'conflict'; currentVersion: number }
    | { status: 'not_found' };
  deleteResult?: 'deleted' | 'conflict' | 'not_found';
  afterDeleteRow?: ActivityRecord | null;
  existingIdempotency?: {
    operation_type: 'create' | 'update' | 'delete';
    request_hash: string;
    status: 'processing' | 'completed';
    response_body: Record<string, unknown> | null;
  };
}) {
  const loggerInfo = jest.fn();
  const markCompleted = jest.fn(async () => undefined);
  const reserveOrFetch = jest.fn(async () =>
    options.existingIdempotency
      ? { state: 'existing' as const, record: options.existingIdempotency }
      : { state: 'reserved' as const },
  );
  const findByIdForUser = jest.fn();
  findByIdForUser.mockResolvedValue(options.row ?? null);

  const activitiesRepo = {
    listPaginated: jest.fn(async () => options.listRows ?? []),
    findByIdForUser,
    updateWithVersionCheck: jest.fn(
      async () => options.updateResult ?? { status: 'not_found' as const },
    ),
    softDeleteWithTombstone: jest.fn(async () => {
      if (options.afterDeleteRow !== undefined) {
        findByIdForUser.mockResolvedValue(options.afterDeleteRow);
      }
      return options.deleteResult ?? 'not_found';
    }),
  } as unknown as ActivitiesRepository;

  const idempotencyRepo = {
    reserveOrFetch,
    markCompleted,
  } as unknown as SyncIdempotencyRepository;

  const database = {
    withTransaction: async <T>(fn: (client: unknown) => Promise<T>) => fn({}),
  } as unknown as DatabaseService;

  const logger = { info: loggerInfo, warn: jest.fn(), error: jest.fn() } as unknown as AppLoggerService;

  const service = new ActivitySyncService(
    database,
    {} as ActivitySyncRepository,
    logger,
    activitiesRepo,
    idempotencyRepo,
    { getPrivacySettings: jest.fn().mockResolvedValue(null) } as unknown as UsersRepository,
    { recomputeMaskedRouteForActivity: jest.fn().mockResolvedValue({ status: 'masked', maskRadiusAppliedM: 500 }) } as unknown as RouteMaskingService,
  );

  return { service, activitiesRepo, idempotencyRepo, markCompleted, reserveOrFetch, loggerInfo };
}

describe('ActivitySync unit validation & idempotency hashing', () => {
  it('computes deterministic SHA-256 identity hashes ignoring equivalent ISO timezone forms', () => {
    const h1 = computeActivityPayloadHash({
      sportType: 'running',
      engineType: 'outdoor_gps',
      startedAtUtc: '2026-12-27T06:00:00.000Z',
    });
    const h2 = computeActivityPayloadHash({
      sportType: 'running',
      engineType: 'outdoor_gps',
      startedAtUtc: '2026-12-27T06:00:00Z',
    });
    const hDiffSport = computeActivityPayloadHash({
      sportType: 'cycling',
      engineType: 'outdoor_gps',
      startedAtUtc: '2026-12-27T06:00:00.000Z',
    });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(hDiffSport).not.toBe(h1);
  });

  it('rejects invalid envelope, GPS coordinates, and swimming pool length via DTO validation', async () => {
    const badEnvelope = plainToInstance(SyncActivityEnvelopeDto, {
      clientActivityId: 'not-a-uuid',
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Test',
      startedAtUtc: '2026-12-27T06:00:00.000Z',
      endedAtUtc: '2026-12-27T06:30:00.000Z',
      durationSeconds: -5,
      distanceMeters: 1000,
      clientVersion: 1,
    });
    expect((await validate(badEnvelope)).length).toBeGreaterThanOrEqual(2);

    const badGps = plainToInstance(SyncGpsBatchDto, {
      points: [
        {
          pointId: 'p1',
          segmentIndex: 0,
          sequenceNo: 1,
          latitude: 120,
          longitude: 200,
          recordedAtUtc: '2026-12-27T06:01:00.000Z',
        },
      ],
    });
    expect((await validate(badGps)).length).toBeGreaterThan(0);

    const badSwim = plainToInstance(SyncSwimDetailsDto, {
      poolLengthValue: 2,
      poolLengthUnit: 'yd',
      entryMode: 'live_timer',
      laps: [],
    });
    expect((await validate(badSwim)).length).toBeGreaterThan(0);
  });

  it('encodes and validates deterministic pagination cursors and rejects invalid/mismatched cursors', () => {
    const id = randomUUID();
    const encoded = encodeActivityCursor({
      mode: 'started',
      ts: '2026-12-28T05:00:00.000Z',
      id,
    });
    expect(decodeActivityCursor(encoded, 'started')).toEqual({
      mode: 'started',
      ts: '2026-12-28T05:00:00.000Z',
      id,
    });

    expect(() => decodeActivityCursor(encoded, 'updated')).toThrow(BadRequestException);
    expect(() => decodeActivityCursor('not-valid-base64!!!', 'started')).toThrow(
      BadRequestException,
    );
    const badId = Buffer.from(
      JSON.stringify({ mode: 'started', ts: '2026-12-28T05:00:00.000Z', id: 'bad' }),
    ).toString('base64url');
    expect(() => decodeActivityCursor(badId, 'started')).toThrow(BadRequestException);
  });

  it('validates If-Match headers, UUID v4 Idempotency-Key headers, and mutation request hashes', () => {
    expect(parseIfMatchVersion(undefined)).toBeUndefined();
    expect(parseIfMatchVersion('"3"')).toBe(3);
    expect(parseIfMatchVersion('W/"4"')).toBe(4);
    expect(parseIfMatchVersion('5')).toBe(5);
    expect(() => parseIfMatchVersion('0')).toThrow(BadRequestException);
    expect(() => parseIfMatchVersion('abc')).toThrow(BadRequestException);

    const key = randomUUID();
    expect(requireIdempotencyKey(key)).toBe(key.toLowerCase());
    expect(() => requireIdempotencyKey(undefined)).toThrow(BadRequestException);
    expect(() => requireIdempotencyKey('not-a-uuid')).toThrow(BadRequestException);

    const base = {
      operationType: 'update' as const,
      activityId: key,
      expectedVersion: 1,
      title: 'Tempo Run',
    };
    const hOmittedNotes = computeMutationRequestHash(base);
    const hNullNotes = computeMutationRequestHash({ ...base, notes: null });
    const hDelete = computeMutationRequestHash({
      operationType: 'delete',
      activityId: key,
      expectedVersion: 1,
    });
    expect(hOmittedNotes).not.toBe(hNullNotes);
    expect(hOmittedNotes).not.toBe(hDelete);
  });

  it('validates ListActivitiesQueryDto, UpdateActivityDto (including notes clear & forbidden fields), and DeleteActivityQueryDto', async () => {
    const validList = plainToInstance(ListActivitiesQueryDto, {
      limit: '25',
      sportType: 'cycling',
      updatedSinceUtc: '2026-12-28T00:00:00.000Z',
      includeDeleted: 'true',
    });
    expect(await validate(validList)).toHaveLength(0);
    expect(validList.includeDeleted).toBe(true);

    const badList = plainToInstance(ListActivitiesQueryDto, {
      limit: '500',
      sportType: 'kayaking',
      updatedSinceUtc: 'not-a-timestamp',
      includeDeleted: 'maybe',
    });
    expect((await validate(badList)).length).toBe(4);

    const clearNotes = plainToInstance(UpdateActivityDto, {
      expectedVersion: 1,
      notes: null,
    });
    expect(await validate(clearNotes)).toHaveLength(0);

    const badUpdate = plainToInstance(UpdateActivityDto, {
      expectedVersion: 0,
      title: '   ',
      visibility: 'secret',
      userId: randomUUID(),
    });
    const badUpdateErrors = await validate(badUpdate, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(badUpdateErrors.length).toBe(4);

    expect(
      await validate(plainToInstance(DeleteActivityQueryDto, { expectedVersion: '2' })),
    ).toHaveLength(0);
    expect(
      (await validate(plainToInstance(DeleteActivityQueryDto, { expectedVersion: '0' }))).length,
    ).toBe(1);
  });

  it('handles PATCH happy path, notes clearing, 409 VERSION_CONFLICT snapshot, 410 ACTIVITY_DELETED, 404 ownership, and idempotency replay/conflict', async () => {
    const row = makeActivityRow();
    const updatedRow = makeActivityRow({
      title: 'Edited Run',
      notes: null,
      visibility: 'only_me',
      version: 2,
      updated_at: new Date('2026-12-28T06:00:00.000Z'),
    });
    const ok = makeMockService({
      row,
      updateResult: { status: 'updated', activity: updatedRow },
    });
    const key = randomUUID();
    const res = await ok.service.updateActivity(row.user_id, row.id, key, '"1"', {
      expectedVersion: 1,
      title: 'Edited Run',
      notes: null,
      visibility: 'only_me',
    });
    expect(res).toMatchObject({
      serverId: row.id,
      title: 'Edited Run',
      notes: null,
      visibility: 'only_me',
      serverVersion: 2,
      deduplicated: false,
    });
    expect(ok.markCompleted).toHaveBeenCalledTimes(1);
    // Ensure private title/notes and idempotency keys are never logged.
    const loggedMeta = JSON.stringify(ok.loggerInfo.mock.calls);
    expect(loggedMeta).not.toContain('Edited Run');
    expect(loggedMeta).not.toContain(key);

    // Empty patch rejected before touching DB
    await expect(
      ok.service.updateActivity(row.user_id, row.id, randomUUID(), undefined, {
        expectedVersion: 1,
      }),
    ).rejects.toThrow(BadRequestException);

    // If-Match mismatch rejected
    await expect(
      ok.service.updateActivity(row.user_id, row.id, randomUUID(), '"9"', {
        expectedVersion: 1,
        title: 'Nope',
      }),
    ).rejects.toThrow(BadRequestException);

    // Stale version returns 409 with canonical server snapshot and never marks completed
    const stale = makeMockService({
      row: updatedRow,
      updateResult: { status: 'conflict', currentVersion: 2 },
    });
    await expect(
      stale.service.updateActivity(row.user_id, row.id, randomUUID(), undefined, {
        expectedVersion: 1,
        title: 'Stale Edit',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(stale.markCompleted).not.toHaveBeenCalled();

    // Tombstoned activity returns 410 ACTIVITY_DELETED
    const deleted = makeMockService({
      row: makeActivityRow({ deleted_at_utc: new Date('2026-12-28T07:00:00.000Z'), version: 3 }),
    });
    await expect(
      deleted.service.updateActivity(row.user_id, row.id, randomUUID(), undefined, {
        expectedVersion: 1,
        title: 'Ghost Edit',
      }),
    ).rejects.toBeInstanceOf(GoneException);

    // Missing or wrong owner returns 404
    const notFound = makeMockService({ row: null });
    await expect(
      notFound.service.updateActivity('other-user', row.id, randomUUID(), undefined, {
        expectedVersion: 1,
        title: 'No Access',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Idempotent replay returns original response with deduplicated: true
    const replayHash = computeMutationRequestHash({
      operationType: 'update',
      activityId: row.id,
      expectedVersion: 1,
      title: 'Edited Run',
    });
    const replay = makeMockService({
      existingIdempotency: {
        operation_type: 'update',
        request_hash: replayHash,
        status: 'completed',
        response_body: {
          serverId: row.id,
          clientActivityId: row.client_activity_id,
          title: 'Edited Run',
          notes: null,
          visibility: 'followers_only',
          serverVersion: 2,
          deduplicated: false,
          updatedAtUtc: '2026-12-28T06:00:00.000Z',
        },
      },
    });
    const replayed = await replay.service.updateActivity(row.user_id, row.id, key, undefined, {
      expectedVersion: 1,
      title: 'Edited Run',
    });
    expect(replayed.deduplicated).toBe(true);
    expect(replay.activitiesRepo.updateWithVersionCheck).not.toHaveBeenCalled();

    // Same idempotency key with different payload throws 409
    await expect(
      replay.service.updateActivity(row.user_id, row.id, key, undefined, {
        expectedVersion: 1,
        title: 'Different Title',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('handles DELETE tombstone happy path, missing version, conflict, already-deleted 410, and replay', async () => {
    const row = makeActivityRow({ version: 2 });
    const tombstoned = makeActivityRow({
      version: 3,
      deleted_at_utc: new Date('2026-12-28T08:00:00.000Z'),
    });
    const ok = makeMockService({
      row,
      deleteResult: 'deleted',
      afterDeleteRow: tombstoned,
    });
    const key = randomUUID();
    const res = await ok.service.deleteActivity(row.user_id, row.id, key, undefined, 2);
    expect(res).toEqual({
      serverId: row.id,
      clientActivityId: row.client_activity_id,
      serverVersion: 3,
      deletedAtUtc: '2026-12-28T08:00:00.000Z',
      deduplicated: false,
    });
    expect(ok.markCompleted).toHaveBeenCalledTimes(1);

    // Missing expectedVersion & If-Match rejected
    await expect(
      ok.service.deleteActivity(row.user_id, row.id, randomUUID(), undefined, undefined),
    ).rejects.toThrow(BadRequestException);

    // Already deleted with different key returns 410
    const already = makeMockService({ row: tombstoned });
    await expect(
      already.service.deleteActivity(row.user_id, row.id, randomUUID(), '"2"', undefined),
    ).rejects.toBeInstanceOf(GoneException);

    // Replay returns deduplicated: true
    const delHash = computeMutationRequestHash({
      operationType: 'delete',
      activityId: row.id,
      expectedVersion: 2,
    });
    const replay = makeMockService({
      existingIdempotency: {
        operation_type: 'delete',
        request_hash: delHash,
        status: 'completed',
        response_body: { ...res },
      },
    });
    const replayed = await replay.service.deleteActivity(row.user_id, row.id, key, '"2"', undefined);
    expect(replayed.deduplicated).toBe(true);
  });

  it('lists paginated activities and delta sync responses with deterministic cursors', async () => {
    const r1 = makeActivityRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    const r2 = makeActivityRow({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    const mock = makeMockService({ listRows: [r1, r2] });

    const page = await mock.service.listActivities(r1.user_id, { limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeActivityCursor(page.nextCursor!, 'started').id).toBe(r1.id);
    expect(Number.isNaN(Date.parse(page.serverTimeUtc))).toBe(false);

    const deltaPage = await mock.service.listActivities(r1.user_id, {
      limit: 1,
      updatedSinceUtc: '2026-12-28T00:00:00.000Z',
      includeDeleted: true,
    });
    expect(deltaPage.hasMore).toBe(true);
    expect(decodeActivityCursor(deltaPage.nextCursor!, 'updated').id).toBe(r1.id);
  });

  it('returns 410 ACTIVITY_DELETED on detail uploads and concurrent delete conflict race (BUG-05, BUG-10)', async () => {
    const deletedRow = makeActivityRow({
      deleted_at_utc: new Date('2026-12-29T06:00:00.000Z'),
      version: 3,
    });

    const syncRepo = {
      findByIdForUser: jest.fn(async () => deletedRow),
      getGpsPointsForActivity: jest.fn(async () => []),
      getGymDetailsForActivity: jest.fn(async () => []),
      getSwimDetailsForActivity: jest.fn(async () => null),
    } as unknown as ActivitySyncRepository;

    const database = {
      withTransaction: async <T>(fn: (client: unknown) => Promise<T>) => fn({}),
    } as unknown as DatabaseService;

    const activitiesRepo = {
      findByIdForUser: jest.fn()
        .mockResolvedValueOnce(makeActivityRow({ deleted_at_utc: null, version: 1 }))
        .mockResolvedValueOnce(deletedRow),
      updateWithVersionCheck: jest.fn(async () => ({ status: 'conflict' as const, currentVersion: 3 })),
    } as unknown as ActivitiesRepository;

    const idempotencyRepo = {
      reserveOrFetch: jest.fn(async () => ({ state: 'reserved' as const })),
      markCompleted: jest.fn(async () => undefined),
    } as unknown as SyncIdempotencyRepository;

    const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLoggerService;
    const service = new ActivitySyncService(
      database,
      syncRepo,
      logger,
      activitiesRepo,
      idempotencyRepo,
      { getPrivacySettings: jest.fn().mockResolvedValue(null) } as unknown as UsersRepository,
      { recomputeMaskedRouteForActivity: jest.fn().mockResolvedValue({ status: 'masked', maskRadiusAppliedM: 500 }) } as unknown as RouteMaskingService,
    );

    await expect(
      service.uploadGpsBatch('22222222-2222-4222-8222-222222222222', deletedRow.id, {
        points: [],
        isFinalBatch: true,
      }),
    ).rejects.toThrow(GoneException);

    await expect(
      service.syncGymDetails('22222222-2222-4222-8222-222222222222', deletedRow.id, {
        exercises: [],
      }),
    ).rejects.toThrow(GoneException);

    await expect(
      service.syncSwimDetails('22222222-2222-4222-8222-222222222222', deletedRow.id, {
        poolLengthValue: 25,
        poolLengthUnit: 'm',
        entryMode: 'manual',
        laps: [],
      }),
    ).rejects.toThrow(GoneException);

    await expect(
      service.updateActivity(
        '22222222-2222-4222-8222-222222222222',
        deletedRow.id,
        randomUUID(),
        '"1"',
        { expectedVersion: 1, title: 'Race Edit' },
      ),
    ).rejects.toThrow(GoneException);
  });

  it('returns ownership-scoped hydration details for outdoor GPS, gym, and swimming activities', async () => {
    const gpsRow = makeActivityRow({ sport_type: 'running', engine_type: 'outdoor_gps', version: 2 });
    const gymRow = makeActivityRow({ sport_type: 'gym', engine_type: 'indoor_manual', version: 2 });
    const swimRow = makeActivityRow({ sport_type: 'swimming', engine_type: 'indoor_manual', version: 2 });

    const syncRepo = {
      findByIdForUser: jest.fn()
        .mockResolvedValueOnce(gpsRow)
        .mockResolvedValueOnce(gymRow)
        .mockResolvedValueOnce(swimRow),
      getGpsPointsForActivity: jest.fn(async () => [
        {
          pointId: 'p1',
          segmentIndex: 0,
          sequenceNo: 1,
          latitude: 12.97,
          longitude: 77.59,
          recordedAtUtc: '2026-12-28T05:00:05.000Z',
        },
      ]),
      getGymDetailsForActivity: jest.fn(async () => [
        {
          exerciseCatalogId: 'squat',
          exerciseName: 'Squat',
          category: 'Legs',
          exerciseOrder: 1,
          sets: [],
        },
      ]),
      getSwimDetailsForActivity: jest.fn(async () => ({
        poolLengthValue: 25,
        poolLengthUnit: 'm' as const,
        entryMode: 'live_timer' as const,
        laps: [{ lapNumber: 1, lapDurationSeconds: 28, recordedAtUtc: '2026-12-28T05:00:28.000Z' }],
      })),
    } as unknown as ActivitySyncRepository;

    const service = new ActivitySyncService(
      {} as DatabaseService,
      syncRepo,
      { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLoggerService,
      {} as ActivitiesRepository,
      {} as SyncIdempotencyRepository,
      { getPrivacySettings: jest.fn().mockResolvedValue(null) } as unknown as UsersRepository,
      { recomputeMaskedRouteForActivity: jest.fn().mockResolvedValue({ status: 'masked', maskRadiusAppliedM: 500 }) } as unknown as RouteMaskingService,
    );

    const gps = await service.getActivityDetails(gpsRow.user_id, gpsRow.id);
    expect(gps.gpsPoints).toHaveLength(1);
    const gym = await service.getActivityDetails(gymRow.user_id, gymRow.id);
    expect(gym.gymExercises).toHaveLength(1);
    const swim = await service.getActivityDetails(swimRow.user_id, swimRow.id);
    expect(swim.swimSession?.laps).toHaveLength(1);
  });
});
