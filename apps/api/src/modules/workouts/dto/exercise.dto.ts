import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  EXERCISE_CATEGORIES,
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_LIMITS,
  EXERCISE_SCOPES,
  normalizeExerciseName,
  type ExerciseCategory,
  type ExerciseEquipmentType,
  type ExerciseScope,
} from '@lft-strava/shared';

export class ListExercisesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(EXERCISE_LIMITS.MAX_NAME_LENGTH)
  q?: string;

  @IsOptional()
  @IsIn([...EXERCISE_CATEGORIES, 'All'])
  category?: ExerciseCategory | 'All';

  @IsOptional()
  @IsIn(EXERCISE_SCOPES)
  scope?: ExerciseScope;
}

export class CreateCustomExerciseDto {
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @Transform(({ value }) => (typeof value === 'string' ? normalizeExerciseName(value) : value))
  @IsString()
  @MinLength(EXERCISE_LIMITS.MIN_NAME_LENGTH)
  @MaxLength(EXERCISE_LIMITS.MAX_NAME_LENGTH)
  name!: string;

  @IsIn(EXERCISE_CATEGORIES)
  category!: ExerciseCategory;

  @IsIn(EXERCISE_EQUIPMENT_TYPES)
  equipmentType!: ExerciseEquipmentType;

  @IsOptional()
  @IsBoolean()
  defaultBodyweight?: boolean;
}
