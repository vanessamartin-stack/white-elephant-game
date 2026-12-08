-- Demo game flag. Plain SQL, safe to run more than once.
-- A demo game is a throwaway game the admin can reset from /admin?demo.
-- Public pages and the default board only ever read games where is_demo = false.
alter table games add column if not exists is_demo boolean not null default false;

-- At most one demo game at a time.
create unique index if not exists games_one_demo_idx on games (is_demo) where is_demo;
