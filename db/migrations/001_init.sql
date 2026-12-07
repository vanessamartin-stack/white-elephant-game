-- White Elephant: games, players, gifts

create table if not exists games (
  id serial primary key,
  year integer not null unique,
  name text not null,
  date date,
  spend_limit integer not null default 25 check (spend_limit > 0),
  status text not null default 'registration'
    check (status in ('registration', 'live', 'done')),
  turn_order jsonb,                         -- array of player ids, set at start
  state jsonb,                              -- WhiteElephant state, set at start
  history jsonb not null default '[]'::jsonb, -- stack of prior states for undo
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists players (
  id serial primary key,
  game_id integer not null references games(id) on delete cascade,
  email text not null,
  display_name text not null,
  created_at timestamptz not null default now(),
  unique (game_id, email)
);

create table if not exists gifts (
  id serial primary key,
  game_id integer not null references games(id) on delete cascade,
  player_id integer not null references players(id) on delete cascade,
  title text not null,
  source_url text not null,
  image_url text,                           -- resolved image URL (direct or og:image)
  price_confirmed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (game_id, player_id)
);

create index if not exists players_game_idx on players(game_id);
create index if not exists gifts_game_idx on gifts(game_id);
