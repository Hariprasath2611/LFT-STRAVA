import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  buildCanonicalActivityIdentityKey,
  getTrackingEngineForActivity,
  type ActivitySyncStatusResponse,
  type SyncActivityAckResponse,
  type SyncDetailsAckResponse,
  type SyncGpsBatchResponse,
} from '@lft-strava/shared';
import { DatabaseError } from '../../../database/database.errors';
import { DatabaseService } from '../../../database/database.service';
import { AppLoggerService } from '../../../logger/app-logger.service';
import type {
  SyncActivityEnvelopeDto,
  SyncGpsBatchDto,
  SyncGymDetailsDto,
  SyncSwimDetailsDto,
} from '../dto/activity-sync.dto';
import {
  ActivitySyncRepository,
  type SyncedActivityRow,
} from '../repositories/activity-sync.repository';

const METERS_PER_YARD = 0.9144;

export function computeActivityPayloadHash(input: {
  sportType: SyncActivityEnvelopeDto['sportType'];
  engineType: SyncActivityEnvelopeDto['engineType'];
  startedAtUtc: string;
}): string {
  const canonical = buildCanonicalActivityIdentityKey(input);
  return createHash('sha256').update(canonical).digest('hex');
}

function toEnvelopeAck(row: SyncedActivityRow, deduplicated: boolean): SyncActivityAckResponse {
  return {
    serverId: row.id,
    clientActivityId: row.client_activity_id,
    sportType: row.sport_type,
    engineType: row.engine_type,
    serverVersion: row.version,
    processingStatus: row.processing_status,
    deduplicated,
    gpsSyncedPointCount: row.gps_synced_point_count,
    updatedAtUtc: row.updated_at.toISOString(),
  };
}

@Injectable()
export class ActivitySyncService {
  constructor(
    private readonly database: DatabaseService,
    private readonly syncRepo: ActivitySyncRepository,
    private readonly logger: AppLoggerService,
  ) {}

  async upsertActivityEnvelope(
    userId: string,
    dto: SyncActivityEnvelopeDto,
  ): Promise<{ response: SyncActivityAckResponse; created: boolean }> {
    const expectedEngine = getTrackingEngineForActivity(dto.sportType);
    if (dto.engineType !== expectedEngine) {
      throw new BadRequestException(
        `Sport "${dto.sportType}" requires engine "${expectedEngine}", not "${dto.engineType}".`,
      );
    }

    const startMs = Date.parse(dto.startedAtUtc);
    const endMs = Date.parse(dto.endedAtUtc);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      throw new BadRequestException('endedAtUtc must be a valid UTC timestamp on or after startedAtUtc.');
    }

    const payloadHash = computeActivityPayloadHash({
      sportType: dto.sportType,
      engineType: dto.engineType,
      startedAtUtc: dto.startedAtUtc,
    });

    const existing = await this.syncRepo.findByClientActivityId(userId, dto.clientActivityId);
    if (existing) {
      return {
        response: this.resolveExistingOrThrowConflict(existing, payloadHash),
        created: false,
      };
    }

    try {
      const inserted = await this.database.withTransaction((client) =>
        this.syncRepo.insertActivityEnvelope(
          {
            userId,
            clientActivityId: dto.clientActivityId,
            sportType: dto.sportType,
            engineType: dto.engineType,
            title: dto.title.trim(),
            notes: dto.notes?.trim() ? dto.notes.trim() : null,
            startedAtUtc: new Date(startMs).toISOString(),
            endedAtUtc: new Date(endMs).toISOString(),
            localTimezone: dto.localTimezone?.trim() || 'UTC',
            elapsedSeconds: dto.durationSeconds,
            movingSeconds: dto.movingSeconds ?? dto.durationSeconds,
            distanceMeters: dto.sportType === 'gym' ? 0 : dto.distanceMeters,
            elevationGainMeters:
              dto.engineType === 'outdoor_gps' ? (dto.elevationGainMeters ?? null) : null,
            avgSpeedMps: dto.avgSpeedMps ?? null,
            visibility: dto.visibility ?? 'followers_only',
            processingStatus: 'uploading',
            payloadHash,
          },
          client,
        ),
      );

      this.logger.info(
        'Activity envelope synced',
        { userId, activityId: inserted.id, sportType: inserted.sport_type },
        'ActivitySyncService',
      );
      return { response: toEnvelopeAck(inserted, false), created: true };
    } catch (error) {
      // Handle concurrent duplicate race safely: re-read committed winner in a fresh query.
      if (error instanceof DatabaseError && error.code === 'UNIQUE_VIOLATION') {
        const winner = await this.syncRepo.findByClientActivityId(userId, dto.clientActivityId);
        if (winner) {
          return {
            response: this.resolveExistingOrThrowConflict(winner, payloadHash),
            created: false,
          };
        }
      }
      throw error;
    }
  }

  private resolveExistingOrThrowConflict(
    existing: SyncedActivityRow,
    incomingHash: string,
  ): SyncActivityAckResponse {
    if (existing.deleted_at_utc !== null) {
      throw new ConflictException({
        error: 'ACTIVITY_DELETED',
        message: 'This activity was already deleted on the server.',
      });
    }
    if (existing.payload_hash && existing.payload_hash !== incomingHash) {
      throw new ConflictException({
        error: 'IDEMPOTENCY_CONFLICT',
        message: 'clientActivityId was already used for a different activity payload.',
      });
    }
    return toEnvelopeAck(existing, true);
  }

  async uploadGpsBatch(
    userId: string,
    activityId: string,
    dto: SyncGpsBatchDto,
  ): Promise<SyncGpsBatchResponse> {
    const activity = await this.syncRepo.findByIdForUser(userId, activityId);
    if (!activity) {
      throw new NotFoundException('Activity not found.');
    }
    if (activity.engine_type !== 'outdoor_gps') {
      throw new BadRequestException(
        `GPS trackpoints are not allowed for indoor sport "${activity.sport_type}".`,
      );
    }

    for (const p of dto.points) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) {
        throw new BadRequestException('GPS coordinates must be finite numbers.');
      }
      if (Number.isNaN(Date.parse(p.recordedAtUtc))) {
        throw new BadRequestException('Every GPS point must contain a valid recordedAtUtc timestamp.');
      }
    }

    const result = await this.database.withTransaction(async (client) => {
      const { insertedCount } = await this.syncRepo.insertGpsPointsBatch(
        activity.id,
        dto.points,
        client,
      );
      const recomputed = await this.syncRepo.recomputeRouteFromGpsPoints(
        activity.id,
        {
          isFinalBatch: dto.isFinalBatch,
          avgHorizontalAccuracyMeters: dto.avgHorizontalAccuracyMeters,
          gpsGapCount: dto.gpsGapCount,
        },
        client,
      );
      return { insertedCount, ...recomputed };
    });

    // Never log raw GPS coordinates.
    this.logger.info(
      'GPS batch synced',
      {
        userId,
        activityId: activity.id,
        receivedCount: dto.points.length,
        insertedCount: result.insertedCount,
        totalSyncedPoints: result.totalSyncedPoints,
      },
      'ActivitySyncService',
    );

    return {
      activityId: activity.id,
      receivedCount: dto.points.length,
      insertedCount: result.insertedCount,
      duplicateCount: dto.points.length - result.insertedCount,
      totalSyncedPoints: result.totalSyncedPoints,
      rawLengthMeters: result.rawLengthMeters,
      processingStatus: result.processingStatus,
    };
  }

  async syncGymDetails(
    userId: string,
    activityId: string,
    dto: SyncGymDetailsDto,
  ): Promise<SyncDetailsAckResponse> {
    const activity = await this.syncRepo.findByIdForUser(userId, activityId);
    if (!activity) {
      throw new NotFoundException('Activity not found.');
    }
    if (activity.sport_type !== 'gym') {
      throw new BadRequestException('Gym workout details can only be synced to gym activities.');
    }

    // Validate unique ordering and completed-set constraints before touching DB.
    const exerciseOrders = new Set<number>();
    for (const ex of dto.exercises) {
      if (exerciseOrders.has(ex.exerciseOrder)) {
        throw new BadRequestException(`Duplicate exerciseOrder: ${ex.exerciseOrder}.`);
      }
      exerciseOrders.add(ex.exerciseOrder);

      const setOrders = new Set<number>();
      for (const s of ex.sets) {
        if (setOrders.has(s.setOrder)) {
          throw new BadRequestException(
            `Duplicate setOrder ${s.setOrder} in exercise ${ex.exerciseOrder}.`,
          );
        }
        setOrders.add(s.setOrder);
        if (s.completed && s.reps <= 0) {
          throw new BadRequestException(
            `Completed set ${s.setOrder} in exercise ${ex.exerciseOrder} must have at least 1 rep.`,
          );
        }
        if (!Number.isFinite(s.weightKg) || s.weightKg < 0) {
          throw new BadRequestException('Set weightKg must be a finite non-negative number.');
        }
      }
    }

    const saved = await this.database.withTransaction((client) =>
      this.syncRepo.replaceGymWorkout(userId, activity.id, dto.exercises, client),
    );

    return {
      activityId: activity.id,
      sportType: 'gym',
      processingStatus: 'ready',
      persistedCount: saved.persistedExerciseCount,
      updatedAtUtc: saved.updatedAtUtc.toISOString(),
    };
  }

  async syncSwimDetails(
    userId: string,
    activityId: string,
    dto: SyncSwimDetailsDto,
  ): Promise<SyncDetailsAckResponse> {
    const activity = await this.syncRepo.findByIdForUser(userId, activityId);
    if (!activity) {
      throw new NotFoundException('Activity not found.');
    }
    if (activity.sport_type !== 'swimming') {
      throw new BadRequestException(
        'Swimming session details can only be synced to swimming activities.',
      );
    }

    const seenLaps = new Set<number>();
    for (const lap of dto.laps) {
      if (seenLaps.has(lap.lapNumber)) {
        throw new BadRequestException(`Duplicate lapNumber: ${lap.lapNumber}.`);
      }
      seenLaps.add(lap.lapNumber);
    }

    const poolLengthMeters =
      Math.round(
        (dto.poolLengthUnit === 'yd'
          ? dto.poolLengthValue * METERS_PER_YARD
          : dto.poolLengthValue) * 10000,
      ) / 10000;
    const totalDistanceMeters = Math.round(dto.laps.length * poolLengthMeters * 100) / 100;
    const avgPaceSecPer100m =
      totalDistanceMeters > 0 && activity.elapsed_seconds > 0
        ? Math.round((activity.elapsed_seconds / (totalDistanceMeters / 100)) * 10) / 10
        : null;

    const orderedLaps = [...dto.laps].sort((a, b) => a.lapNumber - b.lapNumber);
    const saved = await this.database.withTransaction((client) =>
      this.syncRepo.replaceSwimSessionAndLaps(
        activity.id,
        {
          poolLengthValue: dto.poolLengthValue,
          poolLengthUnit: dto.poolLengthUnit,
          poolLengthMeters,
          entryMode: dto.entryMode,
          totalDistanceMeters,
          avgPaceSecPer100m,
          laps: orderedLaps,
        },
        client,
      ),
    );

    return {
      activityId: activity.id,
      sportType: 'swimming',
      processingStatus: 'ready',
      persistedCount: saved.persistedLapCount,
      derivedDistanceMeters: totalDistanceMeters,
      derivedAvgPaceSecPer100m: avgPaceSecPer100m,
      updatedAtUtc: saved.updatedAtUtc.toISOString(),
    };
  }

  async getActivitySyncStatus(
    userId: string,
    activityId: string,
  ): Promise<ActivitySyncStatusResponse> {
    const activity = await this.syncRepo.findByIdForUser(userId, activityId);
    if (!activity) {
      throw new NotFoundException('Activity not found.');
    }
    const counts = await this.syncRepo.getSyncCounts(activity.id);
    return {
      serverId: activity.id,
      clientActivityId: activity.client_activity_id,
      sportType: activity.sport_type,
      engineType: activity.engine_type,
      serverVersion: activity.version,
      processingStatus: activity.processing_status,
      gpsSyncedPointCount: counts.gpsPointCount,
      gymExerciseCount: counts.gymExerciseCount,
      swimLapCount: counts.swimLapCount,
      updatedAtUtc: activity.updated_at.toISOString(),
    };
  }
}
