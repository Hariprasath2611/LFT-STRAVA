-- Rollback Migration 006: Firebase UID Identity Mapping

DROP INDEX IF EXISTS ux_users_firebase_uid;

ALTER TABLE users
  DROP COLUMN IF EXISTS firebase_uid;
