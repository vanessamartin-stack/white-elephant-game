-- Private sign-in codes, one per email. Only a SHA-256 hash of (email:code) is stored.
-- Codes are issued by an admin (admin page or scripts/issue-code.mjs) and sent privately.
create table if not exists access_codes (
  email text primary key,
  code_hash text not null,
  issued_at timestamptz not null default now(),
  last_used_at timestamptz,
  failed_attempts integer not null default 0,
  locked_until timestamptz
);
