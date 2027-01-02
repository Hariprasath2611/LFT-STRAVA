import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  buildCanonicalActivityIdentityKey,
  DEFAULT_PRIVACY_SETTINGS,
  getTrackingEngineForActivity,
  SYNC_PAGINATION_LIMITS,
  type ActivityDetailsResponse,
  type ActivitySyncStatusResponse,
  type CanonicalActivityResponse,
  type DeleteActivityResponse,
  type ListActivitiesResponse,
  type SyncActivityAckResponse,
  type SyncDetailsAckResponse,
  type SyncGpsBatchResponse,
  type UpdateActivityResponse,
} from '@lft-strava/shared';
import { DatabaseError } from '../../../database/database.errors';
import { DatabaseService } from '../../../database/database.service';
import {
  ActivitiesRepository,
  type ActivityCursorPosition,
  type ActivityRecord,
} from '../../../database/repositories/activities.repository';
import { UsersRepository } from '../../../database/repositories/users.repository';
import { AppLoggerService } from '../../../logger/app-logger.service';
import { RouteMaskingService } from '../../privacy/route-masking.service';
import type {
  ListActivitiesQueryDto,
  UpdateActivityDto,
} from '../dto/activity-mutation.dto';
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
import { SyncIdempotencyRepository } from '../repositories/sync-idempotency.repository';

const METERS_PER_YARD = 0.9144;
const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function encodeActivityCursor(pos: ActivityCursorPosition): string {
  return Buffer.from(JSON.stringify(pos), 'utf8').toString('base64url');
}

export function decodeActivityCursor(
  raw: string,
  expectedMode: 'started' | 'updated',
): ActivityCursorPosition {
  let parsed: unknown;
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    parsed = JSON.parse(decoded);
  } catch {
    throw new BadRequestException({
      error: 'INVALID_CURSOR',
      message: 'Pagination cursor is malformed.',
    });
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new BadRequestException({
      error: 'INVALID_CURSOR',
      message: 'Pagination cursor is malformed.',
    });
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.mode !== expectedMode || typeof obj.ts !== 'string' || typeof obj.id !== 'string') {
    throw new BadRequestException({
      error: 'INVALID_CURSOR',
      message: 'Pagination cursor is invalid for this query.',
    });
  }

  if (Number.isNaN(Date.parse(obj.ts)) || !UUID_V4_REGEX.test(obj.id)) {
    throw new BadRequestException({
      error: 'INVALID_CURSOR',
      message: 'Pagination cursor contains invalid values.',
    });
  }

  return {
    mode: expectedMode,
    ts: new Date(obj.ts).toISOString(),
    id: obj.id,
  };
}

export function parseIfMatchVersion(header?: string): number | undefined {
  if (header === undefined || header.trim() === '') {
    return undefined;
  }
  const normalized = header.trim().replace(/^W\//i, '').replaceAll(/^"|"$/g, '');
  if (!/^\d+$/.test(normalized)) {
    throw new BadRequestException({
      error: 'INVALID_IF_MATCH',
      message: 'If-Match header must be a positive integer activity version.',
    });
  }
  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new BadRequestException({
      error: 'INVALID_IF_MATCH',
      message: 'If-Match header must be a positive integer activity version.',
    });
  }
  return parsed;
}

export function requireIdempotencyKey(header?: string): string {
  const key = header?.trim() ?? '';
  if (!UUID_V4_REGEX.test(key)) {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key header must be a valid UUID v4.',
    });
  }
  return key.toLowerCase();
}

export function computeMutationRequestHash(input: {
  operationType: 'update' | 'delete';
  activityId: string;
  expectedVersion: number;
  title?: string;
  notes?: string | null;
  visibility?: string;
}): string {
  const canonical = JSON.stringify({
    op: input.operationType,
    activityId: input.activityId.toLowerCase(),
    expectedVersion: input.expectedVersion,
    hasTitle: input.title !== undefined,
    title: input.title ?? null,
    hasNotes: input.notes !== undefined,
    notes: input.notes ?? null,
    hasVisibility: input.visibility !== undefined,
    visibility: input.visibility ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function toCanonicalActivityResponse(row: ActivityRecord): CanonicalActivityResponse {
  return {
    serverId: row.id,
    clientActivityId: row.client_activity_id,
    sportType: row.sport_type,
    engineType: row.engine_type,
    title: row.title,
    notes: row.notes ?? null,
    startedAtUtc: row.started_at_utc.toISOString(),
    endedAtUtc: row.ended_at_utc.toISOString(),
    localTimezone: row.local_timezone,
    elapsedSeconds: row.elapsed_seconds,
    movingSeconds: row.moving_seconds,
    distanceMeters: Number(row.distance_meters),
    elevationGainMeters:
      row.elevation_gain_meters === null ? null : Number(row.elevation_gain_meters),
    visibility: row.visibility,
    processingStatus: row.processing_status,
    version: row.version,
    deletedAtUtc: row.deleted_at_utc ? row.deleted_at_utc.toISOString() : null,
    updatedAtUtc: row.updated_at.toISOString(),
  };
}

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
    private readonly activitiesRepo: ActivitiesRepository,
    private readonly idempotencyRepo: SyncIdempotencyRepository,
    private readonly usersRepo: UsersRepository,
    private readonly routeMaskingService: RouteMaskingService,
  ) {}

  async listActivities(
    userId: string,
    query: ListActivitiesQueryDto,
  ): Promise<ListActivitiesResponse> {
    const limit = query.limit ?? SYNC_PAGINATION_LIMITS.DEFAULT_PAGE_SIZE;
    const isDelta = Boolean(query.updatedSinceUtc);
    const mode: 'started' | 'updated' = isDelta ? 'updated' : 'started';

    let updatedSinceIso: string | undefined;
    if (query.updatedSinceUtc) {
      const parsedMs = Date.parse(query.updatedSinceUtc);
      if (Number.isNaN(parsedMs)) {
        throw new BadRequestException('updatedSinceUtc must be a valid ISO-8601 UTC timestamp.');
      }
      updatedSinceIso = new Date(parsedMs).toISOString();
    }

    let fromDateIso: string | undefined;
    if (query.fromDateUtc) {
      const fromMs = Date.parse(query.fromDateUtc);
      if (Number.isNaN(fromMs)) {
        throw new BadRequestException('fromDateUtc must be a valid ISO-8601 UTC timestamp.');
      }
      fromDateIso = new Date(fromMs).toISOString();
    }

    let toDateIso: string | undefined;
    if (query.toDateUtc) {
      const toMs = Date.parse(query.toDateUtc);
      if (Number.isNaN(toMs)) {
        throw new BadRequestException('toDateUtc must be a valid ISO-8601 UTC timestamp.');
      }
      toDateIso = new Date(toMs).toISOString();
    }

    if (fromDateIso && toDateIso && Date.parse(toDateIso) < Date.parse(fromDateIso)) {
      throw new BadRequestException('toDateUtc must be on or after fromDateUtc.');
    }

    const cursor = query.cursor ? decodeActivityCursor(query.cursor, mode) : undefined;
    const rows = await this.activitiesRepo.listPaginated(userId, {
      limit,
      sportType: query.sportType,
      search: query.search,
      fromDateUtc: fromDateIso,
      toDateUtc: toDateIso,
      sortOrder: query.sortOrder,
      updatedSinceUtc: updatedSinceIso,
      includeDeleted: query.includeDeleted ?? false,
      cursor,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeActivityCursor({
            mode,
            ts: (isDelta ? last.updated_at : last.started_at_utc).toISOString(),
            id: last.id,
          })
        : null;

    return {
      items: pageRows.map(toCanonicalActivityResponse),
      nextCursor,
      hasMore,
      serverTimeUtc: new Date().toISOString(),
    };
  }

  async updateActivity(
    userId: string,
    activityId: string,
    idempotencyHeader: string | undefined,
    ifMatchHeader: string | undefined,
    dto: UpdateActivityDto,
  ): Promise<UpdateActivityResponse> {
    const idempotencyKey = requireIdempotencyKey(idempotencyHeader);
    const ifMatchVersion = parseIfMatchVersion(ifMatchHeader);

    if (ifMatchVersion !== undefined && ifMatchVersion !== dto.expectedVersion) {
      throw new BadRequestException({
        error: 'VERSION_MISMATCH',
        message: 'If-Match header does not match expectedVersion.',
      });
    }

    if (dto.title === undefined && dto.notes === undefined && dto.visibility === undefined) {
      throw new BadRequestException(
        'At least one mutable field (title, notes, visibility) must be provided.',
      );
    }

    const requestHash = computeMutationRequestHash({
      operationType: 'update',
      activityId,
      expectedVersion: dto.expectedVersion,
      title: dto.title,
      notes: dto.notes,
      visibility: dto.visibility,
    });

    return this.database.withTransaction(async (client) => {
      const reserved = await this.idempotencyRepo.reserveOrFetch(
        {
          userId,
          idempotencyKey,
          operationType: 'update',
          entityId: activityId,
          requestHash,
        },
        client,
      );

      if (reserved.state === 'existing') {
        if (
          reserved.record.operation_type !== 'update' ||
          reserved.record.request_hash !== requestHash
        ) {
          throw new ConflictException({
            error: 'IDEMPOTENCY_CONFLICT',
            message: 'Idempotency-Key was already used for a different request.',
          });
        }
        if (reserved.record.status === 'completed' && reserved.record.response_body) {
          const replayed = reserved.record.response_body as unknown as UpdateActivityResponse;
          return { ...replayed, deduplicated: true };
        }
        throw new ConflictException({
          error: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'A matching request is currently being processed.',
        });
      }

      const existing = await this.activitiesRepo.findByIdForUser(userId, activityId, true, client);
      if (!existing) {
        throw new NotFoundException({
          error: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found.',
        });
      }
      if (existing.deleted_at_utc !== null) {
        throw new GoneException({
          error: 'ACTIVITY_DELETED',
          message: 'This activity was already deleted on the server.',
          data: {
            serverId: existing.id,
            clientActivityId: existing.client_activity_id,
            deletedAtUtc: existing.deleted_at_utc.toISOString(),
            serverVersion: existing.version,
          },
        });
      }

      const updateResult = await this.activitiesRepo.updateWithVersionCheck(
        userId,
        activityId,
        dto.expectedVersion,
        {
          title: dto.title,
          notes: dto.notes,
          visibility: dto.visibility,
        },
        client,
      );

      if (updateResult.status === 'not_found') {
        const checkDeleted = await this.activitiesRepo.findByIdForUser(
          userId,
          activityId,
          true,
          client,
        );
        if (checkDeleted?.deleted_at_utc) {
          throw new GoneException({
            error: 'ACTIVITY_DELETED',
            message: 'This activity was already deleted on the server.',
            data: {
              serverId: checkDeleted.id,
              clientActivityId: checkDeleted.client_activity_id,
              deletedAtUtc: checkDeleted.deleted_at_utc.toISOString(),
              serverVersion: checkDeleted.version,
            },
          });
        }
        throw new NotFoundException({
          error: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found.',
        });
      }

      if (updateResult.status === 'conflict') {
        // Re-read with includeDeleted=true so concurrent soft-deletion returns 410 (fixes BUG-10).
        const latest = await this.activitiesRepo.findByIdForUser(userId, activityId, true, client);
        if (latest?.deleted_at_utc) {
          throw new GoneException({
            error: 'ACTIVITY_DELETED',
            message: 'This activity was already deleted on the server.',
            data: {
              serverId: latest.id,
              clientActivityId: latest.client_activity_id,
              deletedAtUtc: latest.deleted_at_utc.toISOString(),
              serverVersion: latest.version,
            },
          });
        }
        throw new ConflictException({
          error: 'VERSION_CONFLICT',
          message: 'Activity has been modified on another device.',
          data: {
            currentVersion: updateResult.currentVersion,
            ...(latest ? { serverActivity: toCanonicalActivityResponse(latest) } : {}),
          },
        });
      }

      const response: UpdateActivityResponse = {
        serverId: updateResult.activity.id,
        clientActivityId: updateResult.activity.client_activity_id,
        title: updateResult.activity.title,
        notes: updateResult.activity.notes ?? null,
        visibility: updateResult.activity.visibility,
        serverVersion: updateResult.activity.version,
        deduplicated: false,
        updatedAtUtc: updateResult.activity.updated_at.toISOString(),
      };

      await this.idempotencyRepo.markCompleted(
        {
          userId,
          idempotencyKey,
          entityId: updateResult.activity.id,
          responseStatus: HttpStatus.OK,
          responseBody: response as unknown as Record<string, unknown>,
        },
        client,
      );

      // Never log private title/notes or raw idempotency keys.
      this.logger.info(
        'Activity updated',
        { userId, activityId: updateResult.activity.id, serverVersion: response.serverVersion },
        'ActivitySyncService',
      );
      return response;
    });
  }

  async deleteActivity(
    userId: string,
    activityId: string,
    idempotencyHeader: string | undefined,
    ifMatchHeader: string | undefined,
    expectedVersionQuery?: number,
  ): Promise<DeleteActivityResponse> {
    const idempotencyKey = requireIdempotencyKey(idempotencyHeader);
    const ifMatchVersion = parseIfMatchVersion(ifMatchHeader);

    if (
      ifMatchVersion !== undefined &&
      expectedVersionQuery !== undefined &&
      ifMatchVersion !== expectedVersionQuery
    ) {
      throw new BadRequestException({
        error: 'VERSION_MISMATCH',
        message: 'If-Match header does not match expectedVersion query parameter.',
      });
    }

    const expectedVersion = expectedVersionQuery ?? ifMatchVersion;
    if (expectedVersion === undefined) {
      throw new BadRequestException({
        error: 'EXPECTED_VERSION_REQUIRED',
        message: 'expectedVersion query parameter or If-Match header is required.',
      });
    }

    const requestHash = computeMutationRequestHash({
      operationType: 'delete',
      activityId,
      expectedVersion,
    });

    return this.database.withTransaction(async (client) => {
      const reserved = await this.idempotencyRepo.reserveOrFetch(
        {
          userId,
          idempotencyKey,
          operationType: 'delete',
          entityId: activityId,
          requestHash,
        },
        client,
      );

      if (reserved.state === 'existing') {
        if (
          reserved.record.operation_type !== 'delete' ||
          reserved.record.request_hash !== requestHash
        ) {
          throw new ConflictException({
            error: 'IDEMPOTENCY_CONFLICT',
            message: 'Idempotency-Key was already used for a different request.',
          });
        }
        if (reserved.record.status === 'completed' && reserved.record.response_body) {
          const replayed = reserved.record.response_body as unknown as DeleteActivityResponse;
          return { ...replayed, deduplicated: true };
        }
        throw new ConflictException({
          error: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'A matching request is currently being processed.',
        });
      }

      const existing = await this.activitiesRepo.findByIdForUser(userId, activityId, true, client);
      if (!existing) {
        throw new NotFoundException({
          error: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found.',
        });
      }
      if (existing.deleted_at_utc !== null) {
        throw new GoneException({
          error: 'ACTIVITY_DELETED',
          message: 'This activity was already deleted on the server.',
          data: {
            serverId: existing.id,
            clientActivityId: existing.client_activity_id,
            deletedAtUtc: existing.deleted_at_utc.toISOString(),
            serverVersion: existing.version,
          },
        });
      }

      const deleteResult = await this.activitiesRepo.softDeleteWithTombstone(
        userId,
        activityId,
        expectedVersion,
        client,
      );

      if (deleteResult === 'not_found') {
        const checkDeleted = await this.activitiesRepo.findByIdForUser(
          userId,
          activityId,
          true,
          client,
        );
        if (checkDeleted?.deleted_at_utc) {
          throw new GoneException({
            error: 'ACTIVITY_DELETED',
            message: 'This activity was already deleted on the server.',
            data: {
              serverId: checkDeleted.id,
              clientActivityId: checkDeleted.client_activity_id,
              deletedAtUtc: checkDeleted.deleted_at_utc.toISOString(),
              serverVersion: checkDeleted.version,
            },
          });
        }
        throw new NotFoundException({
          error: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found.',
        });
      }

      if (deleteResult === 'conflict') {
        // Re-read with includeDeleted=true so concurrent soft-deletion returns 410 (fixes BUG-10).
        const latest = await this.activitiesRepo.findByIdForUser(userId, activityId, true, client);
        if (latest?.deleted_at_utc) {
          throw new GoneException({
            error: 'ACTIVITY_DELETED',
            message: 'This activity was already deleted on the server.',
            data: {
              serverId: latest.id,
              clientActivityId: latest.client_activity_id,
              deletedAtUtc: latest.deleted_at_utc.toISOString(),
              serverVersion: latest.version,
            },
          });
        }
        throw new ConflictException({
          error: 'VERSION_CONFLICT',
          message: 'Activity has been modified on another device.',
          data: {
            currentVersion: latest?.version ?? existing.version,
            ...(latest ? { serverActivity: toCanonicalActivityResponse(latest) } : {}),
          },
        });
      }

      const tombstoned = await this.activitiesRepo.findByIdForUser(
        userId,
        activityId,
        true,
        client,
      );
      if (!tombstoned || !tombstoned.deleted_at_utc) {
        throw new NotFoundException({
          error: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found.',
        });
      }

      const response: DeleteActivityResponse = {
        serverId: tombstoned.id,
        clientActivityId: tombstoned.client_activity_id,
        serverVersion: tombstoned.version,
        deletedAtUtc: tombstoned.deleted_at_utc.toISOString(),
        deduplicated: false,
      };

      await this.idempotencyRepo.markCompleted(
        {
          userId,
          idempotencyKey,
          entityId: tombstoned.id,
          responseStatus: HttpStatus.OK,
          responseBody: response as unknown as Record<string, unknown>,
        },
        client,
      );

      this.logger.info(
        'Activity soft-deleted with tombstone',
        { userId, activityId: tombstoned.id, serverVersion: response.serverVersion },
        'ActivitySyncService',
      );
      return response;
    });
  }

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
      throw new GoneException({
        error: 'ACTIVITY_DELETED',
        message: 'This activity was already deleted on the server.',
        data: {
          serverId: existing.id,
          clientActivityId: existing.client_activity_id,
          deletedAtUtc: existing.deleted_at_utc.toISOString(),
          serverVersion: existing.version,
        },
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

  private async requireActiveActivity(userId: string, activityId: string): Promise<SyncedActivityRow> {
    const activity = await this.syncRepo.findByIdForUser(userId, activityId, undefined, true);
    if (!activity) {
      throw new NotFoundException('Activity not found.');
    }
    if (activity.deleted_at_utc !== null) {
      throw new GoneException({
        error: 'ACTIVITY_DELETED',
        message: 'This activity was already deleted on the server.',
        data: {
          serverId: activity.id,
          clientActivityId: activity.client_activity_id,
          deletedAtUtc: activity.deleted_at_utc.toISOString(),
          serverVersion: activity.version,
        },
      });
    }
    return activity;
  }

  async uploadGpsBatch(
    userId: string,
    activityId: string,
    dto: SyncGpsBatchDto,
  ): Promise<SyncGpsBatchResponse> {
    const activity = await this.requireActiveActivity(userId, activityId);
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
      if (recomputed.totalSyncedPoints >= 2) {
        const privacy = await this.usersRepo.getPrivacySettings(userId, client);
        await this.routeMaskingService.recomputeMaskedRouteForActivity(
          activity.id,
          {
            hideRouteStartEnd:
              privacy?.hide_route_start_end ?? DEFAULT_PRIVACY_SETTINGS.hideRouteStartEnd,
            maskRadiusM: privacy?.mask_radius_m ?? DEFAULT_PRIVACY_SETTINGS.maskRadiusM,
          },
          client,
        );
      }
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
    const activity = await this.requireActiveActivity(userId, activityId);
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
    const activity = await this.requireActiveActivity(userId, activityId);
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

    // For manual swims with zero fabricated lap rows, preserve explicitly submitted
    // manual lap count and/or manual total distance instead of wiping distance to 0.
    let storedLapCount = dto.laps.length;
    let totalDistanceMeters = Math.round(dto.laps.length * poolLengthMeters * 100) / 100;
    if (dto.entryMode === 'manual' && dto.laps.length === 0) {
      if (typeof dto.manualLapCount === 'number' && dto.manualLapCount >= 0) {
        storedLapCount = dto.manualLapCount;
      }
      if (typeof dto.manualDistanceMeters === 'number' && dto.manualDistanceMeters > 0) {
        totalDistanceMeters = Math.round(dto.manualDistanceMeters * 100) / 100;
      } else if (storedLapCount > 0) {
        totalDistanceMeters = Math.round(storedLapCount * poolLengthMeters * 100) / 100;
      }
    }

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
          lapCount: storedLapCount,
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

  /**
   * Returns ownership-scoped sport-specific detail rows for lazy second-device hydration.
   * Never exposes another user's activity or deleted-content metadata.
   */
  async getActivityDetails(
    userId: string,
    activityId: string,
  ): Promise<ActivityDetailsResponse> {
    const activity = await this.requireActiveActivity(userId, activityId);
    if (activity.engine_type === 'outdoor_gps') {
      const gpsPoints = await this.syncRepo.getGpsPointsForActivity(activity.id);
      return {
        activityId: activity.id,
        clientActivityId: activity.client_activity_id,
        sportType: activity.sport_type,
        engineType: activity.engine_type,
        serverVersion: activity.version,
        gpsPoints,
        updatedAtUtc: activity.updated_at.toISOString(),
      };
    }
    if (activity.sport_type === 'gym') {
      const gymExercises = await this.syncRepo.getGymDetailsForActivity(activity.id);
      return {
        activityId: activity.id,
        clientActivityId: activity.client_activity_id,
        sportType: activity.sport_type,
        engineType: activity.engine_type,
        serverVersion: activity.version,
        gymExercises,
        updatedAtUtc: activity.updated_at.toISOString(),
      };
    }
    const swimSession = await this.syncRepo.getSwimDetailsForActivity(activity.id);
    return {
      activityId: activity.id,
      clientActivityId: activity.client_activity_id,
      sportType: activity.sport_type,
      engineType: activity.engine_type,
      serverVersion: activity.version,
      swimSession,
      updatedAtUtc: activity.updated_at.toISOString(),
    };
  }
}
