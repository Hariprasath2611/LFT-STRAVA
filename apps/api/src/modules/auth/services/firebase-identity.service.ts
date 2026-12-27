import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuthUserSummary } from '@lft-strava/shared';
import { DatabaseError } from '../../../database/database.errors';
import { DatabaseService } from '../../../database/database.service';
import type { QueryExecutor } from '../../../database/database.types';
import { AuthRepository, type AuthUserRow } from '../repositories/auth.repository';
import type { VerifiedFirebaseToken } from './firebase-admin.service';

function slugifyUsernameBase(seed: string): string {
  const cleaned = seed
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '_')
    .replaceAll(/^_+|_+$/g, '');
  if (cleaned.length >= 3) {
    return cleaned.slice(0, 28);
  }
  return `athlete_${cleaned || 'lft'}`;
}

export function toAuthUserSummary(user: AuthUserRow): AuthUserSummary {
  return {
    id: user.id,
    firebaseUid: user.firebase_uid ?? null,
    email: user.email,
    emailVerified: user.email_verified_at !== null,
    role: user.role,
    status: user.status,
    displayName: user.display_name,
    username: user.username,
    experienceLevel: user.experience_level,
  };
}

/**
 * Maps verified Firebase UIDs to stable internal PostgreSQL `users.id` UUIDs.
 * - Transactional first-login provisioning with concurrent race safety (23505 re-read).
 * - Never auto-links existing accounts using an unverified email address.
 * - Never trusts client-provided UIDs or roles.
 */
@Injectable()
export class FirebaseIdentityService {
  constructor(
    private readonly database: DatabaseService,
    private readonly authRepository: AuthRepository,
  ) {}

  async resolveOrProvisionUser(
    token: VerifiedFirebaseToken,
  ): Promise<{ user: AuthUserRow; isNewUser: boolean }> {
    const byUid = await this.authRepository.findUserByFirebaseUid(token.uid);
    if (byUid) {
      this.assertAccountActive(byUid);
      if (token.emailVerified && byUid.email_verified_at === null) {
        await this.authRepository.markEmailVerified(byUid.id);
        const refreshed = await this.authRepository.findUserById(byUid.id);
        if (refreshed) {
          return { user: refreshed, isNewUser: false };
        }
      }
      return { user: byUid, isNewUser: false };
    }

    if (!token.email) {
      throw new UnauthorizedException('Firebase identity is missing a verified email address.');
    }

    const normalizedEmail = token.email.trim().toLowerCase();

    try {
      const result = await this.database.withTransaction(async (client) => {
        const existingByEmail = await this.authRepository.findUserByEmail(normalizedEmail, client);
        if (existingByEmail) {
          // Strict anti-account-takeover guard: NEVER auto-link using an unverified email!
          if (existingByEmail.firebase_uid && existingByEmail.firebase_uid !== token.uid) {
            throw new ConflictException(
              'An account with this email is already linked to a different identity.',
            );
          }
          if (!token.emailVerified || existingByEmail.email_verified_at === null) {
            throw new ConflictException(
              'An existing account matches this email. Verify your email before linking.',
            );
          }
          this.assertAccountActive(existingByEmail);
          const linked = await this.authRepository.linkFirebaseUidToUser(
            existingByEmail.id,
            token.uid,
            client,
          );
          return { user: linked, isNewUser: false };
        }

        const displayName =
          token.displayName?.trim() || normalizedEmail.split('@')[0] || 'LFT Athlete';
        const username = await this.generateUniqueUsername(displayName, client);
        const created = await this.authRepository.createFirebaseUser(
          {
            firebaseUid: token.uid,
            email: normalizedEmail,
            emailVerified: token.emailVerified,
            displayName,
            username,
          },
          client,
        );
        return { user: created, isNewUser: true };
      });

      return result;
    } catch (error) {
      // Handle concurrent first-login race safely by re-reading the winning row.
      if (error instanceof DatabaseError && error.code === 'UNIQUE_VIOLATION') {
        const winner = await this.authRepository.findUserByFirebaseUid(token.uid);
        if (winner) {
          this.assertAccountActive(winner);
          return { user: winner, isNewUser: false };
        }
      }
      throw error;
    }
  }

  private assertAccountActive(user: AuthUserRow): void {
    if (user.status === 'suspended') {
      throw new ForbiddenException('This account has been suspended.');
    }
    if (user.status === 'pending_deletion') {
      throw new ForbiddenException('This account is scheduled for deletion and cannot sign in.');
    }
  }

  private async generateUniqueUsername(seed: string, executor?: QueryExecutor): Promise<string> {
    const base = slugifyUsernameBase(seed);
    if (!(await this.authRepository.isUsernameTaken(base, executor))) {
      return base;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = randomBytes(3).toString('hex');
      const candidate = `${base.slice(0, 33)}_${suffix}`;
      if (!(await this.authRepository.isUsernameTaken(candidate, executor))) {
        return candidate;
      }
    }
    return `athlete_${randomBytes(6).toString('hex')}`;
  }
}
