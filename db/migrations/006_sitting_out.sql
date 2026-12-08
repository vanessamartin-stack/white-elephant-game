-- Pre-mark a player as sitting out before the game starts. Plain SQL, safe to run more than once.
-- Once the game is live, sitting out and removals live in games.state (sittingOut / removed).
alter table players add column if not exists sitting_out boolean not null default false;
