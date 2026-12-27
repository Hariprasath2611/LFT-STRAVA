-- Migration 006: Firebase UID Identity Mapping (Milestone 09 — Firebase Auth Migration)
-- Additive migration only. Existing migrations 001-005 remain untouched.
-- Preserves internal users.id UUIDs, profiles, goals, activities, and all relationships.
-- Existing accounts (firebase_uid IS NULL) are preserved untouched and never auto-linked
-- using unverified email addresses.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS firebase_uid TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_firebase_uid
  ON users (firebase_uid)
  WHERE firebase_uid IS NOT NULL;
