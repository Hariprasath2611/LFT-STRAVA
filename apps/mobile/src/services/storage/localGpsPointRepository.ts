import type { OutdoorGpsActivity } from '@lft-strava/shared';
import {
  computeElevationGainMeters,
  haversineDistanceMeters,
  type AcceptedGpsFix,
  type GpsRejectionReason,
} from '../../features/gps/gpsCalculations';
import { getSportGpsConfig } from '../../features/gps/gpsConfig';
import type { SqliteExecutor } from './sqlite';

export interface StoredGpsPoint {
  id?: number;
  pointId: string;
  sessionUuid: string;
  activityId: string | null;
  segmentIndex: number;
  sequenceNo: number;
  latitude: number;
  longitude: number;
  altitudeMeters: number | null;
  horizontalAccuracyMeters: number | null;
  verticalAccuracyMeters: number | null;
  speedMps: number | null;
  headingDeg: number | null;
  recordedAtUtc: string;
  isMocked: boolean;
  gapAfter: boolean;
  accepted: boolean;
  rejectionReason: GpsRejectionReason | null;
}

interface GpsPointRow {
  id: number;
  point_id: string | null;
  session_uuid: string;
  activity_id: string | null;
  segment_index: number;
  seq_no: number;
  lat: number;
  lng: number;
  alt_m: number | null;
  h_acc_m: number | null;
  v_acc_m: number | null;
  speed_ms: number | null;
  heading_deg: number | null;
  recorded_at_utc: string;
  is_mocked: number;
  gap_after: number;
  accepted: number;
  rejection_reason: GpsRejectionReason | null;
}

function mapRow(row: GpsPointRow): StoredGpsPoint {
  return {
    id: row.id,
    pointId: row.point_id ?? `${row.session_uuid}:${row.segment_index}:${row.seq_no}`,
    sessionUuid: row.session_uuid,
    activityId: row.activity_id,
    segmentIndex: row.segment_index,
    sequenceNo: row.seq_no,
    latitude: row.lat,
    longitude: row.lng,
    altitudeMeters: row.alt_m,
    horizontalAccuracyMeters: row.h_acc_m,
    verticalAccuracyMeters: row.v_acc_m,
    speedMps: row.speed_ms,
    headingDeg: row.heading_deg,
    recordedAtUtc: row.recorded_at_utc,
    isMocked: row.is_mocked === 1,
    gapAfter: row.gap_after === 1,
    accepted: row.accepted === 1,
    rejectionReason: row.rejection_reason,
  };
}

export interface RecomputedGpsSessionStats {
  totalStoredCount: number;
  acceptedCount: number;
  rejectedCount: number;
  distanceMeters: number;
  elevationGainMeters: number;
  lastSegmentIndex: number;
  nextSequenceNo: number;
  lastAcceptedFix: AcceptedGpsFix | null;
}

/**
 * Batched, idempotent SQLite persistence for outdoor GPS observations and accepted points.
 * Reuses the single `lft_strava_local.db` database via SqliteExecutor.
 */
export class LocalGpsPointRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async insertBatch(points: readonly StoredGpsPoint[]): Promise<{ inserted: number }> {
    if (points.length === 0) {
      return { inserted: 0 };
    }

    let inserted = 0;
    await this.db.withTransactionAsync(async () => {
      for (const p of points) {
        const res = await this.db.runAsync(
          `INSERT OR IGNORE INTO local_gps_points (
             point_id, session_uuid, activity_id, segment_index, seq_no,
             lat, lng, alt_m, h_acc_m, v_acc_m, speed_ms, heading_deg,
             recorded_at_utc, is_mocked, gap_after, accepted, rejection_reason
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.pointId,
            p.sessionUuid,
            p.activityId,
            p.segmentIndex,
            p.sequenceNo,
            p.latitude,
            p.longitude,
            p.altitudeMeters,
            p.horizontalAccuracyMeters,
            p.verticalAccuracyMeters,
            p.speedMps,
            p.headingDeg,
            p.recordedAtUtc,
            p.isMocked ? 1 : 0,
            p.gapAfter ? 1 : 0,
            p.accepted ? 1 : 0,
            p.rejectionReason,
          ],
        );
        inserted += res.changes;
      }
    });

    return { inserted };
  }

  async listBySession(
    sessionUuid: string,
    options: { acceptedOnly?: boolean } = {},
  ): Promise<StoredGpsPoint[]> {
    const filter = options.acceptedOnly ? 'AND accepted = 1' : '';
    const rows = await this.db.getAllAsync<GpsPointRow>(
      `SELECT * FROM local_gps_points
       WHERE session_uuid = ? ${filter}
       ORDER BY segment_index ASC, seq_no ASC`,
      [sessionUuid],
    );
    return rows.map(mapRow);
  }

  async listByActivity(
    activityId: string,
    options: { acceptedOnly?: boolean } = {},
  ): Promise<StoredGpsPoint[]> {
    const filter = options.acceptedOnly ? 'AND accepted = 1' : '';
    const rows = await this.db.getAllAsync<GpsPointRow>(
      `SELECT * FROM local_gps_points
       WHERE activity_id = ? ${filter}
       ORDER BY segment_index ASC, seq_no ASC`,
      [activityId],
    );
    return rows.map(mapRow);
  }

  async associateSessionWithActivity(sessionUuid: string, activityId: string): Promise<number> {
    const res = await this.db.runAsync(
      `UPDATE local_gps_points SET activity_id = ? WHERE session_uuid = ?`,
      [activityId, sessionUuid],
    );
    return res.changes;
  }

  async countBySession(sessionUuid: string): Promise<{ total: number; accepted: number }> {
    const row = await this.db.getFirstAsync<{ total: number; accepted: number | null }>(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN accepted = 1 THEN 1 ELSE 0 END) AS accepted
       FROM local_gps_points
       WHERE session_uuid = ?`,
      [sessionUuid],
    );
    return {
      total: Number(row?.total ?? 0),
      accepted: Number(row?.accepted ?? 0),
    };
  }

  async deleteBySession(sessionUuid: string): Promise<number> {
    const res = await this.db.runAsync(
      `DELETE FROM local_gps_points WHERE session_uuid = ?`,
      [sessionUuid],
    );
    return res.changes;
  }

  /**
   * Recomputes exact cumulative accepted distance & elevation gain from committed SQLite rows.
   * Distance is summed strictly WITHIN contiguous segments (never across pause/resume boundaries).
   */
  async recomputeSessionStats(
    sessionUuid: string,
    sportType: OutdoorGpsActivity,
  ): Promise<RecomputedGpsSessionStats> {
    const allPoints = await this.listBySession(sessionUuid, { acceptedOnly: false });
    const accepted = allPoints.filter((p) => p.accepted);
    const config = getSportGpsConfig(sportType);

    let distanceMeters = 0;
    let prevInSegment: StoredGpsPoint | null = null;
    const altitudes: (number | null)[] = [];

    for (const point of accepted) {
      altitudes.push(point.altitudeMeters);
      if (prevInSegment && prevInSegment.segmentIndex === point.segmentIndex && !prevInSegment.gapAfter) {
        distanceMeters += haversineDistanceMeters(
          prevInSegment.latitude,
          prevInSegment.longitude,
          point.latitude,
          point.longitude,
        );
      }
      prevInSegment = point;
    }

    const lastAny = allPoints[allPoints.length - 1] ?? null;
    const lastAccepted = accepted[accepted.length - 1] ?? null;

    return {
      totalStoredCount: allPoints.length,
      acceptedCount: accepted.length,
      rejectedCount: allPoints.length - accepted.length,
      distanceMeters,
      elevationGainMeters: computeElevationGainMeters(altitudes, config.elevationHysteresisMeters),
      lastSegmentIndex: lastAny ? lastAny.segmentIndex : 0,
      nextSequenceNo: lastAny ? lastAny.sequenceNo + 1 : 0,
      lastAcceptedFix: lastAccepted
        ? {
            latitude: lastAccepted.latitude,
            longitude: lastAccepted.longitude,
            altitudeMeters: lastAccepted.altitudeMeters,
            horizontalAccuracyMeters: lastAccepted.horizontalAccuracyMeters,
            verticalAccuracyMeters: lastAccepted.verticalAccuracyMeters,
            speedMps: lastAccepted.speedMps,
            headingDeg: lastAccepted.headingDeg,
            timestampUtc: lastAccepted.recordedAtUtc,
            timestampMs: Date.parse(lastAccepted.recordedAtUtc),
            isMocked: lastAccepted.isMocked,
          }
        : null,
    };
  }
}
