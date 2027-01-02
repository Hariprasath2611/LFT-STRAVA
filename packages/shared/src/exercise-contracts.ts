export const EXERCISE_CATEGORIES = [
  'Chest',
  'Back',
  'Shoulders',
  'Arms',
  'Legs',
  'Core',
  'Full body',
] as const;

export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export const EXERCISE_EQUIPMENT_TYPES = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'other',
] as const;

export type ExerciseEquipmentType = (typeof EXERCISE_EQUIPMENT_TYPES)[number];

export const EXERCISE_SCOPES = ['all', 'standard', 'custom'] as const;
export type ExerciseScope = (typeof EXERCISE_SCOPES)[number];

export const EXERCISE_LIMITS = {
  MAX_NAME_LENGTH: 120,
  MIN_NAME_LENGTH: 2,
  MAX_MUSCLE_GROUP_LENGTH: 64,
  MAX_LIST_LIMIT: 200,
  MAX_SWIM_MANUAL_DISTANCE_METERS: 100_000,
  MAX_SWIM_MANUAL_LAPS: 2000,
  MIN_SWIM_MANUAL_DURATION_SECONDS: 10,
  MAX_SWIM_MANUAL_DURATION_SECONDS: 86_400,
} as const;

export interface StandardExerciseDefinition {
  id: string;
  name: string;
  category: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
  defaultBodyweight: boolean;
}

/**
 * Single source of truth for the 16 approved standard exercises.
 * Kept strictly consistent across API and Mobile without duplicating rows in `exercises_catalog`.
 */
export const STANDARD_EXERCISE_CATALOG: readonly StandardExerciseDefinition[] = [
  // Chest
  {
    id: 'ex-bench-press',
    name: 'Bench Press',
    category: 'Chest',
    equipmentType: 'barbell',
    defaultBodyweight: false,
  },
  {
    id: 'ex-push-ups',
    name: 'Push-ups',
    category: 'Chest',
    equipmentType: 'bodyweight',
    defaultBodyweight: true,
  },
  {
    id: 'ex-incline-db-press',
    name: 'Incline Dumbbell Press',
    category: 'Chest',
    equipmentType: 'dumbbell',
    defaultBodyweight: false,
  },
  // Back
  {
    id: 'ex-lat-pulldown',
    name: 'Lat Pulldown',
    category: 'Back',
    equipmentType: 'cable',
    defaultBodyweight: false,
  },
  {
    id: 'ex-seated-cable-row',
    name: 'Seated Cable Row',
    category: 'Back',
    equipmentType: 'cable',
    defaultBodyweight: false,
  },
  // Shoulders
  {
    id: 'ex-shoulder-press',
    name: 'Shoulder Press',
    category: 'Shoulders',
    equipmentType: 'dumbbell',
    defaultBodyweight: false,
  },
  {
    id: 'ex-lateral-raises',
    name: 'Lateral Raises',
    category: 'Shoulders',
    equipmentType: 'dumbbell',
    defaultBodyweight: false,
  },
  // Arms
  {
    id: 'ex-bicep-curls',
    name: 'Bicep Curls',
    category: 'Arms',
    equipmentType: 'dumbbell',
    defaultBodyweight: false,
  },
  {
    id: 'ex-triceps-pushdown',
    name: 'Triceps Pushdown',
    category: 'Arms',
    equipmentType: 'cable',
    defaultBodyweight: false,
  },
  // Legs
  {
    id: 'ex-squats',
    name: 'Squats',
    category: 'Legs',
    equipmentType: 'barbell',
    defaultBodyweight: false,
  },
  {
    id: 'ex-lunges',
    name: 'Lunges',
    category: 'Legs',
    equipmentType: 'bodyweight',
    defaultBodyweight: true,
  },
  {
    id: 'ex-leg-press',
    name: 'Leg Press',
    category: 'Legs',
    equipmentType: 'machine',
    defaultBodyweight: false,
  },
  // Core
  {
    id: 'ex-plank',
    name: 'Plank',
    category: 'Core',
    equipmentType: 'bodyweight',
    defaultBodyweight: true,
  },
  {
    id: 'ex-crunches',
    name: 'Crunches',
    category: 'Core',
    equipmentType: 'bodyweight',
    defaultBodyweight: true,
  },
  // Full body
  {
    id: 'ex-burpees',
    name: 'Burpees',
    category: 'Full body',
    equipmentType: 'bodyweight',
    defaultBodyweight: true,
  },
  {
    id: 'ex-kettlebell-swing',
    name: 'Kettlebell Swing',
    category: 'Full body',
    equipmentType: 'other',
    defaultBodyweight: false,
  },
] as const;

export interface ExerciseCatalogItem {
  id: string;
  name: string;
  category: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
  defaultBodyweight: boolean;
  isCustom: boolean;
  createdAtUtc: string | null;
}

export interface CreateCustomExerciseRequest {
  /** Optional client-generated RFC 4122 UUID v4 for idempotent offline synchronization. */
  id?: string;
  name: string;
  category: ExerciseCategory;
  equipmentType: ExerciseEquipmentType;
  defaultBodyweight?: boolean;
}

export interface ExerciseListResponse {
  items: ExerciseCatalogItem[];
  standardCount: number;
  customCount: number;
}

export function normalizeExerciseName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function isExerciseCategory(value: string): value is ExerciseCategory {
  return (EXERCISE_CATEGORIES as readonly string[]).includes(value);
}

export function isExerciseEquipmentType(value: string): value is ExerciseEquipmentType {
  return (EXERCISE_EQUIPMENT_TYPES as readonly string[]).includes(value);
}

const STANDARD_IDS = new Set(STANDARD_EXERCISE_CATALOG.map((e) => e.id));
const STANDARD_NAMES_LOWER = new Set(
  STANDARD_EXERCISE_CATALOG.map((e) => normalizeExerciseName(e.name).toLowerCase()),
);

export function isStandardExerciseId(id: string): boolean {
  return STANDARD_IDS.has(id);
}

export function isStandardExerciseName(name: string): boolean {
  return STANDARD_NAMES_LOWER.has(normalizeExerciseName(name).toLowerCase());
}

export function toStandardExerciseCatalogItems(): ExerciseCatalogItem[] {
  return STANDARD_EXERCISE_CATALOG.map((ex) => ({
    id: ex.id,
    name: ex.name,
    category: ex.category,
    equipmentType: ex.equipmentType,
    defaultBodyweight: ex.defaultBodyweight,
    isCustom: false,
    createdAtUtc: null,
  }));
}

export function filterExerciseCatalogItems<
  T extends { name: string; category: ExerciseCategory; isCustom?: boolean },
>(
  items: readonly T[],
  options: { category?: ExerciseCategory | 'All'; query?: string; scope?: ExerciseScope } = {},
): T[] {
  const category = options.category ?? 'All';
  const normalizedQuery = normalizeExerciseName(options.query ?? '').toLowerCase();
  const scope = options.scope ?? 'all';

  return items.filter((item) => {
    if (scope === 'standard' && item.isCustom) return false;
    if (scope === 'custom' && !item.isCustom) return false;
    if (category !== 'All' && item.category !== category) return false;
    if (normalizedQuery && !item.name.toLowerCase().includes(normalizedQuery)) return false;
    return true;
  });
}
