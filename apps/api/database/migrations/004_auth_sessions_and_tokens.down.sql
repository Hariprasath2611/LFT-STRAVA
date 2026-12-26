-- Rollback Migration 004: Refresh Sessions & Single-Use Auth Action Tokens

DROP TABLE IF EXISTS auth_action_tokens;
DROP TABLE IF EXISTS refresh_sessions;
