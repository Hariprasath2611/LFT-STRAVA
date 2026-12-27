import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

jest.mock('expo-sqlite', () => ({}));

import { LocalActivityDetailRepository } from '../src/services/storage/localActivityDetailRepository';
import { LocalActivityRepository } from '../src/services/storage/localActivityRepository';
import { LocalGpsPointRepository } from '../src/services/storage/localGpsPointRepository';
import { LocalIndoorRepository } from '../src/services/storage/localIndoorRepository';
import { ACTIVITY_SQLITE_MIGRATIONS } from '../src/services/storage/migrations/activityMigrations';
import { runSqliteMigrations } from '../src/services/storage/sqlite';
import { openNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('LocalActivityDetailRepository (real Node SQLite)', () => {
  it('loads persisted outdoor GPS, gym (lb unit preserved), and swimming (yd unit preserved) details', async () => {
    const db = openNodeSqliteAdapter(':memory:');
    await runSqliteMigrations(db, ACTIVITY_SQLITE_MIGRATIONS);

    const activityRepo = new LocalActivityRepository(db);
    const gpsRepo = new LocalGpsPointRepository(db);
    const indoorRepo = new LocalIndoorRepository(db);
    const detailRepo = new LocalActivityDetailRepository(activityRepo, gpsRepo, indoorRepo);

    try {
      // 1. Outdoor GPS running activity
      const runCreated = await activityRepo.createActivity({
        userId: 'user-1',
        clientActivityId: 'cli-run-1',
        sportType: 'running',
        title: 'Park Loop',
        notes: 'Steady effort',
        visibility: 'followers_only',
        startedAtUtc: '2026-12-26T06:00:00.000Z',
        durationSeconds: 300,
        distanceMeters: 1000,
      });
      await activityRepo.transitionStatus('user-1', runCreated.id, 'in_progress', runCreated.version);
      let runVer = runCreated.version + 1;
      const runDone = await activityRepo.completeActivity('user-1', runCreated.id, {
        expectedVersion: runVer,
        endedAtUtc: '2026-12-26T06:05:00.000Z',
        durationSeconds: 300,
        distanceMeters: 1000,
        metadata: { elevationGainMeters: 12 },
      });
      runVer = runDone.version;
      await gpsRepo.insertBatch([
        {
          pointId: 'gp-1',
          sessionUuid: 'sess-run-1',
          activityId: runCreated.id,
          segmentIndex: 0,
          sequenceNo: 1,
          latitude: 12.9716,
          longitude: 77.5946,
          altitudeMeters: 900,
          horizontalAccuracyMeters: 7,
          verticalAccuracyMeters: null,
          speedMps: 3.3,
          headingDeg: 0,
          recordedAtUtc: '2026-12-26T06:00:00.000Z',
          isMocked: false,
          gapAfter: false,
          accepted: true,
          rejectionReason: null,
        },
        {
          pointId: 'gp-2',
          sessionUuid: 'sess-run-1',
          activityId: runCreated.id,
          segmentIndex: 0,
          sequenceNo: 2,
          latitude: 12.9806,
          longitude: 77.5946,
          altitudeMeters: 912,
          horizontalAccuracyMeters: 9,
          verticalAccuracyMeters: null,
          speedMps: 3.4,
          headingDeg: 0,
          recordedAtUtc: '2026-12-26T06:05:00.000Z',
          isMocked: false,
          gapAfter: false,
          accepted: true,
          rejectionReason: null,
        },
      ]);

      const runDetail = await detailRepo.loadActivityDetail('user-1', runCreated.id);
      expect(runDetail?.kind).toBe('outdoor');
      if (runDetail?.kind === 'outdoor') {
        expect(runDetail.activity.notes).toBe('Steady effort');
        expect(runDetail.activity.visibility).toBe('followers_only');
        expect(runDetail.activity.version).toBe(runVer);
        expect(runDetail.acceptedPointCount).toBe(2);
        expect(runDetail.hasRouteData).toBe(true);
        expect(runDetail.elevationGainMeters).toBe(12);
      }

      // Ownership isolation: user-2 cannot read user-1's activity
      expect(await detailRepo.loadActivityDetail('user-2', runCreated.id)).toBeNull();

      // 2. Gym workout preserving original lb unit & exercise/set ordering
      const gymCreated = await activityRepo.createActivity({
        userId: 'user-1',
        clientActivityId: 'cli-gym-1',
        sportType: 'gym',
        title: 'Upper Body',
        startedAtUtc: '2026-12-26T07:00:00.000Z',
      });
      await activityRepo.transitionStatus('user-1', gymCreated.id, 'in_progress', gymCreated.version);
      await activityRepo.completeActivity('user-1', gymCreated.id, {
        expectedVersion: gymCreated.version + 1,
        endedAtUtc: '2026-12-26T07:45:00.000Z',
        durationSeconds: 2700,
        distanceMeters: 0,
        metadata: { exerciseCount: 1, setCount: 1 },
      });
      await indoorRepo.replaceGymWorkout('sess-gym-1', gymCreated.id, [
        {
          id: 'ex-row-1',
          exerciseCatalogId: 'bench-press',
          exerciseName: 'Bench Press',
          category: 'Chest',
          exerciseOrder: 1,
          restSeconds: 90,
          notes: 'Pause at chest',
          sets: [
            {
              id: 'set-row-1',
              setOrder: 1,
              reps: 8,
              weightKg: 61.235,
              weightUnit: 'lb',
              isBodyweight: false,
              completed: true,
              notes: null,
              recordedAtUtc: '2026-12-26T07:10:00.000Z',
            },
            {
              id: 'set-row-2',
              setOrder: 2,
              reps: 6,
              weightKg: 61.235,
              weightUnit: 'lb',
              isBodyweight: false,
              completed: false,
              notes: null,
              recordedAtUtc: '2026-12-26T07:15:00.000Z',
            },
          ],
        },
      ]);

      const gymDetail = await detailRepo.loadActivityDetail('user-1', gymCreated.id);
      expect(gymDetail?.kind).toBe('gym');
      if (gymDetail?.kind === 'gym') {
        expect(gymDetail.exercises).toHaveLength(1);
        expect(gymDetail.exercises[0]?.sets[0]?.weightUnit).toBe('lb');
        expect(gymDetail.summary.completedSetCount).toBe(1);
        expect(gymDetail.summary.totalVolumeKg).toBeCloseTo(489.88, 1);
      }

      // 3. Swimming session preserving yd pool unit & lap ordering
      const swimCreated = await activityRepo.createActivity({
        userId: 'user-1',
        clientActivityId: 'cli-swim-1',
        sportType: 'swimming',
        title: 'Pool Laps',
        startedAtUtc: '2026-12-26T08:00:00.000Z',
      });
      await activityRepo.transitionStatus('user-1', swimCreated.id, 'in_progress', swimCreated.version);
      await activityRepo.completeActivity('user-1', swimCreated.id, {
        expectedVersion: swimCreated.version + 1,
        endedAtUtc: '2026-12-26T08:02:00.000Z',
        durationSeconds: 120,
        distanceMeters: 45.72,
        metadata: { poolLengthValue: 25, poolLengthUnit: 'yd', lapCount: 2 },
      });
      await indoorRepo.upsertSwimSession('sess-swim-1', swimCreated.id, 25, 'yd');
      await indoorRepo.appendSwimLap('sess-swim-1', swimCreated.id, {
        id: 'lap-1',
        lapNumber: 1,
        lapDurationSeconds: 58,
        recordedAtUtc: '2026-12-26T08:01:00.000Z',
      });
      await indoorRepo.appendSwimLap('sess-swim-1', swimCreated.id, {
        id: 'lap-2',
        lapNumber: 2,
        lapDurationSeconds: 62,
        recordedAtUtc: '2026-12-26T08:02:00.000Z',
      });

      const swimDetail = await detailRepo.loadActivityDetail('user-1', swimCreated.id);
      expect(swimDetail?.kind).toBe('swimming');
      if (swimDetail?.kind === 'swimming') {
        expect(swimDetail.poolLengthValue).toBe(25);
        expect(swimDetail.poolLengthUnit).toBe('yd');
        expect(swimDetail.laps.map((l) => l.lapNumber)).toEqual([1, 2]);
        expect(swimDetail.summary?.completedLaps).toBe(2);
      }

      // PR loader reads strictly persisted completed rows
      const prs = await detailRepo.loadPersonalRecordCandidates('user-1');
      expect(prs.some((p) => p.sportType === 'running' && p.metric === 'longest_distance')).toBe(true);
      expect(prs.some((p) => p.sportType === 'gym' && p.metric === 'highest_gym_completed_sets')).toBe(
        true,
      );
      expect(prs.some((p) => p.sportType === 'swimming' && p.metric === 'longest_swim')).toBe(true);

      // Soft-deleted tombstone and discarded activity return null
      const afterSoftDelete = await activityRepo.softDeleteActivity('user-1', runCreated.id, runVer);
      expect(afterSoftDelete.deletedAtUtc).not.toBeNull();
      expect(await detailRepo.loadActivityDetail('user-1', runCreated.id)).toBeNull();

      const disc = await activityRepo.createActivity({
        userId: 'user-1',
        clientActivityId: 'cli-disc-1',
        sportType: 'walking',
        title: 'Discarded Walk',
        startedAtUtc: '2026-12-26T09:00:00.000Z',
      });
      await activityRepo.discardActivity('user-1', disc.id, disc.version);
      expect(await detailRepo.loadActivityDetail('user-1', disc.id)).toBeNull();

      // Missing optional child rows do not crash detail loading
      const bareCycle = await activityRepo.createActivity({
        userId: 'user-1',
        clientActivityId: 'cli-cycle-bare',
        sportType: 'cycling',
        title: 'Bare Ride',
        startedAtUtc: '2026-12-26T10:00:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 12000,
      });
      await activityRepo.transitionStatus('user-1', bareCycle.id, 'in_progress', bareCycle.version);
      await activityRepo.completeActivity('user-1', bareCycle.id, {
        expectedVersion: bareCycle.version + 1,
        endedAtUtc: '2026-12-26T10:30:00.000Z',
        durationSeconds: 1800,
        distanceMeters: 12000,
      });
      const bareDetail = await detailRepo.loadActivityDetail('user-1', bareCycle.id);
      expect(bareDetail?.kind).toBe('outdoor');
      if (bareDetail?.kind === 'outdoor') {
        expect(bareDetail.hasRouteData).toBe(false);
        expect(bareDetail.elevationLossMeters).toBeNull();
        expect(bareDetail.gpsQuality).toBe('none');
      }
    } finally {
      await db.closeAsync();
    }
  });

  it('persists activity details safely across database close and reopen on disk', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lft-strava-detail-'));
    const dbFile = path.join(dir, 'test.db');

    let activityId: string;
    const db1 = openNodeSqliteAdapter(dbFile);
    try {
      await runSqliteMigrations(db1, ACTIVITY_SQLITE_MIGRATIONS);
      const actRepo = new LocalActivityRepository(db1);
      const created = await actRepo.createActivity({
        userId: 'disk-user',
        clientActivityId: 'disk-cli-1',
        sportType: 'hiking',
        title: 'Ridge Hike',
        startedAtUtc: '2026-12-26T05:00:00.000Z',
      });
      activityId = created.id;
      await actRepo.transitionStatus('disk-user', created.id, 'in_progress', created.version);
      await actRepo.completeActivity('disk-user', created.id, {
        expectedVersion: created.version + 1,
        endedAtUtc: '2026-12-26T07:00:00.000Z',
        durationSeconds: 7200,
        distanceMeters: 9500,
        metadata: { elevationGainMeters: 520 },
      });
    } finally {
      await db1.closeAsync();
    }

    const db2 = openNodeSqliteAdapter(dbFile);
    try {
      const detailRepo = new LocalActivityDetailRepository(
        new LocalActivityRepository(db2),
        new LocalGpsPointRepository(db2),
        new LocalIndoorRepository(db2),
      );
      const reloaded = await detailRepo.loadActivityDetail('disk-user', activityId);
      expect(reloaded?.kind).toBe('outdoor');
      if (reloaded?.kind === 'outdoor') {
        expect(reloaded.activity.title).toBe('Ridge Hike');
        expect(reloaded.distanceMeters).toBe(9500);
        expect(reloaded.elevationGainMeters).toBe(520);
      }
    } finally {
      await db2.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
