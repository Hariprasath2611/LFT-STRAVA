import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';

export const OWNER_PARAM_KEY = 'lft_strava:owner_param';

export const RequireOwnership = (paramName = 'userId') => SetMetadata(OWNER_PARAM_KEY, paramName);

export function assertOwnershipOrAdmin(actor: AuthenticatedUser, ownerUserId: string): void {
  if (actor.id === ownerUserId || actor.role === 'admin') {
    return;
  }
  throw new ForbiddenException('You do not have permission to access this resource.');
}

@Injectable()
export class OwnershipGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const paramName = this.reflector.getAllAndOverride<string | undefined>(OWNER_PARAM_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!paramName) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const actor = request.user;
    const targetOwnerId = request.params?.[paramName];

    if (!actor || typeof targetOwnerId !== 'string' || !targetOwnerId) {
      throw new ForbiddenException('Unable to verify resource ownership.');
    }

    assertOwnershipOrAdmin(actor, targetOwnerId);
    return true;
  }
}
