-- Rollback Migration 007: Sync Idempotency Keys

DROP TRIGGER IF EXISTS trg_sync_idempotency_keys_updated_at ON sync_idempotency_keys;
DROP INDEX IF EXISTS ix_sync_idempotency_keys_entity;
DROP INDEX IF EXISTS ix_sync_idempotency_keys_expires;
DROP TABLE IF EXISTS sync_idempotency_keys;
