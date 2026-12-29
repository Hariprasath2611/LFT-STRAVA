import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ActivityConflictRecord } from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));
jest.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (map: Record<string, unknown>) => map.android ?? map.default,
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
  View: 'View',
  Text: 'Text',
}));

import {
  buildConflictComparisonRows,
  countUnresolvedConflicts,
  formatConflictCountLabel,
  formatConflictStatusInfo,
  getAvailableConflictActions,
  resolveAuthoritativeSyncStatus,
} from '../src/features/activity/conflictPresentation';
import { ConflictRepository } from '../src/services/storage/conflictRepository';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { SyncQueueRepository } from '../src/services/sync/syncQueueRepository';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = '11111111-1111-4111-8111-111111111111';
const SERVER_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';

function readMobileFile(relPath: string): string {
  return readFileSync(path.resolve(__dirname, '../', relPath), 'utf8');
}

function makeConflict(overrides: Partial<ActivityConflictRecord> = {}): ActivityConflictRecord {
  return {
    id: 'conflict-1',
    userId: USER_A,
    activityId: 'act-1',
    opUuid: 'op-1',
    conflictType: 'version_conflict',
    status: 'open',
    baseSnapshot: {
      serverId: SERVER_ID,
      clientActivityId: CLIENT_ID,
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Morning Run',
      notes: 'Base note',
      visibility: 'followers_only',
      version: 1,
      updatedAtUtc: '2026-12-29T05:00:00.000Z',
      deleted: false,
      deletedAtUtc: null,
    },
    localSnapshot: {
      serverId: SERVER_ID,
      clientActivityId: CLIENT_ID,
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Local Tempo Run',
      notes: null,
      visibility: 'followers_only',
      version: 1,
      updatedAtUtc: '2026-12-29T05:10:00.000Z',
      deleted: false,
      deletedAtUtc: null,
    },
    serverSnapshot: {
      serverId: SERVER_ID,
      clientActivityId: CLIENT_ID,
      sportType: 'running',
      engineType: 'outdoor_gps',
      title: 'Server Tempo Run',
      notes: 'Server note',
      visibility: 'everyone',
      version: 2,
      updatedAtUtc: '2026-12-29T05:20:00.000Z',
      deleted: false,
      deletedAtUtc: null,
    },
    conflictingFields: ['title', 'notes'],
    proposedMerge: null,
    resolutionAction: null,
    createdAtUtc: '2026-12-29T05:25:00.000Z',
    updatedAtUtc: '2026-12-29T05:25:00.000Z',
    resolvedAtUtc: null,
    expiresAtUtc: null,
    ...overrides,
  };
}

describe('Phase 4.4: Conflict presentation, BUG-02 regression & activity management', () => {
  it('builds truthful comparison rows handling explicit null notes and missing server snapshots', () => {
    const overlapRows = buildConflictComparisonRows(makeConflict());
    const titleRow = overlapRows.find((r) => r.field === 'title')!;
    const notesRow = overlapRows.find((r) => r.field === 'notes')!;
    const visRow = overlapRows.find((r) => r.field === 'visibility')!;

    expect(titleRow.status).toBe('conflict');
    expect(notesRow.status).toBe('conflict');
    expect(notesRow.localIsNull).toBe(true);
    expect(notesRow.localDisplay).toBe('Cleared (no notes)');
    expect(visRow.status).toBe('remote_only');
    expect(visRow.serverDisplay).toBe('Everyone');

    const missingServerRows = buildConflictComparisonRows(makeConflict({ serverSnapshot: null }));
    for (const row of missingServerRows) {
      expect(row.status).toBe('unavailable');
      expect(row.serverDisplay).toBe('Not available');
    }
  });

  it('filters resolution actions strictly per conflict type and disjoint merge availability', () => {
    // Overlapping edit conflict: NO merge_fields option
    const overlapActions = getAvailableConflictActions(makeConflict()).map((a) => a.action);
    expect(overlapActions).toEqual(['keep_local', 'use_server', 'delete_anyway']);

    // Valid disjoint merge: merge_fields IS offered
    const disjointActions = getAvailableConflictActions(
      makeConflict({
        conflictingFields: [],
        proposedMerge: { title: 'Merged', notes: null, visibility: 'everyone' },
      }),
    ).map((a) => a.action);
    expect(disjointActions).toContain('merge_fields');

    // Remote deletion conflict: ONLY remove_local and save_as_new
    const deletedActions = getAvailableConflictActions(
      makeConflict({ conflictType: 'remote_deletion_with_local_changes' }),
    ).map((a) => a.action);
    expect(deletedActions).toEqual(['remove_local', 'save_as_new']);

    // Status labels stay truthful (never "Pending upload")
    expect(formatConflictStatusInfo('open').label).toBe('Conflict needs review');
    expect(formatConflictStatusInfo('resolving').label).toBe('Resolving conflict');
    expect(formatConflictStatusInfo('resolved').label).toBe('Resolved');
    expect(formatConflictStatusInfo('dismissed').label).toBe('Dismissed');
  });

  it('counts strictly unresolved conflicts and excludes resolved/dismissed rows', () => {
    const conflicts = [
      makeConflict({ id: 'c1', status: 'open' }),
      makeConflict({ id: 'c2', status: 'resolving' }),
      makeConflict({ id: 'c3', status: 'resolved' }),
      makeConflict({ id: 'c4', status: 'dismissed' }),
    ];
    expect(countUnresolvedConflicts(conflicts)).toBe(2);
    expect(formatConflictCountLabel(1)).toBe('1 conflict needs review');
    expect(formatConflictCountLabel(2)).toBe('2 conflicts need review');
  });

  it('reproduces and fixes BUG-02: newer pending queue job never hides an unresolved conflict', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);
      const conflictRepo = new ConflictRepository(db);

      const act = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: CLIENT_ID,
        sportType: 'running',
        title: 'Run v1',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, act.id, {
        snapshot: makeConflict().baseSnapshot!,
      });
      // Older conflicted update job
      await db.runAsync(
        `INSERT INTO sync_queue (
           op_uuid, user_id, entity_type, entity_id, client_activity_id, op_type,
           payload_json, state, expected_server_version, attempt_count, created_at_utc, updated_at_utc
         ) VALUES ('op-conflict', ?, 'activity', ?, ?, 'update', '{}', 'conflict', 1, 1, '2026-12-29T05:10:00.000Z', '2026-12-29T05:10:00.000Z')`,
        [USER_A, act.id, CLIENT_ID],
      );
      await conflictRepo.createConflict({
        userId: USER_A,
        activityId: act.id,
        opUuid: 'op-conflict',
        conflictType: 'version_conflict',
        localSnapshot: makeConflict().localSnapshot,
        serverSnapshot: makeConflict().serverSnapshot,
        conflictingFields: ['title'],
      });
      // Newer pending local edit
      await activityRepo.updateActivity(USER_A, act.id, {
        expectedVersion: act.version,
        title: 'Run v2 local edit',
      });

      const latestJob = await queueRepo.getLatestJobForActivity(USER_A, act.id);
      expect(latestJob?.state).toBe('pending'); // Latest job IS pending (the original BUG-02 trap!)

      const openConflict = await conflictRepo.getOpenConflictForActivity(USER_A, act.id);
      expect(openConflict).not.toBeNull();
      expect(
        resolveAuthoritativeSyncStatus({
          activitySyncStatus: 'pending',
          hasOpenConflict: openConflict !== null,
        }),
      ).toBe('conflict');
    } finally {
      await db.closeAsync();
    }
  });

  it('supports editing title/notes/clear-notes/visibility and deleting local-only vs synced activities', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const activityRepo = new LocalActivityRepository(db);
      const queueRepo = new SyncQueueRepository(db);

      // Local-only edit & delete
      const localAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '44444444-4444-4444-8444-444444444444',
        sportType: 'gym',
        title: 'Initial Gym',
        notes: 'Keep me',
        visibility: 'followers_only',
        startedAtUtc: '2026-12-29T05:00:00.000Z',
        status: 'in_progress',
      });
      await activityRepo.completeActivity(USER_A, localAct.id, {
        expectedVersion: localAct.version,
        endedAtUtc: '2026-12-29T06:00:00.000Z',
        durationSeconds: 3600,
      });
      const latestLocal = (await activityRepo.getActivityById(USER_A, localAct.id))!;
      const edited = await activityRepo.updateActivity(USER_A, localAct.id, {
        expectedVersion: latestLocal.version,
        title: 'Updated Gym',
        notes: null,
        visibility: 'only_me',
      });
      expect(edited.title).toBe('Updated Gym');
      expect(edited.notes).toBeNull();
      expect(edited.visibility).toBe('only_me');

      const deletedLocal = await activityRepo.softDeleteActivity(USER_A, localAct.id, edited.version);
      expect(deletedLocal.deletedSource).toBe('local');
      expect((await queueRepo.getSummary(USER_A)).totalUnsynced).toBe(0);

      // Synced activity delete queues DELETE job with serverVersion
      const syncedAct = await activityRepo.createActivity({
        userId: USER_A,
        clientActivityId: '55555555-5555-4555-8555-555555555555',
        sportType: 'swimming',
        title: 'Synced Swim',
        startedAtUtc: '2026-12-29T07:00:00.000Z',
        status: 'completed',
      });
      await activityRepo.recordServerSyncAcknowledgement(USER_A, syncedAct.id, {
        snapshot: {
          serverId: '66666666-6666-4666-8666-666666666666',
          clientActivityId: syncedAct.clientActivityId,
          sportType: 'swimming',
          engineType: 'indoor_manual',
          title: 'Synced Swim',
          notes: null,
          visibility: 'followers_only',
          version: 4,
          updatedAtUtc: '2026-12-29T07:30:00.000Z',
          deleted: false,
          deletedAtUtc: null,
        },
      });
      const deletedSynced = await activityRepo.softDeleteActivity(USER_A, syncedAct.id, syncedAct.version);
      expect(deletedSynced.deletedSource).toBe('local');
      const deleteJob = await queueRepo.getLatestJobForActivity(USER_A, syncedAct.id);
      expect(deleteJob?.opType).toBe('delete');
      expect(deleteJob?.expectedServerVersion).toBe(4);
    } finally {
      await db.closeAsync();
    }
  });

  it('wires ConflictReview, BUG-02 independent conflict check, Edit/Delete, and indicators across UI', () => {
    const detailSrc = readMobileFile('src/features/activity/screens/ActivityDetailScreen.tsx');
    expect(detailSrc).toContain('getOpenConflictForActivity(activityId)');
    expect(detailSrc).toContain('ActivityEditModal');
    expect(detailSrc).toContain('ConfirmDialog');
    expect(detailSrc).toContain('Review conflict');
    expect(detailSrc).toContain('disabled={hasOpenConflict || deleting}');

    const reviewSrc = readMobileFile('src/features/activity/screens/ConflictReviewScreen.tsx');
    expect(reviewSrc).toContain('resolveConflict(');
    expect(reviewSrc).toContain('dismissConflict(');
    expect(reviewSrc).toContain('LoadingState');
    expect(reviewSrc).toContain('ErrorState');
    expect(reviewSrc).toContain('EmptyState');
    expect(reviewSrc).toContain('OfflineBanner');
    expect(reviewSrc).toContain('Protected workout data');

    const homeSrc = readMobileFile('src/features/home/screens/HomeScreen.tsx');
    expect(homeSrc).toContain('countUnresolvedConflicts(openConflicts)');
    expect(homeSrc).toContain('formatConflictCountLabel');

    const notifSrc = readMobileFile('src/features/notifications/screens/NotificationsScreen.tsx');
    expect(notifSrc).toContain('notifications-conflict-card');
    expect(notifSrc).toContain('ordinaryPendingCount');

    const historySrc = readMobileFile('src/features/activity/screens/ActivityHistoryScreen.tsx');
    expect(historySrc).toContain('history-conflict-banner');
    expect(historySrc).toContain('resolveAuthoritativeSyncStatus');
    expect(historySrc).toContain("sportFilter === 'conflicts'");

    const navSrc = readMobileFile('src/navigation/RootNavigator.tsx');
    expect(navSrc).toContain('ConflictReviewScreen');
    expect(navSrc).toContain("navigation.navigate('ConflictReview', { activityId })");
  });
});
