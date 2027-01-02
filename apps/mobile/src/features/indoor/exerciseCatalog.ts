import {
  EXERCISE_CATEGORIES,
  EXERCISE_EQUIPMENT_TYPES,
  STANDARD_EXERCISE_CATALOG,
  filterExerciseCatalogItems,
  type ExerciseCategory,
  type ExerciseEquipmentType,
} from '@lft-strava/shared';
import type {
  CustomExerciseSyncStatus,
  LocalCustomExerciseRecord,
} from '../../services/storage/localCustomExerciseRepository';

export { EXERCISE_CATEGORIES, EXERCISE_EQUIPMENT_TYPES };
export type { ExerciseCategory, ExerciseEquipmentType };

export interface StarterExercise {
  id: string;
  name: string;
  category: ExerciseCategory;
  equipmentType?: ExerciseEquipmentType;
  defaultBodyweight: boolean;
  isCustom?: boolean;
  syncStatus?: CustomExerciseSyncStatus;
  lastError?: string | null;
}

/**
 * Re-exported from `@lft-strava/shared` so Mobile and API share one canonical
 * set of 16 standard exercises with zero duplication.
 */
export const STARTER_EXERCISE_CATALOG: readonly StarterExercise[] =
  STANDARD_EXERCISE_CATALOG.map((ex) => ({
    id: ex.id,
    name: ex.name,
    category: ex.category,
    equipmentType: ex.equipmentType,
    defaultBodyweight: ex.defaultBodyweight,
    isCustom: false,
  }));

export function mergeExerciseCatalog(
  customExercises: readonly LocalCustomExerciseRecord[],
): StarterExercise[] {
  const customItems: StarterExercise[] = customExercises.map((ex) => ({
    id: ex.id,
    name: ex.name,
    category: ex.category,
    equipmentType: ex.equipmentType,
    defaultBodyweight: ex.defaultBodyweight,
    isCustom: true,
    syncStatus: ex.syncStatus,
    lastError: ex.lastError,
  }));
  return [...STARTER_EXERCISE_CATALOG, ...customItems];
}

export function filterStarterExercises(
  category: ExerciseCategory | 'All',
  query = '',
  catalog: readonly StarterExercise[] = STARTER_EXERCISE_CATALOG,
): StarterExercise[] {
  return filterExerciseCatalogItems(catalog, { category, query });
}
