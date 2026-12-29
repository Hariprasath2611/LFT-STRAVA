import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { LocationPermissionStatus, OutdoorGpsActivity } from '@lft-strava/shared';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-location', () => ({}));
jest.mock('expo-task-manager', () => ({}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import type { RawGpsFix } from '../src/features/gps/gpsCalculations';
import type { LocationProviderAdapter } from '../src/features/gps/locationProvider';
import {
  ActiveSessionExistsError,
  LocationUnavailableError,
  OutdoorGpsEngine,
} from '../src/features/gps/outdoorGpsEngine';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

class MockLocationProvider implements LocationProviderAdapter {
  permission: LocationPermissionStatus = 'granted_background';
  servicesEnabled = true;
  started = false;
  lastOnFix: ((fix: RawGpsFix) => void) | null = null;
  lastOnError: ((msg: string) => void) | null = null;

  async checkPermission(): Promise<LocationPermissionStatus> {
    return this.permission;
  }
  async requestPermission(background: boolean): Promise<LocationPermissionStatus> {
    if (this.permission === 'denied' || this.permission === 'permanently_denied') {
      return this.permission;
    }
    return background ? 'granted_background' : 'granted_foreground';
  }
  async isLocationServicesEnabled(): Promise<boolean> {
    return this.servicesEnabled;
  }
  async startTracking(
    _config: unknown,
    _notification: unknown,
    onFix: (fix: RawGpsFix) => void,
    onError: (msg: string) => void,
  ): Promise<{ backgroundActive: boolean }> {
    this.started = true;
    this.lastOnFix = onFix;
    this.lastOnError = onError;
    return { backgroundActive: this.permission === 'granted_background' };
  }
  async stopTracking(): Promise<void> {
    this.started = false;
    this.lastOnFix = null;
  }
}

describe('OutdoorGpsEngine integration tests (deterministic mock GPS + real SQLite)', () => {
  it('records running with pause/resume gap safety, batch flush, preserves GPS points on finish, and queues sync', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const activityRepo = new LocalActivityRepository(db);
    const gpsPointRepo = new LocalGpsPointRepository(db);
    const provider = new MockLocationProvider();

    let monoMs = 1_000;
    let utcMs = Date.parse('2026-12-26T06:00:00.000Z');
    const engine = new OutdoorGpsEngine({
      userId: 'user-gps-1',
      activityRepo,
      gpsPointRepo,
      locationProvider: provider,
      nowMonotonicMs: () => monoMs,
      nowUtc: () => new Date(utcMs),
    });

    try {
      const started = await engine.startSession('running', 'sess-run-1');
      expect(started.status).toBe('in_progress');
      expect(started.backgroundActive).toBe(true);
      expect(provider.started).toBe(true);

      // Duplicate simultaneous session blocked
      await expect(engine.startSession('walking', 'sess-dup-2')).rejects.toThrow(
        ActiveSessionExistsError,
      );

      // Feed 3 valid points + 1 poor-accuracy diagnostic fix + 1 valid point (flushes batch of 5!)
      await engine.ingestRawSample({
        latitude: 13.0827,
        longitude: 80.2707,
        altitudeMeters: 10,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:00:00.000Z',
      });
      monoMs += 5000;
      utcMs += 5000;
      await engine.ingestRawSample({
        latitude: 13.08285,
        longitude: 80.2707,
        altitudeMeters: 11,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:00:05.000Z',
      });
      monoMs += 5000;
      utcMs += 5000;
      await engine.ingestRawSample({
        latitude: 13.083,
        longitude: 80.2707,
        altitudeMeters: 15,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:00:10.000Z',
      });
      // Rejected poor accuracy fix (must NOT add distance, MUST be kept as diagnostic row)
      await engine.ingestRawSample({
        latitude: 13.095,
        longitude: 80.28,
        horizontalAccuracyMeters: 80,
        timestampUtc: '2026-12-26T06:00:12.000Z',
      });
      monoMs += 5000;
      utcMs += 5000;
      await engine.ingestRawSample({
        latitude: 13.08315,
        longitude: 80.2707,
        altitudeMeters: 16,
        horizontalAccuracyMeters: 5,
        timestampUtc: '2026-12-26T06:00:15.000Z',
      });

      const beforePause = await engine.getSnapshot('sess-run-1');
      expect(beforePause?.pointCount).toBe(4);
      expect(beforePause?.rejectedPointCount).toBe(1);
      expect(beforePause?.distanceMeters).toBeGreaterThan(45);
      expect(beforePause?.distanceMeters).toBeLessThan(55);

      // Pause — time & distance must NOT grow during pause
      await engine.pauseSession('sess-run-1');
      expect(provider.started).toBe(false);
      monoMs += 60_000;
      utcMs += 60_000;
      const whilePaused = await engine.getSnapshot('sess-run-1');
      expect(whilePaused?.status).toBe('paused');
      expect(whilePaused?.elapsedSeconds).toBe(15);
      expect(whilePaused?.pausedSeconds).toBe(60);

      // Resume far away (simulating paused transit) — must NOT add straight-line jump!
      await engine.resumeSession('sess-run-1');
      await engine.ingestRawSample({
        latitude: 13.09,
        longitude: 80.29,
        altitudeMeters: 16,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:01:15.000Z',
      });
      monoMs += 10_000;
      utcMs += 10_000;
      await engine.ingestRawSample({
        latitude: 13.0902,
        longitude: 80.29,
        altitudeMeters: 17,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T06:01:25.000Z',
      });

      const finished = await engine.finishSession('sess-run-1');
      expect(finished.snapshot.status).toBe('completed');
      expect(finished.snapshot.elapsedSeconds).toBe(25);
      expect(finished.snapshot.distanceMeters).toBeGreaterThan(65);
      expect(finished.snapshot.distanceMeters).toBeLessThan(85);
      expect(finished.points).toHaveLength(6);

      // Verify GPS points survived deletion of local_active_session (v3 migration fix!)
      expect(await activityRepo.getActiveSession('user-gps-1')).toBeNull();
      const allStored = await gpsPointRepo.listByActivity(finished.snapshot.activityId);
      expect(allStored).toHaveLength(7); // 6 accepted + 1 rejected diagnostic
      expect(allStored.filter((p) => !p.accepted)[0]?.rejectionReason).toBe('poor_accuracy');

      // Verify activity sits in sync_queue as pending (never falsely marked synced!)
      const savedActivity = await activityRepo.getActivityById(
        'user-gps-1',
        finished.snapshot.activityId,
      );
      expect(savedActivity?.status).toBe('completed');
      expect(savedActivity?.syncStatus).toBe('pending');
      expect((await activityRepo.getSyncQueueSummary('user-gps-1')).pending).toBe(1);
    } finally {
      await db.closeAsync();
    }
  });

  it('supports walking, cycling, and hiking cleanly through the exact same engine, plus discard & permission guards', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);
    const activityRepo = new LocalActivityRepository(db);
    const gpsPointRepo = new LocalGpsPointRepository(db);
    const provider = new MockLocationProvider();

    const engine = new OutdoorGpsEngine({
      userId: 'user-multi',
      activityRepo,
      gpsPointRepo,
      locationProvider: provider,
    });

    try {
      // Denied permission guard
      provider.permission = 'denied';
      await expect(engine.startSession('walking', 'sess-denied')).rejects.toThrow(
        LocationUnavailableError,
      );

      // Disabled GPS services guard
      provider.permission = 'granted_foreground';
      provider.servicesEnabled = false;
      await expect(engine.startSession('walking', 'sess-off')).rejects.toThrow(
        LocationUnavailableError,
      );

      provider.servicesEnabled = true;

      // Walking, cycling, hiking reuse the exact same engine
      const sports: OutdoorGpsActivity[] = ['walking', 'cycling', 'hiking'];
      for (const sport of sports) {
        const sId = `sess-${sport}`;
        const snap = await engine.startSession(sport, sId);
        expect(snap.sportType).toBe(sport);
        if (sport === 'hiking') {
          await engine.discardSession(sId);
          expect((await gpsPointRepo.countBySession(sId)).total).toBe(0);
        } else {
          await engine.finishSession(sId);
        }
      }

      const history = await activityRepo.listActivities('user-multi');
      expect(history.map((a) => a.sportType).sort()).toEqual(['cycling', 'walking']);
    } finally {
      await db.closeAsync();
    }
  });

  it('recovers partially persisted GPS points and pauses interrupted session after disk close & reopen', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'lft-strava-gps-'));
    const dbPath = path.join(tempDir, 'gps-recovery.db');

    try {
      const db1 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db1, ACTIVITY_SQLITE_MIGRATIONS);
      const repo1 = new LocalActivityRepository(db1);
      const gps1 = new LocalGpsPointRepository(db1);
      const provider1 = new MockLocationProvider();

      let mono1 = 5000;
      const engine1 = new OutdoorGpsEngine({
        userId: 'user-rec',
        activityRepo: repo1,
        gpsPointRepo: gps1,
        locationProvider: provider1,
        nowMonotonicMs: () => mono1,
        nowUtc: () => new Date('2026-12-26T08:00:00.000Z'),
      });

      await engine1.startSession('running', 'sess-crash-gps');
      await engine1.ingestRawSample({
        latitude: 13.0827,
        longitude: 80.2707,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T08:00:00.000Z',
      });
      mono1 += 10_000;
      await engine1.ingestRawSample({
        latitude: 13.083,
        longitude: 80.2707,
        horizontalAccuracyMeters: 4,
        timestampUtc: '2026-12-26T08:00:10.000Z',
      });
      // Explicit flush simulates a previously committed batch before sudden process kill.
      await engine1.flushBuffer();
      // Duplicate insert ignored safely by UNIQUE point_id / (session_uuid, segment_index, seq_no)
      const dupCheck = await gps1.insertBatch(await gps1.listBySession('sess-crash-gps'));
      expect(dupCheck.inserted).toBe(0);
      await db1.closeAsync();

      // Reopen fresh from disk (cold restart)
      const db2 = openNodeSqliteAdapter(dbPath);
      await runSqliteMigrations(db2, ACTIVITY_SQLITE_MIGRATIONS);
      const repo2 = new LocalActivityRepository(db2);
      const gps2 = new LocalGpsPointRepository(db2);
      const provider2 = new MockLocationProvider();
      const engine2 = new OutdoorGpsEngine({
        userId: 'user-rec',
        activityRepo: repo2,
        gpsPointRepo: gps2,
        locationProvider: provider2,
      });

      const restored = await engine2.restoreInterruptedSession('sess-crash-gps');
      expect(restored).not.toBeNull();
      expect(restored?.status).toBe('paused');
      expect(restored?.pointCount).toBe(2);
      expect(restored?.distanceMeters).toBeGreaterThan(30);
      expect(restored?.distanceMeters).toBeLessThan(38);

      // Never auto-completed on recovery!
      const act = await repo2.getActivityById('user-rec', restored!.activityId);
      expect(act?.status).toBe('paused');
      expect(act?.clientActivityId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      await db2.closeAsync();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
