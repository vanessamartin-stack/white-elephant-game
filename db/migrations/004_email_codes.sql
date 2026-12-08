-- Emailed one-time sign-in codes. Forward-only and safe to run more than once.
-- Codes are 6 digits, expire after 10 minutes, and are cleared after one use.
alter table access_codes alter column code_hash drop not null;
alter table access_codes add column if not exists expires_at timestamptz;
alter table access_codes add column if not exists last_sent_at timestamptz;
alter table access_codes add column if not exists send_window_start timestamptz;
alter table access_codes add column if not exists send_count integer not null default 0;

-- Codes issued by an admin under the old flow stop working.
update access_codes set code_hash = null where expires_at is null and code_hash is not null;
