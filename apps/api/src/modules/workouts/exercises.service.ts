import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  filterExerciseCatalogItems,
  isExerciseCategory,
  isStandardExerciseId,
  isStandardExerciseName,
  normalizeExerciseName,
  toStandardExerciseCatalogItems,
  type ExerciseCatalogItem,
  type ExerciseCategory,
  type ExerciseListResponse,
} from '@lft-strava/shared';
import { DatabaseError } from '../../database/database.errors';
import { ExercisesRepository, type ExerciseCatalogRow } from './exercises.repository';
import type { CreateCustomExerciseDto, ListExercisesQueryDto } from './dto/exercise.dto';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapRowToCatalogItem(row: ExerciseCatalogRow): ExerciseCatalogItem {
  const category: ExerciseCategory = isExerciseCategory(row.muscle_group)
    ? row.muscle_group
    : 'Full body';
  return {
    id: row.id,
    name: row.name,
    category,
    equipmentType: row.equipment_type,
    defaultBodyweight: row.equipment_type === 'bodyweight',
    isCustom: row.owner_user_id !== null,
    createdAtUtc: row.created_at.toISOString(),
  };
}

@Injectable()
export class ExercisesService {
  constructor(private readonly exercisesRepo: ExercisesRepository) {}

  async listExercises(
    userId: string,
    query: ListExercisesQueryDto = {},
  ): Promise<ExerciseListResponse> {
    const scope = query.scope ?? 'all';
    const standardItems =
      scope === 'custom'
        ? []
        : filterExerciseCatalogItems(toStandardExerciseCatalogItems(), {
            category: query.category,
            query: query.q,
            scope: 'standard',
          });

    const customRows =
      scope === 'standard'
        ? []
        : await this.exercisesRepo.listCustomByOwner(userId, {
            category: query.category,
            query: query.q,
          });
    const customItems = customRows.map(mapRowToCatalogItem);

    return {
      items: [...standardItems, ...customItems],
      standardCount: standardItems.length,
      customCount: customItems.length,
    };
  }

  async getExerciseById(userId: string, exerciseId: string): Promise<ExerciseCatalogItem> {
    const trimmed = exerciseId.trim();
    if (!trimmed) {
      throw new BadRequestException('Exercise identifier is required.');
    }

    if (isStandardExerciseId(trimmed)) {
      const match = toStandardExerciseCatalogItems().find((e) => e.id === trimmed);
      if (!match) {
        throw new NotFoundException('Exercise not found.');
      }
      return match;
    }

    if (!UUID_V4_RE.test(trimmed)) {
      throw new NotFoundException('Exercise not found.');
    }

    const row = await this.exercisesRepo.findCustomByIdForOwner(trimmed, userId);
    if (!row) {
      // Returns 404 for both missing and another user's private custom exercise.
      throw new NotFoundException('Exercise not found.');
    }
    return mapRowToCatalogItem(row);
  }

  async createCustomExercise(
    userId: string,
    dto: CreateCustomExerciseDto,
  ): Promise<{ item: ExerciseCatalogItem; created: boolean }> {
    const normalizedName = normalizeExerciseName(dto.name);
    if (!normalizedName) {
      throw new BadRequestException('Exercise name cannot be empty.');
    }

    // 1. Idempotent retry check when the client supplies a stable UUID v4.
    if (dto.id) {
      const existingById = await this.exercisesRepo.findByIdAny(dto.id);
      if (existingById) {
        if (existingById.owner_user_id !== userId) {
          throw new ConflictException('Exercise identifier is already in use.');
        }
        return {
          item: mapRowToCatalogItem(existingById),
          created: false,
        };
      }
    }

    // 2. Prevent duplicating standard catalog exercise names.
    if (isStandardExerciseName(normalizedName)) {
      throw new ConflictException(
        `"${normalizedName}" already exists in the standard exercise catalog.`,
      );
    }

    // 3. Prevent duplicate custom exercise names for the same user (case-insensitive).
    const existingByName = await this.exercisesRepo.findCustomByNameForOwner(
      userId,
      normalizedName,
    );
    if (existingByName) {
      throw new ConflictException(
        `You already have a custom exercise named "${existingByName.name}".`,
      );
    }

    const equipmentType =
      dto.defaultBodyweight === true ? 'bodyweight' : dto.equipmentType;

    try {
      const inserted = await this.exercisesRepo.insertCustom({
        id: dto.id,
        ownerUserId: userId,
        name: normalizedName,
        muscleGroup: dto.category,
        equipmentType,
      });
      return {
        item: mapRowToCatalogItem(inserted),
        created: true,
      };
    } catch (err) {
      if (err instanceof DatabaseError && err.code === 'UNIQUE_VIOLATION') {
        // Concurrent retry race with the same client UUID v4 resolves idempotently.
        if (dto.id) {
          const retryRow = await this.exercisesRepo.findCustomByIdForOwner(dto.id, userId);
          if (retryRow) {
            return { item: mapRowToCatalogItem(retryRow), created: false };
          }
        }
        throw new ConflictException(
          `You already have a custom exercise named "${normalizedName}".`,
        );
      }
      throw err;
    }
  }

  async deleteCustomExercise(userId: string, exerciseId: string): Promise<{ deleted: true }> {
    const trimmed = exerciseId.trim();
    if (!UUID_V4_RE.test(trimmed)) {
      throw new NotFoundException('Custom exercise not found.');
    }

    const existing = await this.exercisesRepo.findCustomByIdForOwner(trimmed, userId);
    if (!existing) {
      throw new NotFoundException('Custom exercise not found.');
    }

    const inUse = await this.exercisesRepo.isReferencedByWorkout(trimmed);
    if (inUse) {
      throw new ConflictException(
        'This exercise is used in a saved workout and cannot be deleted.',
      );
    }

    const deleted = await this.exercisesRepo.deleteCustomByIdForOwner(trimmed, userId);
    if (!deleted) {
      throw new NotFoundException('Custom exercise not found.');
    }
    return { deleted: true };
  }
}
