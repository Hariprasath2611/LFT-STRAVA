import { Injectable } from '@nestjs/common';
import type { ExerciseCategory, ExerciseEquipmentType } from '@lft-strava/shared';
import { DatabaseService } from '../../database/database.service';
import type { QueryExecutor } from '../../database/database.types';
import { BaseRepository } from '../../database/repositories/base.repository';

export interface ExerciseCatalogRow {
  id: string;
  owner_user_id: string | null;
  name: string;
  muscle_group: string;
  equipment_type: ExerciseEquipmentType;
  created_at: Date;
}

export interface InsertCustomExerciseInput {
  id?: string;
  ownerUserId: string;
  name: string;
  muscleGroup: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
}

@Injectable()
export class ExercisesRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async listCustomByOwner(
    ownerUserId: string,
    options: { query?: string; category?: ExerciseCategory | 'All' } = {},
    executor?: QueryExecutor,
  ): Promise<ExerciseCatalogRow[]> {
    const conditions = ['owner_user_id = $1'];
    const params: unknown[] = [ownerUserId];

    if (options.category && options.category !== 'All') {
      params.push(options.category);
      conditions.push(`muscle_group = $${params.length}`);
    }

    if (options.query?.trim()) {
      const escaped = options.query
        .trim()
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      params.push(`%${escaped}%`);
      conditions.push(`name ILIKE $${params.length} ESCAPE '\\'`);
    }

    const res = await this.execute<ExerciseCatalogRow>(
      `SELECT id, owner_user_id, name, muscle_group, equipment_type, created_at
       FROM exercises_catalog
       WHERE ${conditions.join(' AND ')}
       ORDER BY lower(name) ASC
       LIMIT 200`,
      params,
      executor,
    );
    return res.rows;
  }

  async findCustomByIdForOwner(
    exerciseId: string,
    ownerUserId: string,
    executor?: QueryExecutor,
  ): Promise<ExerciseCatalogRow | null> {
    const res = await this.execute<ExerciseCatalogRow>(
      `SELECT id, owner_user_id, name, muscle_group, equipment_type, created_at
       FROM exercises_catalog
       WHERE id = $1 AND owner_user_id = $2`,
      [exerciseId, ownerUserId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findByIdAny(
    exerciseId: string,
    executor?: QueryExecutor,
  ): Promise<ExerciseCatalogRow | null> {
    const res = await this.execute<ExerciseCatalogRow>(
      `SELECT id, owner_user_id, name, muscle_group, equipment_type, created_at
       FROM exercises_catalog
       WHERE id = $1`,
      [exerciseId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findCustomByNameForOwner(
    ownerUserId: string,
    name: string,
    executor?: QueryExecutor,
  ): Promise<ExerciseCatalogRow | null> {
    const res = await this.execute<ExerciseCatalogRow>(
      `SELECT id, owner_user_id, name, muscle_group, equipment_type, created_at
       FROM exercises_catalog
       WHERE owner_user_id = $1 AND lower(name) = lower($2)`,
      [ownerUserId, name],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async insertCustom(
    input: InsertCustomExerciseInput,
    executor?: QueryExecutor,
  ): Promise<ExerciseCatalogRow> {
    if (input.id) {
      const res = await this.execute<ExerciseCatalogRow>(
        `INSERT INTO exercises_catalog (id, owner_user_id, name, muscle_group, equipment_type)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, owner_user_id, name, muscle_group, equipment_type, created_at`,
        [input.id, input.ownerUserId, input.name, input.muscleGroup, input.equipmentType],
        executor,
      );
      return res.rows[0]!;
    }
    const res = await this.execute<ExerciseCatalogRow>(
      `INSERT INTO exercises_catalog (owner_user_id, name, muscle_group, equipment_type)
       VALUES ($1, $2, $3, $4)
       RETURNING id, owner_user_id, name, muscle_group, equipment_type, created_at`,
      [input.ownerUserId, input.name, input.muscleGroup, input.equipmentType],
      executor,
    );
    return res.rows[0]!;
  }

  async isReferencedByWorkout(
    exerciseId: string,
    executor?: QueryExecutor,
  ): Promise<boolean> {
    const res = await this.execute<{ exists_row: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM gym_session_exercises WHERE exercise_id = $1
       ) AS exists_row`,
      [exerciseId],
      executor,
    );
    return Boolean(res.rows[0]?.exists_row);
  }

  async deleteCustomByIdForOwner(
    exerciseId: string,
    ownerUserId: string,
    executor?: QueryExecutor,
  ): Promise<boolean> {
    const res = await this.execute(
      `DELETE FROM exercises_catalog WHERE id = $1 AND owner_user_id = $2`,
      [exerciseId, ownerUserId],
      executor,
    );
    return (res.rowCount ?? 0) > 0;
  }
}
