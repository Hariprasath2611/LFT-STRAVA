-- Migration 007: Sync Idempotency Keys (Milestone 10 — Phase 2)
-- Additive migration only. Existing migrations 001-006 remain untouched.
-- Stores user-scoped idempotency keys transactionally alongside activity mutations
-- so concurrent/retried PATCH and DELETE operations execute at most once.

CREATE TABLE IF NOT EXISTS sync_idempotency_keys (
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key  UUID NOT NULL,
  operation_type   TEXT NOT NULL CHECK (operation_type IN ('create', 'update', 'delete')),
  entity_id        UUID,
  request_hash     TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'processing'
                   CHECK (status IN ('processing', 'completed')),
  response_status  INTEGER,
  response_body    JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  PRIMARY KEY (user_id, idempotency_key),
  CONSTRAINT chk_sync_idempotency_completed_response CHECK (
    (status = 'processing' AND response_status IS NULL AND response_body IS NULL)
    OR
    (status = 'completed' AND response_status IS NOT NULL AND response_body IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS ix_sync_idempotency_keys_expires
  ON sync_idempotency_keys (expires_at);

CREATE INDEX IF NOT EXISTS ix_sync_idempotency_keys_entity
  ON sync_idempotency_keys (user_id, entity_id)
  WHERE entity_id IS NOT NULL;

CREATE TRIGGER trg_sync_idempotency_keys_updated_at
  BEFORE UPDATE ON sync_idempotency_keys
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
