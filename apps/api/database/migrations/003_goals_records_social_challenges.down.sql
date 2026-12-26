-- Rollback Migration 003: Goals, Personal Records, Period Rollups, Social, Challenges & Outbox

DROP TABLE IF EXISTS outbox_events;
DROP TABLE IF EXISTS challenge_participants;
DROP TABLE IF EXISTS challenges;
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS reactions;
DROP TABLE IF EXISTS user_blocks;
DROP TABLE IF EXISTS follows;
DROP TABLE IF EXISTS activity_period_rollups;
DROP TABLE IF EXISTS personal_records;
DROP TABLE IF EXISTS goals;
