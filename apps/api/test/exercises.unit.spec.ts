import { ConflictException, NotFoundException } from '@nestjs/common';
import { STANDARD_EXERCISE_CATALOG } from '@lft-strava/shared';
import { ExercisesService } from '../src/modules/workouts/exercises.service';
import type {
  ExerciseCatalogRow,
  ExercisesRepository,
} from '../src/modules/workouts/exercises.repository';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EX_UUID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EX_UUID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createMockRepo(rows: ExerciseCatalogRow[] = []): {
  repo: ExercisesRepository;
  rows: ExerciseCatalogRow[];
  inUseIds: Set<string>;
} {
  const inUseIds = new Set<string>();
  const repo = {
    listCustomByOwner: jest.fn(async (ownerId: string, opts: { query?: string; category?: string } = {}) => {
      return rows.filter((r) => {
        if (r.owner_user_id !== ownerId) return false;
        if (opts.category && opts.category !== 'All' && r.muscle_group !== opts.category) {
          return false;
        }
        if (opts.query?.trim() && !r.name.toLowerCase().includes(opts.query.trim().toLowerCase())) {
          return false;
        }
        return true;
      });
    }),
    findCustomByIdForOwner: jest.fn(async (id: string, ownerId: string) => {
      return rows.find((r) => r.id === id && r.owner_user_id === ownerId) ?? null;
    }),
    findByIdAny: jest.fn(async (id: string) => {
      return rows.find((r) => r.id === id) ?? null;
    }),
    findCustomByNameForOwner: jest.fn(async (ownerId: string, name: string) => {
      return (
        rows.find(
          (r) =>
            r.owner_user_id === ownerId && r.name.toLowerCase() === name.trim().toLowerCase(),
        ) ?? null
      );
    }),
    insertCustom: jest.fn(async (input: { id?: string; ownerUserId: string; name: string; muscleGroup: string; equipmentType: ExerciseCatalogRow['equipment_type'] }) => {
      const row: ExerciseCatalogRow = {
        id: input.id ?? EX_UUID_2,
        owner_user_id: input.ownerUserId,
        name: input.name,
        muscle_group: input.muscleGroup,
        equipment_type: input.equipmentType,
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      };
      rows.push(row);
      return row;
    }),
    isReferencedByWorkout: jest.fn(async (id: string) => inUseIds.has(id)),
    deleteCustomByIdForOwner: jest.fn(async (id: string, ownerId: string) => {
      const idx = rows.findIndex((r) => r.id === id && r.owner_user_id === ownerId);
      if (idx < 0) return false;
      rows.splice(idx, 1);
      return true;
    }),
  } as unknown as ExercisesRepository;

  return { repo, rows, inUseIds };
}

describe('ExercisesService (unit)', () => {
  it('returns all 16 standard exercises combined with only the requesting user custom exercises', async () => {
    const { repo } = createMockRepo([
      {
        id: EX_UUID_1,
        owner_user_id: USER_A,
        name: 'Bulgarian Split Squat',
        muscle_group: 'Legs',
        equipment_type: 'dumbbell',
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      },
      {
        id: EX_UUID_2,
        owner_user_id: USER_B,
        name: 'Secret Private Lift',
        muscle_group: 'Back',
        equipment_type: 'barbell',
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      },
    ]);
    const service = new ExercisesService(repo);

    const result = await service.listExercises(USER_A);
    expect(result.standardCount).toBe(STANDARD_EXERCISE_CATALOG.length);
    expect(STANDARD_EXERCISE_CATALOG.length).toBe(16);
    expect(result.customCount).toBe(1);
    expect(result.items.some((i) => i.name === 'Bulgarian Split Squat')).toBe(true);
    expect(result.items.some((i) => i.name === 'Secret Private Lift')).toBe(false);
  });

  it('filters exercises by category, query, and scope', async () => {
    const { repo } = createMockRepo([
      {
        id: EX_UUID_1,
        owner_user_id: USER_A,
        name: 'Nordic Hamstring Curl',
        muscle_group: 'Legs',
        equipment_type: 'bodyweight',
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      },
    ]);
    const service = new ExercisesService(repo);

    const customOnly = await service.listExercises(USER_A, {
      scope: 'custom',
      category: 'Legs',
      q: 'nordic',
    });
    expect(customOnly.standardCount).toBe(0);
    expect(customOnly.customCount).toBe(1);
    expect(customOnly.items[0]?.name).toBe('Nordic Hamstring Curl');
  });

  it('creates custom exercises, handles idempotent retries, and rejects duplicates', async () => {
    const { repo } = createMockRepo();
    const service = new ExercisesService(repo);

    // Create new
    const created = await service.createCustomExercise(USER_A, {
      id: EX_UUID_1,
      name: '  Bulgarian   Split Squat ',
      category: 'Legs',
      equipmentType: 'dumbbell',
    });
    expect(created.created).toBe(true);
    expect(created.item.id).toBe(EX_UUID_1);
    expect(created.item.name).toBe('Bulgarian Split Squat');
    expect(created.item.isCustom).toBe(true);

    // Idempotent retry with same client UUID v4
    const retry = await service.createCustomExercise(USER_A, {
      id: EX_UUID_1,
      name: 'Bulgarian Split Squat',
      category: 'Legs',
      equipmentType: 'dumbbell',
    });
    expect(retry.created).toBe(false);
    expect(retry.item.id).toBe(EX_UUID_1);

    // Duplicate name with different ID rejected
    await expect(
      service.createCustomExercise(USER_A, {
        id: EX_UUID_2,
        name: 'bulgarian split squat',
        category: 'Legs',
        equipmentType: 'barbell',
      }),
    ).rejects.toThrow(ConflictException);

    // Colliding with standard catalog name rejected
    await expect(
      service.createCustomExercise(USER_A, {
        name: 'bench press',
        category: 'Chest',
        equipmentType: 'barbell',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces ownership isolation and returns 404 on invalid or cross-user IDs', async () => {
    const { repo } = createMockRepo([
      {
        id: EX_UUID_1,
        owner_user_id: USER_B,
        name: 'Private Lift',
        muscle_group: 'Back',
        equipment_type: 'cable',
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      },
    ]);
    const service = new ExercisesService(repo);

    // Standard lookup works
    const standard = await service.getExerciseById(USER_A, 'ex-bench-press');
    expect(standard.name).toBe('Bench Press');
    expect(standard.isCustom).toBe(false);

    // Cross-user private exercise returns 404
    await expect(service.getExerciseById(USER_A, EX_UUID_1)).rejects.toThrow(NotFoundException);

    // Malformed ID returns 404
    await expect(service.getExerciseById(USER_A, 'not-a-valid-id')).rejects.toThrow(
      NotFoundException,
    );

    // Cross-user UUID collision on create rejected with 409
    await expect(
      service.createCustomExercise(USER_A, {
        id: EX_UUID_1,
        name: 'Attempted Steal',
        category: 'Back',
        equipmentType: 'cable',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks deletion when exercise is referenced by a saved workout and deletes when unused', async () => {
    const { repo, inUseIds } = createMockRepo([
      {
        id: EX_UUID_1,
        owner_user_id: USER_A,
        name: 'Cable Fly',
        muscle_group: 'Chest',
        equipment_type: 'cable',
        created_at: new Date('2027-01-02T00:00:00.000Z'),
      },
    ]);
    const service = new ExercisesService(repo);

    inUseIds.add(EX_UUID_1);
    await expect(service.deleteCustomExercise(USER_A, EX_UUID_1)).rejects.toThrow(
      ConflictException,
    );

    inUseIds.delete(EX_UUID_1);
    const deleted = await service.deleteCustomExercise(USER_A, EX_UUID_1);
    expect(deleted).toEqual({ deleted: true });
  });
});
