-- Rollback Migration 001: Identity, Profiles, Preferences & Privacy Settings
-- Extensions (postgis, pg_trgm, pgcrypto) are kept intentionally.

DROP TABLE IF EXISTS privacy_settings;
DROP TABLE IF EXISTS user_preferences;
DROP TABLE IF EXISTS user_profiles;
DROP TABLE IF EXISTS auth_identities;
DROP TABLE IF EXISTS users;
DROP FUNCTION IF EXISTS set_updated_at();
