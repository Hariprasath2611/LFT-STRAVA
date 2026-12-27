import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  FIREBASE_TOKEN_VERIFIER,
  type FirebaseTokenVerifier,
} from '../services/firebase-admin.service';
import { FirebaseIdentityService } from '../services/firebase-identity.service';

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

/**
 * Verifies Firebase ID tokens exclusively through Firebase Admin SDK and maps the
 * verified Firebase UID to the stable internal PostgreSQL `users.id` UUID.
 * Class name retained for seamless compatibility with existing module imports.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(FIREBASE_TOKEN_VERIFIER) private readonly tokenVerifier: FirebaseTokenVerifier,
    private readonly identityService: FirebaseIdentityService,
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

    const verified = await this.tokenVerifier.verifyIdToken(token);
    const { user } = await this.identityService.resolveOrProvisionUser(verified);

    request.user = {
      id: user.id,
      firebaseUid: verified.uid,
      email: user.email,
      role: user.role,
      sessionId: verified.uid,
      emailVerified: user.email_verified_at !== null,
    };

    return true;
  }
}
