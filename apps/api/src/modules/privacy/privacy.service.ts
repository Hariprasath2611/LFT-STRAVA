import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PrivacySettingsResponse } from '@lft-strava/shared';
import { DatabaseService } from '../../database/database.service';
import {
  UsersRepository,
  type PrivacySettingsRecord,
} from '../../database/repositories/users.repository';
import { AppLoggerService } from '../../logger/app-logger.service';
import type { UpdatePrivacySettingsDto } from './dto/privacy.dto';
import { RouteMaskingService } from './route-masking.service';

@Injectable()
export class PrivacyService {
  constructor(
    private readonly database: DatabaseService,
    private readonly usersRepo: UsersRepository,
    private readonly routeMaskingService: RouteMaskingService,
    private readonly logger: AppLoggerService,
  ) {}

  async getMyPrivacySettings(userId: string): Promise<PrivacySettingsResponse> {
    const user = await this.usersRepo.findById(userId);
    if (!user) {
      throw new NotFoundException('User account not found.');
    }
    const existing = await this.usersRepo.getPrivacySettings(userId);
    const row = existing ?? (await this.usersRepo.getOrCreateDefaultPrivacy(userId));
    return this.toResponse(row);
  }

  async updateMyPrivacySettings(
    userId: string,
    dto: UpdatePrivacySettingsDto,
  ): Promise<PrivacySettingsResponse> {
    if (
      dto.defaultVisibility === undefined &&
      dto.hideRouteStartEnd === undefined &&
      dto.maskRadiusM === undefined &&
      dto.showOnLeaderboards === undefined &&
      dto.publicProfile === undefined
    ) {
      throw new BadRequestException('Provide at least one privacy setting to update.');
    }

    const updated = await this.database.withTransaction(async (client) => {
      const user = await this.usersRepo.findById(userId, client);
      if (!user) {
        throw new NotFoundException('User account not found.');
      }

      const previous = await this.usersRepo.getPrivacySettings(userId, client);
      const next = await this.usersRepo.upsertPrivacySettings(
        {
          userId,
          defaultVisibility: dto.defaultVisibility,
          hideRouteStartEnd: dto.hideRouteStartEnd,
          maskRadiusM: dto.maskRadiusM,
          showOnLeaderboards: dto.showOnLeaderboards,
          publicProfile: dto.publicProfile,
        },
        client,
      );

      const maskingChanged =
        !previous ||
        previous.hide_route_start_end !== next.hide_route_start_end ||
        previous.mask_radius_m !== next.mask_radius_m ||
        dto.hideRouteStartEnd !== undefined ||
        dto.maskRadiusM !== undefined;

      if (maskingChanged) {
        await this.routeMaskingService.recomputeMaskedRoutesForUser(
          userId,
          {
            hideRouteStartEnd: Boolean(next.hide_route_start_end),
            maskRadiusM: next.mask_radius_m,
          },
          client,
        );
      }

      return next;
    });

    this.logger.info(
      'Privacy settings updated',
      {
        userId,
        defaultVisibility: updated.default_visibility,
        hideRouteStartEnd: Boolean(updated.hide_route_start_end),
        maskRadiusM: updated.mask_radius_m,
      },
      'PrivacyService',
    );
    return this.toResponse(updated);
  }

  private toResponse(row: PrivacySettingsRecord): PrivacySettingsResponse {
    return {
      defaultVisibility: row.default_visibility,
      hideRouteStartEnd: Boolean(row.hide_route_start_end),
      maskRadiusM: row.mask_radius_m,
      showOnLeaderboards: Boolean(row.show_on_leaderboards),
      publicProfile: Boolean(row.public_profile),
      updatedAtUtc: row.updated_at.toISOString(),
    };
  }
}
