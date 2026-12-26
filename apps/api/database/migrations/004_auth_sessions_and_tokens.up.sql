-- Migration 004: Refresh Sessions & Single-Use Auth Action Tokens (Milestone 03)
-- Additive migration only. Existing Milestone 02 migrations (001-003) remain untouched.

CREATE TABLE refresh_sessions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id              UUID NOT NULL DEFAULT gen_random_uuid(),
  token_hash             TEXT NOT NULL UNIQUE,
  device_label           TEXT CHECK (device_label IS NULL OR char_length(device_label) <= 120),
  platform               TEXT CHECK (platform IS NULL OR platform IN ('ios', 'android', 'web', 'unknown')),
  user_agent             TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  expires_at_utc         TIMESTAMPTZ NOT NULL,
  revoked_at_utc         TIMESTAMPTZ,
  revoked_reason         TEXT CHECK (revoked_reason IS NULL OR char_length(revoked_reason) <= 64),
  replaced_by_session_id UUID REFERENCES refresh_sessions(id) ON DELETE SET NULL,
  last_used_at_utc       TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_refresh_sessions_expiry CHECK (expires_at_utc > created_at)
);

CREATE INDEX ix_refresh_sessions_user_active
  ON refresh_sessions (user_id, expires_at_utc DESC)
  WHERE revoked_at_utc IS NULL;

CREATE INDEX ix_refresh_sessions_family_id
  ON refresh_sessions (family_id);

CREATE INDEX ix_refresh_sessions_expires_at
  ON refresh_sessions (expires_at_utc);

CREATE TABLE auth_action_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose         TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at_utc  TIMESTAMPTZ NOT NULL,
  consumed_at_utc TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_auth_action_tokens_expiry CHECK (expires_at_utc > created_at)
);

CREATE INDEX ix_auth_action_tokens_user_purpose
  ON auth_action_tokens (user_id, purpose, created_at DESC)
  WHERE consumed_at_utc IS NULL;

CREATE INDEX ix_auth_action_tokens_expires_at
  ON auth_action_tokens (expires_at_utc);
