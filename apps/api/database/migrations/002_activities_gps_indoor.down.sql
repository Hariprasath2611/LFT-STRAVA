-- Rollback Migration 002: Unified Activities, Outdoor GPS, Indoor Gym/Swimming & Curated Routes

DROP TABLE IF EXISTS curated_routes;
DROP TABLE IF EXISTS swim_sessions;
DROP TABLE IF EXISTS gym_sets;
DROP TABLE IF EXISTS gym_session_exercises;
DROP TABLE IF EXISTS exercises_catalog;
DROP TABLE IF EXISTS activity_splits;
DROP TABLE IF EXISTS gps_track_chunks;
DROP TABLE IF EXISTS activity_routes;
DROP TABLE IF EXISTS activities;
