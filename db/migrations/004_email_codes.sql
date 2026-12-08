-- Self-chosen PINs on access_codes. Plain SQL, safe to run more than once.
-- pin_hash holds a PBKDF2-SHA256 hash ("pbkdf2$<iterations>$<hex>"), pin_salt a per-user random salt (hex).
-- failed_attempts and locked_until already exist from 003.
alter table access_codes alter column code_hash drop not null;
alter table access_codes add column if not exists pin_hash text;
alter table access_codes add column if not exists pin_salt text;

-- Clear the old admin-issued codes. Rows without a PIN are dropped, so re-running keeps every PIN that was set.
delete from access_codes where pin_hash is null;
