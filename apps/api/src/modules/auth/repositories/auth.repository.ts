import { Injectable } from '@nestjs/common';
import type { ClientPlatform, ExperienceLevel, OAuthProvider } from '@lft-strava/shared';
import { DatabaseService } from '../../../database/database.service';
import type { QueryExecutor } from '../../../database/database.types';
import { BaseRepository } from '../../../database/repositories/base.repository';
import type { PersistedRole } from '../services/token.service';

export interface AuthUserRow {
  id: string;
  firebase_uid: string | null;
  email: string;
  password_hash: string | null;
  email_verified_at: Date | null;
  role: PersistedRole;
  status: 'active' | 'pending_deletion' | 'suspended';
  display_name: string;
  username: string;
  experience_level: ExperienceLevel;
  created_at: Date;
  updated_at: Date;
}

export interface RefreshSessionRow {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  device_label: string | null;
  platform: ClientPlatform | null;
  user_agent: string | null;
  expires_at_utc: Date;
  revoked_at_utc: Date | null;
  revoked_reason: string | null;
  replaced_by_session_id: string | null;
  last_used_at_utc: Date | null;
  created_at: Date;
}

export interface AuthActionTokenRow {
  id: string;
  user_id: string;
  purpose: 'email_verification' | 'password_reset';
  token_hash: string;
  expires_at_utc: Date;
  consumed_at_utc: Date | null;
  created_at: Date;
}

export interface AuthIdentityRow {
  id: string;
  user_id: string;
  provider: OAuthProvider;
  provider_subject: string;
  created_at: Date;
}

export interface CreateEmailUserInput {
  email: string;
  passwordHash: string;
  displayName: string;
  username: string;
}

export interface CreateOAuthUserInput {
  email: string;
  emailVerified: boolean;
  displayName: string;
  username: string;
  provider: OAuthProvider;
  providerSubject: string;
}

export interface CreateRefreshSessionInput {
  userId: string;
  familyId?: string;
  tokenHash: string;
  expiresAtUtc: Date;
  deviceLabel?: string | null;
  platform?: ClientPlatform | null;
  userAgent?: string | null;
}

const USER_WITH_PROFILE_SELECT = `
  SELECT
    u.id,
    u.firebase_uid,
    u.email,
    u.password_hash,
    u.email_verified_at,
    u.role,
    u.status,
    COALESCE(p.display_name, split_part(u.email, '@', 1)) AS display_name,
    COALESCE(p.username, 'athlete_' || left(u.id::text, 8)) AS username,
    COALESCE(p.experience_level, 'new') AS experience_level,
    u.created_at,
    u.updated_at
  FROM users u
  LEFT JOIN user_profiles p ON p.user_id = u.id
`;

@Injectable()
export class AuthRepository extends BaseRepository {
  constructor(database: DatabaseService) {
    super(database);
  }

  async findUserByEmail(email: string, executor?: QueryExecutor): Promise<AuthUserRow | null> {
    const res = await this.execute<AuthUserRow>(
      `${USER_WITH_PROFILE_SELECT} WHERE lower(u.email) = lower($1)`,
      [email],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findUserById(userId: string, executor?: QueryExecutor): Promise<AuthUserRow | null> {
    const res = await this.execute<AuthUserRow>(
      `${USER_WITH_PROFILE_SELECT} WHERE u.id = $1`,
      [userId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findUserByFirebaseUid(
    firebaseUid: string,
    executor?: QueryExecutor,
  ): Promise<AuthUserRow | null> {
    const res = await this.execute<AuthUserRow>(
      `${USER_WITH_PROFILE_SELECT} WHERE u.firebase_uid = $1`,
      [firebaseUid],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async createFirebaseUser(
    input: {
      firebaseUid: string;
      email: string;
      emailVerified: boolean;
      displayName: string;
      username: string;
    },
    executor?: QueryExecutor,
  ): Promise<AuthUserRow> {
    const userRes = await this.execute<{ id: string }>(
      `INSERT INTO users (firebase_uid, email, password_hash, email_verified_at, role, status)
       VALUES ($1, lower($2), NULL, CASE WHEN $3 THEN NOW() ELSE NULL END, 'user', 'active')
       RETURNING id`,
      [input.firebaseUid, input.email, input.emailVerified],
      executor,
    );
    const userId = userRes.rows[0]!.id;
    await this.initializeUserProfileDefaults(userId, input.displayName, input.username, executor);
    return (await this.findUserById(userId, executor))!;
  }

  async linkFirebaseUidToUser(
    userId: string,
    firebaseUid: string,
    executor?: QueryExecutor,
  ): Promise<AuthUserRow> {
    await this.execute(
      `UPDATE users SET firebase_uid = $2 WHERE id = $1 AND firebase_uid IS NULL`,
      [userId, firebaseUid],
      executor,
    );
    return (await this.findUserById(userId, executor))!;
  }

  async updateDisplayName(
    userId: string,
    displayName: string,
    executor?: QueryExecutor,
  ): Promise<AuthUserRow> {
    await this.execute(
      `UPDATE user_profiles SET display_name = $2 WHERE user_id = $1`,
      [userId, displayName.trim().slice(0, 120)],
      executor,
    );
    return (await this.findUserById(userId, executor))!;
  }

  async markAccountPendingDeletion(userId: string, executor?: QueryExecutor): Promise<void> {
    await this.execute(
      `UPDATE users SET status = 'pending_deletion' WHERE id = $1`,
      [userId],
      executor,
    );
  }

  async isUsernameTaken(
    username: string,
    executor?: QueryExecutor,
    excludeUserId?: string,
  ): Promise<boolean> {
    const res = excludeUserId
      ? await this.execute<{ exists: boolean }>(
          `SELECT EXISTS(
             SELECT 1
             FROM user_profiles
             WHERE lower(username) = lower($1)
               AND user_id <> $2
           ) AS exists`,
          [username, excludeUserId],
          executor,
        )
      : await this.execute<{ exists: boolean }>(
          `SELECT EXISTS(SELECT 1 FROM user_profiles WHERE lower(username) = lower($1)) AS exists`,
          [username],
          executor,
        );
    return Boolean(res.rows[0]?.exists);
  }

  async createEmailUser(
    input: CreateEmailUserInput,
    executor?: QueryExecutor,
  ): Promise<AuthUserRow> {
    const userRes = await this.execute<{ id: string }>(
      `INSERT INTO users (email, password_hash, role, status)
       VALUES (lower($1), $2, 'user', 'active')
       RETURNING id`,
      [input.email, input.passwordHash],
      executor,
    );
    const userId = userRes.rows[0]!.id;

    await this.initializeUserProfileDefaults(userId, input.displayName, input.username, executor);
    return (await this.findUserById(userId, executor))!;
  }

  async createOAuthUser(
    input: CreateOAuthUserInput,
    executor?: QueryExecutor,
  ): Promise<AuthUserRow> {
    const userRes = await this.execute<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified_at, role, status)
       VALUES (lower($1), NULL, CASE WHEN $2 THEN NOW() ELSE NULL END, 'user', 'active')
       RETURNING id`,
      [input.email, input.emailVerified],
      executor,
    );
    const userId = userRes.rows[0]!.id;

    await this.execute(
      `INSERT INTO auth_identities (user_id, provider, provider_subject)
       VALUES ($1, $2, $3)`,
      [userId, input.provider, input.providerSubject],
      executor,
    );

    await this.initializeUserProfileDefaults(userId, input.displayName, input.username, executor);
    return (await this.findUserById(userId, executor))!;
  }

  private async initializeUserProfileDefaults(
    userId: string,
    displayName: string,
    username: string,
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `INSERT INTO user_profiles (user_id, display_name, username, experience_level)
       VALUES ($1, $2, $3, 'new')`,
      [userId, displayName, username],
      executor,
    );
    await this.execute(
      `INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [userId],
      executor,
    );
    await this.execute(
      `INSERT INTO privacy_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [userId],
      executor,
    );
  }

  async findIdentity(
    provider: OAuthProvider,
    providerSubject: string,
    executor?: QueryExecutor,
  ): Promise<AuthIdentityRow | null> {
    const res = await this.execute<AuthIdentityRow>(
      `SELECT id, user_id, provider, provider_subject, created_at
       FROM auth_identities
       WHERE provider = $1 AND provider_subject = $2`,
      [provider, providerSubject],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async linkIdentity(
    userId: string,
    provider: OAuthProvider,
    providerSubject: string,
    executor?: QueryExecutor,
  ): Promise<AuthIdentityRow> {
    const res = await this.execute<AuthIdentityRow>(
      `INSERT INTO auth_identities (user_id, provider, provider_subject)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, provider, provider_subject, created_at`,
      [userId, provider, providerSubject],
      executor,
    );
    return res.rows[0]!;
  }

  async markEmailVerified(userId: string, executor?: QueryExecutor): Promise<void> {
    await this.execute(
      `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $1`,
      [userId],
      executor,
    );
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    executor?: QueryExecutor,
  ): Promise<void> {
    await this.execute(
      `UPDATE users SET password_hash = $2 WHERE id = $1`,
      [userId, passwordHash],
      executor,
    );
  }

  async createActionToken(
    userId: string,
    purpose: 'email_verification' | 'password_reset',
    tokenHash: string,
    expiresAtUtc: Date,
    executor?: QueryExecutor,
  ): Promise<AuthActionTokenRow> {
    // Invalidate prior unconsumed tokens of the same purpose for this user.
    await this.execute(
      `UPDATE auth_action_tokens
       SET consumed_at_utc = NOW()
       WHERE user_id = $1 AND purpose = $2 AND consumed_at_utc IS NULL`,
      [userId, purpose],
      executor,
    );

    const res = await this.execute<AuthActionTokenRow>(
      `INSERT INTO auth_action_tokens (user_id, purpose, token_hash, expires_at_utc)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [userId, purpose, tokenHash, expiresAtUtc.toISOString()],
      executor,
    );
    return res.rows[0]!;
  }

  async consumeActionToken(
    tokenHash: string,
    purpose: 'email_verification' | 'password_reset',
    executor?: QueryExecutor,
  ): Promise<AuthActionTokenRow | null> {
    const res = await this.execute<AuthActionTokenRow>(
      `UPDATE auth_action_tokens
       SET consumed_at_utc = NOW()
       WHERE token_hash = $1
         AND purpose = $2
         AND consumed_at_utc IS NULL
         AND expires_at_utc > NOW()
       RETURNING *`,
      [tokenHash, purpose],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async createRefreshSession(
    input: CreateRefreshSessionInput,
    executor?: QueryExecutor,
  ): Promise<RefreshSessionRow> {
    const res = await this.execute<RefreshSessionRow>(
      `INSERT INTO refresh_sessions (
         user_id, family_id, token_hash, device_label, platform, user_agent, expires_at_utc
       )
       VALUES ($1, COALESCE($2::uuid, gen_random_uuid()), $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        input.userId,
        input.familyId ?? null,
        input.tokenHash,
        input.deviceLabel ?? null,
        input.platform ?? 'unknown',
        input.userAgent ?? null,
        input.expiresAtUtc.toISOString(),
      ],
      executor,
    );
    return res.rows[0]!;
  }

  async findRefreshSessionByHash(
    tokenHash: string,
    forUpdate = false,
    executor?: QueryExecutor,
  ): Promise<RefreshSessionRow | null> {
    const lockClause = forUpdate ? 'FOR UPDATE' : '';
    const res = await this.execute<RefreshSessionRow>(
      `SELECT * FROM refresh_sessions WHERE token_hash = $1 ${lockClause}`,
      [tokenHash],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async findSessionById(
    sessionId: string,
    executor?: QueryExecutor,
  ): Promise<RefreshSessionRow | null> {
    const res = await this.execute<RefreshSessionRow>(
      `SELECT * FROM refresh_sessions WHERE id = $1`,
      [sessionId],
      executor,
    );
    return res.rows[0] ?? null;
  }

  async rotateRefreshSession(
    oldSessionId: string,
    nextInput: CreateRefreshSessionInput,
    executor?: QueryExecutor,
  ): Promise<RefreshSessionRow> {
    const nextSession = await this.createRefreshSession(nextInput, executor);
    await this.execute(
      `UPDATE refresh_sessions
       SET revoked_at_utc = NOW(),
           revoked_reason = 'rotated',
           replaced_by_session_id = $2,
           last_used_at_utc = NOW()
       WHERE id = $1`,
      [oldSessionId, nextSession.id],
      executor,
    );
    return nextSession;
  }

  async revokeSessionById(
    sessionId: string,
    userId: string,
    reason: string,
    executor?: QueryExecutor,
  ): Promise<boolean> {
    const res = await this.execute(
      `UPDATE refresh_sessions
       SET revoked_at_utc = COALESCE(revoked_at_utc, NOW()),
           revoked_reason = COALESCE(revoked_reason, $3)
       WHERE id = $1 AND user_id = $2 AND revoked_at_utc IS NULL`,
      [sessionId, userId, reason],
      executor,
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeSessionFamily(
    familyId: string,
    reason: string,
    executor?: QueryExecutor,
  ): Promise<number> {
    const res = await this.execute(
      `UPDATE refresh_sessions
       SET revoked_at_utc = NOW(),
           revoked_reason = $2
       WHERE family_id = $1 AND revoked_at_utc IS NULL`,
      [familyId, reason],
      executor,
    );
    return res.rowCount ?? 0;
  }

  async revokeAllUserSessions(
    userId: string,
    reason: string,
    exceptSessionId?: string,
    executor?: QueryExecutor,
  ): Promise<number> {
    const params: unknown[] = [userId, reason];
    let exceptClause = '';
    if (exceptSessionId) {
      params.push(exceptSessionId);
      exceptClause = 'AND id <> $3';
    }
    const res = await this.execute(
      `UPDATE refresh_sessions
       SET revoked_at_utc = NOW(),
           revoked_reason = $2
       WHERE user_id = $1 AND revoked_at_utc IS NULL ${exceptClause}`,
      params,
      executor,
    );
    return res.rowCount ?? 0;
  }

  async listActiveSessions(
    userId: string,
    executor?: QueryExecutor,
  ): Promise<RefreshSessionRow[]> {
    const res = await this.execute<RefreshSessionRow>(
      `SELECT *
       FROM refresh_sessions
       WHERE user_id = $1
         AND revoked_at_utc IS NULL
         AND expires_at_utc > NOW()
       ORDER BY COALESCE(last_used_at_utc, created_at) DESC`,
      [userId],
      executor,
    );
    return res.rows;
  }

  async cleanupExpiredArtifacts(
    retentionDays = 7,
    executor?: QueryExecutor,
  ): Promise<{ deletedSessions: number; deletedActionTokens: number }> {
    const sessionRes = await this.execute(
      `DELETE FROM refresh_sessions
       WHERE expires_at_utc < NOW() - make_interval(days => $1)
          OR (revoked_at_utc IS NOT NULL AND revoked_at_utc < NOW() - make_interval(days => $1))`,
      [retentionDays],
      executor,
    );
    const tokenRes = await this.execute(
      `DELETE FROM auth_action_tokens
       WHERE expires_at_utc < NOW() - make_interval(days => $1)
          OR (consumed_at_utc IS NOT NULL AND consumed_at_utc < NOW() - make_interval(days => $1))`,
      [retentionDays],
      executor,
    );
    return {
      deletedSessions: sessionRes.rowCount ?? 0,
      deletedActionTokens: tokenRes.rowCount ?? 0,
    };
  }
}
