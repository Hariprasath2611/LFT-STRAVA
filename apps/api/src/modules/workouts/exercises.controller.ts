import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ExerciseCatalogItem, ExerciseListResponse } from '@lft-strava/shared';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateCustomExerciseDto, ListExercisesQueryDto } from './dto/exercise.dto';
import { ExercisesService } from './exercises.service';

/**
 * Authenticated exercise catalog endpoints combining the 16 canonical standard exercises
 * with the authenticated user's private custom exercises stored in `exercises_catalog`.
 */
@Controller('exercises')
@UseGuards(JwtAuthGuard)
export class ExercisesController {
  constructor(private readonly exercisesService: ExercisesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listExercises(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExercisesQueryDto,
  ): Promise<ExerciseListResponse> {
    return this.exercisesService.listExercises(user.id, query);
  }

  @Get(':exerciseId')
  @Header('Cache-Control', 'no-store')
  getExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exerciseId') exerciseId: string,
  ): Promise<ExerciseCatalogItem> {
    return this.exercisesService.getExerciseById(user.id, exerciseId);
  }

  @Post()
  async createCustomExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomExerciseDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ExerciseCatalogItem> {
    const result = await this.exercisesService.createCustomExercise(user.id, dto);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.item;
  }

  @Delete(':exerciseId')
  @HttpCode(HttpStatus.OK)
  deleteCustomExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exerciseId') exerciseId: string,
  ): Promise<{ deleted: true }> {
    return this.exercisesService.deleteCustomExercise(user.id, exerciseId);
  }
}
