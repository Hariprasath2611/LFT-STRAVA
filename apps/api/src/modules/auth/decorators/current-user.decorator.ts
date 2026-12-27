import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { PersistedRole } from '../services/token.service';

export interface AuthenticatedUser {
  id: string;
  firebaseUid?: string | null;
  email: string;
  role: PersistedRole;
  sessionId: string;
  emailVerified: boolean;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
