import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthRepository } from '../repositories/auth.repository';
import { TokenService } from '../services/token.service';

function extractBearerToken(request: Request): string | null {
  const header = request.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const [scheme, value] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !value?.trim()) {
    return null;
  }
  return value.trim();
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenService: TokenService,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException('Authentication token is required.');
    }

    const claims = this.tokenService.verifyAccessToken(token);

    // Confirm session is still active so logout / logout-all / reuse revocation take effect immediately.
    const session = await this.authRepository.findSessionById(claims.sid);
    if (
      !session ||
      session.user_id !== claims.sub ||
      session.revoked_at_utc !== null ||
      session.expires_at_utc.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Session is no longer active.');
    }

    const user = await this.authRepository.findUserById(claims.sub);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Account is not active.');
    }

    request.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
      emailVerified: user.email_verified_at !== null,
    };

    return true;
  }
}
