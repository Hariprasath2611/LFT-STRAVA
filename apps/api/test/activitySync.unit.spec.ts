import { computeActivityPayloadHash } from '../src/modules/activities/services/activity-sync.service';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  SyncActivityEnvelopeDto,
  SyncGpsBatchDto,
  SyncSwimDetailsDto,
} from '../src/modules/activities/dto/activity-sync.dto';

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
});
