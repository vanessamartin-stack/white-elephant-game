-- Player country (US, CA or GB; the app validates the code) for the results table flags. Plain SQL, safe to run more than once.
-- Existing players, including demo players, default to US.
ALTER TABLE players ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'US';
