-- Migration 001: Identity, Profiles, Preferences & Privacy Settings
-- Structural foundation only (NO auth flows implemented in Milestone 02).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             TEXT NOT NULL,
  password_hash     TEXT,
  email_verified_at TIMESTAMPTZ,
  role              TEXT NOT NULL DEFAULT 'user'
                    CHECK (role IN ('user', 'moderator', 'admin')),
  status            TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'pending_deletion', 'suspended')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX ux_users_email_lower ON users (lower(email));

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE auth_identities (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider         TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  provider_subject TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_auth_identities_provider_subject UNIQUE (provider, provider_subject)
);

CREATE INDEX ix_auth_identities_user_id ON auth_identities (user_id);

CREATE TABLE user_profiles (
  user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name     TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 120),
  username         TEXT NOT NULL CHECK (char_length(username) BETWEEN 3 AND 40),
  experience_level TEXT NOT NULL DEFAULT 'new'
                   CHECK (experience_level IN ('new', 'mid', 'pro')),
  preferred_sports TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  bio              TEXT CHECK (bio IS NULL OR char_length(bio) <= 500),
  avatar_url       TEXT,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_profiles_preferred_sports
    CHECK (preferred_sports <@ ARRAY['running', 'walking', 'cycling', 'hiking', 'gym', 'swimming']::TEXT[])
);

CREATE UNIQUE INDEX ux_user_profiles_username_lower ON user_profiles (lower(username));
CREATE INDEX ix_user_profiles_username_trgm ON user_profiles USING GIN (lower(username) gin_trgm_ops);
CREATE INDEX ix_user_profiles_display_name_trgm ON user_profiles USING GIN (lower(display_name) gin_trgm_ops);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_preferences (
  user_id               UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  distance_unit         TEXT NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km', 'mi')),
  elevation_unit        TEXT NOT NULL DEFAULT 'm' CHECK (elevation_unit IN ('m', 'ft')),
  gym_mass_unit         TEXT NOT NULL DEFAULT 'kg' CHECK (gym_mass_unit IN ('kg', 'lb')),
  reduce_motion         BOOLEAN NOT NULL DEFAULT FALSE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  timezone              TEXT NOT NULL DEFAULT 'UTC',
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON user_preferences
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE privacy_settings (
  user_id              UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_visibility   TEXT NOT NULL DEFAULT 'followers_only'
                       CHECK (default_visibility IN ('only_me', 'followers_only', 'everyone')),
  hide_route_start_end BOOLEAN NOT NULL DEFAULT TRUE,
  mask_radius_m        INTEGER NOT NULL DEFAULT 500
                       CHECK (mask_radius_m IN (200, 500, 1000)),
  show_on_leaderboards BOOLEAN NOT NULL DEFAULT TRUE,
  public_profile       BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_privacy_settings_updated_at
  BEFORE UPDATE ON privacy_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
