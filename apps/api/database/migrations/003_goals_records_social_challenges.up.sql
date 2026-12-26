-- Migration 003: Goals, Personal Records, Period Rollups, Social, Challenges & Transactional Outbox

CREATE TABLE goals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_type       TEXT NOT NULL
                  CHECK (goal_type IN ('weekly_distance', 'monthly_activities', 'custom_distance', 'custom_time', 'daily_steps')),
  target_value_si DOUBLE PRECISION NOT NULL CHECK (target_value_si > 0),
  eligible_sports TEXT[] NOT NULL DEFAULT ARRAY['running', 'walking', 'cycling', 'hiking', 'gym', 'swimming']::TEXT[],
  starts_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at_utc     TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'achieved', 'archived')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_goals_time_order CHECK (ends_at_utc IS NULL OR ends_at_utc > starts_at_utc),
  CONSTRAINT chk_goals_sports
    CHECK (eligible_sports <@ ARRAY['running', 'walking', 'cycling', 'hiking', 'gym', 'swimming']::TEXT[])
);

CREATE INDEX ix_goals_user_status ON goals (user_id, status);

CREATE TRIGGER trg_goals_updated_at
  BEFORE UPDATE ON goals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE personal_records (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_type         TEXT NOT NULL
                     CHECK (sport_type IN ('running', 'walking', 'cycling', 'hiking', 'gym', 'swimming')),
  record_category    TEXT NOT NULL
                     CHECK (record_category IN (
                       'best_1k', 'best_5k', 'best_10k', 'longest_distance',
                       'best_avg_pace', 'highest_elevation_gain', 'longest_swim', 'gym_exercise_max'
                     )),
  value_si           DOUBLE PRECISION NOT NULL CHECK (value_si > 0),
  achieved_at_utc    TIMESTAMPTZ NOT NULL,
  source_activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  CONSTRAINT ux_personal_records_user_sport_cat UNIQUE (user_id, sport_type, record_category)
);

CREATE INDEX ix_personal_records_source ON personal_records (source_activity_id);

CREATE TABLE activity_period_rollups (
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period_type         TEXT NOT NULL CHECK (period_type IN ('week', 'month')),
  period_start_local  DATE NOT NULL,
  sport_type          TEXT NOT NULL
                      CHECK (sport_type IN ('running', 'walking', 'cycling', 'hiking', 'gym', 'swimming')),
  activity_count      INTEGER NOT NULL DEFAULT 0 CHECK (activity_count >= 0),
  total_distance_m    DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (total_distance_m >= 0),
  total_moving_s      INTEGER NOT NULL DEFAULT 0 CHECK (total_moving_s >= 0),
  total_elevation_m   DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (total_elevation_m >= 0),
  total_gym_volume_kg DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (total_gym_volume_kg >= 0),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, period_type, period_start_local, sport_type)
);

CREATE TRIGGER trg_activity_period_rollups_updated_at
  BEFORE UPDATE ON activity_period_rollups
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE follows (
  follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'requested')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, followee_id),
  CONSTRAINT chk_follows_no_self CHECK (follower_id <> followee_id)
);

CREATE INDEX ix_follows_followee_status ON follows (followee_id, status);

CREATE TABLE user_blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_user_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX ix_user_blocks_blocked ON user_blocks (blocked_id);

CREATE TABLE reactions (
  activity_id   UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction_type TEXT NOT NULL CHECK (reaction_type IN ('like', 'fire', 'clap')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (activity_id, user_id, reaction_type)
);

CREATE TABLE comments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id    UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  author_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body           TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at_utc TIMESTAMPTZ
);

CREATE INDEX ix_comments_activity_created
  ON comments (activity_id, created_at ASC)
  WHERE deleted_at_utc IS NULL;

CREATE TABLE challenges (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  description     TEXT,
  eligible_sports TEXT[] NOT NULL,
  metric_type     TEXT NOT NULL CHECK (metric_type IN ('distance', 'active_time', 'workout_count', 'streak')),
  target_value_si DOUBLE PRECISION NOT NULL CHECK (target_value_si > 0),
  starts_at_utc   TIMESTAMPTZ NOT NULL,
  ends_at_utc     TIMESTAMPTZ NOT NULL,
  rules_summary   TEXT,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'upcoming', 'active', 'completed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_challenges_time_order CHECK (ends_at_utc > starts_at_utc),
  CONSTRAINT chk_challenges_sports
    CHECK (eligible_sports <@ ARRAY['running', 'walking', 'cycling', 'hiking', 'gym', 'swimming']::TEXT[])
);

CREATE INDEX ix_challenges_status_dates ON challenges (status, starts_at_utc, ends_at_utc);

CREATE TRIGGER trg_challenges_updated_at
  BEFORE UPDATE ON challenges
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE challenge_participants (
  challenge_id              UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id                   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at_utc             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  progress_value_si         DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (progress_value_si >= 0),
  completed_at_utc          TIMESTAMPTZ,
  is_hidden_from_leaderboard BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (challenge_id, user_id)
);

CREATE INDEX ix_challenge_participants_ranking
  ON challenge_participants (challenge_id, progress_value_si DESC)
  WHERE is_hidden_from_leaderboard = FALSE;

CREATE TABLE outbox_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type       TEXT NOT NULL,
  aggregate_type   TEXT NOT NULL,
  aggregate_id     UUID NOT NULL,
  payload          JSONB NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'failed')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at_utc TIMESTAMPTZ
);

CREATE INDEX ix_outbox_events_pending ON outbox_events (created_at ASC) WHERE status = 'pending';
