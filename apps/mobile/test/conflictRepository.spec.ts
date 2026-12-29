import {
  IncompatibleConflictActionError,
  InvalidConflictSnapshotError,
  InvalidConflictTransitionError,
  type ConflictServerSnapshot,
} from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import {
  ConflictNotFoundError,
  ConflictRepository,
} from '../src/services/storage/conflictRepository';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SERVER_ID = '33333333-3333-4333-8333-333333333333';

function makeLocalSnapshot(overrides: Partial<ConflictServerSnapshot> = {}): ConflictServerSnapshot {
  return {
    serverId: SERVER_ID,
    clientActivityId: '44444444-4444-4444-8444-444444444444',
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Local Run Title',
    notes: 'Local note',
    visibility: 'followers_only',
    version: 1,
    updatedAtUtc: '2026-12-29T06:00:00.000Z',
    deleted: false,
    deletedAtUtc: null,
    ...overrides,
  };
}

function makeServerSnapshot(overrides: Partial<ConflictServerSnapshot> = {}): ConflictServerSnapshot {
  return makeLocalSnapshot({
    title: 'Server Run Title',
    notes: 'Server note',
    version: 2,
    updatedAtUtc: '2026-12-29T06:05:00.000Z',
    ...overrides,
  });
}

describe('ConflictRepository (SQLite v7)', () => {
  it('creates, retrieves, lists, and strictly isolates conflicts per user', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const conflictRepo = new ConflictRepository(db);

      const actA = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '44444444-4444-4444-8444-444444444444',
        sportType: 'running',
        title: 'Local Run Title',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });

      const created = await conflictRepo.createConflict({
        userId: USER_A,
        activityId: actA.id,
        opUuid: '55555555-5555-4555-8555-555555555555',
        conflictType: 'version_conflict',
        baseSnapshot: makeLocalSnapshot({ title: 'Original Run' }),
        localSnapshot: makeLocalSnapshot(),
        serverSnapshot: makeServerSnapshot(),
        conflictingFields: ['title', 'notes'],
        nowUtc: '2026-12-29T06:10:00.000Z',
      });

      expect(created.status).toBe('open');
      expect(created.expiresAtUtc).toBeNull();
      expect(created.conflictingFields).toEqual(['title', 'notes']);

      // User A can retrieve it; User B cannot see or mutate it
      expect(await conflictRepo.getOpenConflictForActivity(USER_A, actA.id)).toMatchObject({
        id: created.id,
      });
      expect(await conflictRepo.getConflictById(USER_B, created.id)).toBeNull();
      expect(await conflictRepo.getOpenConflictForActivity(USER_B, actA.id)).toBeNull();
      expect(await conflictRepo.listConflicts(USER_B)).toHaveLength(0);
      await expect(
        conflictRepo.markResolved(USER_B, created.id, 'keep_local'),
      ).rejects.toThrow(ConflictNotFoundError);

      // Invalid server snapshot rejected before insert
      await expect(
        conflictRepo.createConflict({
          userId: USER_A,
          activityId: actA.id,
          conflictType: 'version_conflict',
          localSnapshot: makeLocalSnapshot(),
          serverSnapshot: makeServerSnapshot({ serverId: null }),
        }),
      ).rejects.toThrow(InvalidConflictSnapshotError);

      // Local activity metadata was NOT silently modified
      const stillLocal = await activityRepo.getActivityById(USER_A, actA.id);
      expect(stillLocal?.title).toBe('Local Run Title');
    } finally {
      await db.closeAsync();
    }
  });

  it('enforces lifecycle transitions, action compatibility, proposed merge, and 30-day expiry cleanup', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const conflictRepo = new ConflictRepository(db);

      const act1 = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '66666666-6666-4666-8666-666666666666',
        sportType: 'running',
        title: 'Run 1',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });
      const act2 = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '77777777-7777-4777-8777-777777777777',
        sportType: 'cycling',
        title: 'Ride 2',
        startedAtUtc: '2026-12-29T06:00:00.000Z',
      });

      const deletedConflict = await conflictRepo.createConflict({
        userId: USER_A,
        activityId: act1.id,
        conflictType: 'activity_deleted',
        localSnapshot: makeLocalSnapshot({ title: 'Run 1' }),
        serverSnapshot: makeServerSnapshot({
          title: 'Run 1',
          deleted: true,
          deletedAtUtc: '2026-12-29T06:00:00.000Z',
        }),
        nowUtc: '2026-12-29T06:01:00.000Z',
      });

      // Incompatible action rejected
      await expect(
        conflictRepo.markResolved(USER_A, deletedConflict.id, 'merge_fields'),
      ).rejects.toThrow(IncompatibleConflictActionError);

      // Valid lifecycle open -> resolving -> resolved sets 30-day expiry
      const resolving = await conflictRepo.updateConflictStatus(USER_A, deletedConflict.id, 'resolving');
      expect(resolving.status).toBe('resolving');

      const resolved = await conflictRepo.markResolved(USER_A, deletedConflict.id, 'save_as_new', {
        resolvedAtUtc: '2026-12-01T00:00:00.000Z',
      });
      expect(resolved.status).toBe('resolved');
      expect(resolved.resolutionAction).toBe('save_as_new');
      expect(resolved.expiresAtUtc).toBe('2026-12-31T00:00:00.000Z');

      // Terminal conflict cannot transition or mutate snapshots
      await expect(
        conflictRepo.updateConflictStatus(USER_A, deletedConflict.id, 'open'),
      ).rejects.toThrow(InvalidConflictTransitionError);
      await expect(
        conflictRepo.setProposedMerge(USER_A, deletedConflict.id, {
          title: 'Blocked',
          notes: null,
          visibility: 'only_me',
        }),
      ).rejects.toThrow(/resolved/);

      // Second activity has an open conflict with proposed merge
      const openConflict = await conflictRepo.createConflict({
        userId: USER_A,
        activityId: act2.id,
        conflictType: 'concurrent_update',
        localSnapshot: makeLocalSnapshot({
          sportType: 'cycling',
          engineType: 'outdoor_gps',
          title: 'Ride 2',
        }),
        nowUtc: '2026-12-01T00:00:00.000Z',
      });
      const withMerge = await conflictRepo.setProposedMerge(USER_A, openConflict.id, {
        title: 'Ride 2 Merged',
        notes: null,
        visibility: 'everyone',
      });
      expect(withMerge.proposedMerge).toEqual({
        title: 'Ride 2 Merged',
        notes: null,
        visibility: 'everyone',
      });

      // Before expiry: nothing deleted
      expect(
        await conflictRepo.deleteExpiredResolvedConflicts(USER_A, '2026-12-30T23:59:59.000Z'),
      ).toBe(0);

      // After expiry: ONLY resolved/dismissed expired row deleted; open conflict preserved!
      expect(
        await conflictRepo.deleteExpiredResolvedConflicts(USER_A, '2026-12-31T00:00:01.000Z'),
      ).toBe(1);
      expect(await conflictRepo.getConflictById(USER_A, deletedConflict.id)).toBeNull();
      expect(await conflictRepo.getConflictById(USER_A, openConflict.id)).not.toBeNull();
    } finally {
      await db.closeAsync();
    }
  });

  it('rolls back cleanly if an error occurs inside a conflict transaction', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const conflictRepo = new ConflictRepository(db);

      const act = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '88888888-8888-4888-8888-888888888888',
        sportType: 'running',
        title: 'Rollback Run',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
      });

      await expect(
        db.withTransactionAsync(async (tx) => {
          const txRepo = new ConflictRepository(tx);
          await txRepo.createConflict({
            userId: USER_A,
            activityId: act.id,
            conflictType: 'version_conflict',
            localSnapshot: makeLocalSnapshot({ title: 'Rollback Run' }),
          });
          throw new Error('simulated crash');
        }),
      ).rejects.toThrow('simulated crash');

      expect(await conflictRepo.listConflicts(USER_A)).toHaveLength(0);
    } finally {
      await db.closeAsync();
    }
  });
});
