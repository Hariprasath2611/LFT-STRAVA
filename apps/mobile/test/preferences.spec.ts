import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  LBS_PER_KG,
  kgToLbs,
  lbsToKg,
  type PreferencesResponse,
  type UpdatePreferencesRequest,
} from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));

import {
  convertWeightToKg,
  formatWeightInputValue,
  formatWeightValue,
} from '../src/features/indoor/gymDomain';
import { purgeUserLocalData } from '../src/services/storage/localAccountCleanup';
import { LocalPreferencesRepository } from '../src/services/storage/localPreferencesRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { getSqliteMigrationVersion, runSqliteMigrations } from '../src/services/storage/sqlite';
import { syncUserPreferences } from '../src/services/sync/preferencesSync';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

const USER_A = 'user-pref-a';
const USER_B = 'user-pref-b';

function makeRemote(overrides: Partial<PreferencesResponse> = {}): PreferencesResponse {
  return {
    distanceUnit: 'km',
    elevationUnit: 'm',
    gymMassUnit: 'kg',
    reduceMotion: false,
    notificationsEnabled: true,
    timezone: 'UTC',
    updatedAtUtc: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 11.3: SQLite v8 preferences, offline sync, conflicts & kg/lb precision', () => {
  it('applies v8 migration cleanly, enforces CHECK constraints, persists across reopen, and isolates users', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lft-pref-'));
    const dbFile = path.join(dir, 'prefs.sqlite');
    let db = openNodeSqliteAdapter(dbFile);
    try {
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9,
      ]);
      expect(await getSqliteMigrationVersion(db)).toBe(9);
      expect(await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS)).toEqual([]);

      // CHECK constraints reject invalid enum values
      await expect(
        db.runAsync(
          `INSERT INTO local_preferences (user_id, gym_mass_unit, updated_at_utc)
           VALUES ('bad', 'stone', '2026-12-30T10:00:00.000Z')`,
        ),
      ).rejects.toThrow(/CHECK constraint failed/);

      const repo1 = new LocalPreferencesRepository(db);
      const savedA = await repo1.saveLocalUpdate(
        USER_A,
        {
          distanceUnit: 'mi',
          gymMassUnit: 'lb',
          reduceMotion: true,
          notificationsEnabled: false,
          hideRouteStartEnd: false,
          maskRadiusM: 1000,
        },
        '2026-12-30T10:05:00.000Z',
      );
      expect(savedA.changed).toBe(true);
      expect(savedA.syncedFieldChanged).toBe(true);
      expect(savedA.record.dirty).toBe(true);

      // No-op update skips DB write and does not bump timestamp
      const noop = await repo1.saveLocalUpdate(
        USER_A,
        { distanceUnit: 'mi', gymMassUnit: 'lb' },
        '2026-12-30T10:10:00.000Z',
      );
      expect(noop.changed).toBe(false);
      expect(noop.record.updatedAtUtc).toBe('2026-12-30T10:05:00.000Z');

      // Local-only privacy update for User B does not mark backend preference dirty
      const savedB = await repo1.saveLocalUpdate(
        USER_B,
        { hideRouteStartEnd: false, maskRadiusM: 200 },
        '2026-12-30T10:06:00.000Z',
      );
      expect(savedB.changed).toBe(true);
      expect(savedB.syncedFieldChanged).toBe(false);
      expect(savedB.record.dirty).toBe(false);

      // Simulate restart by closing and reopening file-backed database
      await db.closeAsync();
      db = openNodeSqliteAdapter(dbFile);
      const repo2 = new LocalPreferencesRepository(db);

      const reloadedA = await repo2.get(USER_A);
      const reloadedB = await repo2.get(USER_B);
      expect(reloadedA).toMatchObject({
        userId: USER_A,
        distanceUnit: 'mi',
        gymMassUnit: 'lb',
        reduceMotion: true,
        notificationsEnabled: false,
        hideRouteStartEnd: false,
        maskRadiusM: 1000,
        dirty: true,
      });
      expect(reloadedB).toMatchObject({
        userId: USER_B,
        distanceUnit: 'km',
        gymMassUnit: 'kg',
        hideRouteStartEnd: false,
        maskRadiusM: 200,
        dirty: false,
      });

      // Remote snapshot preserves local-only privacy settings
      const afterRemote = await repo2.applyRemoteSnapshot(
        USER_A,
        makeRemote({ distanceUnit: 'km', gymMassUnit: 'kg', updatedAtUtc: '2026-12-30T11:00:00.000Z' }),
        '2026-12-30T11:00:05.000Z',
      );
      expect(afterRemote.distanceUnit).toBe('km');
      expect(afterRemote.dirty).toBe(false);
      expect(afterRemote.hideRouteStartEnd).toBe(false);
      expect(afterRemote.maskRadiusM).toBe(1000);

      // purgeUserLocalData deletes only User A's preferences
      const purged = await purgeUserLocalData(db, USER_A);
      expect(purged.preferencesDeleted).toBe(1);
      expect(await repo2.get(USER_A)).toBeNull();
      expect(await repo2.get(USER_B)).not.toBeNull();
    } finally {
      await db.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles offline-first sync, conflict rules, and mid-flight edits deterministically', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    try {
      await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
      const repo = new LocalPreferencesRepository(db);

      // 1. Missing local row pulls remote cleanly
      const pullRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () => makeRemote({ gymMassUnit: 'lb', distanceUnit: 'mi' }),
          updateMine: async () => {
            throw new Error('Should not PATCH during clean pull');
          },
        },
        nowUtc: () => '2026-12-30T10:01:00.000Z',
      });
      expect(pullRes.outcome).toBe('pulled');
      expect(pullRes.record?.gymMassUnit).toBe('lb');
      expect(pullRes.record?.dirty).toBe(false);

      // 2. Identical clean state returns in_sync
      const inSyncRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () => makeRemote({ gymMassUnit: 'lb', distanceUnit: 'mi' }),
          updateMine: async () => {
            throw new Error('Should not PATCH when in_sync');
          },
        },
      });
      expect(inSyncRes.outcome).toBe('in_sync');

      // 3. Offline edit stays dirty when GET fails
      await repo.saveLocalUpdate(
        USER_A,
        { reduceMotion: true },
        '2026-12-30T10:05:00.000Z',
      );
      const offlineRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () => {
            throw new Error('Network offline');
          },
          updateMine: async () => makeRemote(),
        },
      });
      expect(offlineRes.outcome).toBe('offline_error');
      expect(offlineRes.record?.dirty).toBe(true);
      expect(offlineRes.record?.reduceMotion).toBe(true);

      // 4. Newer dirty local preference is NOT overwritten by older server response -> pushes PATCH
      let capturedPatch: UpdatePreferencesRequest | null = null;
      const pushRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () =>
            makeRemote({
              reduceMotion: false,
              updatedAtUtc: '2026-12-30T10:00:00.000Z', // older than local 10:05:00
            }),
          updateMine: async (patch) => {
            capturedPatch = patch;
            return makeRemote({
              ...patch,
              updatedAtUtc: '2026-12-30T10:06:00.000Z',
            });
          },
        },
      });
      expect(pushRes.outcome).toBe('pushed');
      expect(capturedPatch).toMatchObject({ reduceMotion: true, gymMassUnit: 'lb' });
      expect(pushRes.record?.dirty).toBe(false);
      expect(pushRes.record?.updatedAtUtc).toBe('2026-12-30T10:06:00.000Z');

      // 5. Dirty local edit with strictly newer server timestamp adopts server cleanly
      await repo.saveLocalUpdate(
        USER_A,
        { notificationsEnabled: false },
        '2026-12-30T10:10:00.000Z',
      );
      const serverNewerRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () =>
            makeRemote({
              notificationsEnabled: true,
              gymMassUnit: 'kg',
              updatedAtUtc: '2026-12-30T10:20:00.000Z', // strictly newer than 10:10:00
            }),
          updateMine: async () => {
            throw new Error('Should adopt strictly newer server row');
          },
        },
      });
      expect(serverNewerRes.outcome).toBe('resolved_server_newer');
      expect(serverNewerRes.record?.notificationsEnabled).toBe(true);
      expect(serverNewerRes.record?.gymMassUnit).toBe('kg');
      expect(serverNewerRes.record?.dirty).toBe(false);

      // 6. Mid-flight edit during PATCH keeps dirty=1 and preserves latest local value
      await repo.saveLocalUpdate(
        USER_A,
        { gymMassUnit: 'lb' },
        '2026-12-30T10:30:00.000Z',
      );
      const midflightRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () =>
            makeRemote({ updatedAtUtc: '2026-12-30T10:20:00.000Z' }),
          updateMine: async () => {
            // Simulate user toggling distanceUnit while PATCH is in flight
            await repo.saveLocalUpdate(
              USER_A,
              { distanceUnit: 'km', notificationsEnabled: false },
              '2026-12-30T10:30:05.000Z',
            );
            return makeRemote({
              gymMassUnit: 'lb',
              updatedAtUtc: '2026-12-30T10:30:02.000Z',
            });
          },
        },
      });
      expect(midflightRes.outcome).toBe('kept_midflight_edit');
      expect(midflightRes.record?.dirty).toBe(true);
      expect(midflightRes.record?.notificationsEnabled).toBe(false);
      expect(midflightRes.record?.updatedAtUtc).toBe('2026-12-30T10:30:05.000Z');

      // 7. Failed PATCH leaves row dirty for retry
      const patchFailRes = await syncUserPreferences({
        userId: USER_A,
        repo,
        api: {
          getMine: async () =>
            makeRemote({ updatedAtUtc: '2026-12-30T10:20:00.000Z' }),
          updateMine: async () => {
            throw new Error('Server 503');
          },
        },
      });
      expect(patchFailRes.outcome).toBe('offline_error');
      expect(patchFailRes.record?.dirty).toBe(true);
    } finally {
      await db.closeAsync();
    }
  });

  it('uses exact LBS_PER_KG constant with zero cumulative drift when toggling kg/lb display', () => {
    expect(LBS_PER_KG).toBe(2.20462262185);

    const canonicalKg = 100;
    // Formatting in lb then kg repeatedly never mutates canonical stored weight
    expect(formatWeightValue(canonicalKg, 'kg')).toBe('100 kg');
    expect(formatWeightValue(canonicalKg, 'lb')).toBe('220.5 lb');
    expect(formatWeightInputValue(canonicalKg, 'lb')).toBe('220.5');
    expect(formatWeightInputValue(canonicalKg, 'kg')).toBe('100');
    expect(formatWeightInputValue(0, 'lb')).toBe('0');

    // Direct kg -> lb -> kg conversion stays mathematically tight
    expect(lbsToKg(kgToLbs(canonicalKg))).toBeCloseTo(canonicalKg, 10);

    // Storing a set entered as 225 lb stores canonical kg accurately
    const storedKg = convertWeightToKg(225, 'lb');
    expect(storedKg).toBeCloseTo(102.058, 3);
    expect(formatWeightValue(storedKg, 'lb')).toBe('225 lb');
    expect(formatWeightValue(storedKg, 'kg')).toBe('102.1 kg');
  });
});
