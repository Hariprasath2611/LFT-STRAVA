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

export interface StarterExercise {
  id: string;
  name: string;
  category: ExerciseCategory;
  defaultBodyweight: boolean;
}

/**
 * Extensible local starter exercise catalog (not an exhaustive exercise database).
 * Organized into the seven core categories for quick offline workout logging.
 */
export const STARTER_EXERCISE_CATALOG: readonly StarterExercise[] = [
  // Chest
  { id: 'ex-bench-press', name: 'Bench Press', category: 'Chest', defaultBodyweight: false },
  { id: 'ex-push-ups', name: 'Push-ups', category: 'Chest', defaultBodyweight: true },
  {
    id: 'ex-incline-db-press',
    name: 'Incline Dumbbell Press',
    category: 'Chest',
    defaultBodyweight: false,
  },
  // Back
  { id: 'ex-lat-pulldown', name: 'Lat Pulldown', category: 'Back', defaultBodyweight: false },
  { id: 'ex-seated-cable-row', name: 'Seated Cable Row', category: 'Back', defaultBodyweight: false },
  // Shoulders
  { id: 'ex-shoulder-press', name: 'Shoulder Press', category: 'Shoulders', defaultBodyweight: false },
  { id: 'ex-lateral-raises', name: 'Lateral Raises', category: 'Shoulders', defaultBodyweight: false },
  // Arms
  { id: 'ex-bicep-curls', name: 'Bicep Curls', category: 'Arms', defaultBodyweight: false },
  { id: 'ex-triceps-pushdown', name: 'Triceps Pushdown', category: 'Arms', defaultBodyweight: false },
  // Legs
  { id: 'ex-squats', name: 'Squats', category: 'Legs', defaultBodyweight: false },
  { id: 'ex-lunges', name: 'Lunges', category: 'Legs', defaultBodyweight: true },
  { id: 'ex-leg-press', name: 'Leg Press', category: 'Legs', defaultBodyweight: false },
  // Core
  { id: 'ex-plank', name: 'Plank', category: 'Core', defaultBodyweight: true },
  { id: 'ex-crunches', name: 'Crunches', category: 'Core', defaultBodyweight: true },
  // Full body
  { id: 'ex-burpees', name: 'Burpees', category: 'Full body', defaultBodyweight: true },
  {
    id: 'ex-kettlebell-swing',
    name: 'Kettlebell Swing',
    category: 'Full body',
    defaultBodyweight: false,
  },
] as const;

export function filterStarterExercises(
  category: ExerciseCategory | 'All',
  query = '',
): StarterExercise[] {
  const normalized = query.trim().toLowerCase();
  return STARTER_EXERCISE_CATALOG.filter((ex) => {
    if (category !== 'All' && ex.category !== category) {
      return false;
    }
    if (normalized && !ex.name.toLowerCase().includes(normalized)) {
      return false;
    }
    return true;
  });
}
