import { SetMetadata } from '@nestjs/common';
import type { PersistedRole } from '../services/token.service';

export const ROLES_KEY = 'lft_strava:roles';

export const Roles = (...roles: PersistedRole[]) => SetMetadata(ROLES_KEY, roles);
