create table if not exists public.matches (
  match_id bigint primary key,
  league_id bigint,
  league_name text,
  season_id bigint,
  round text,
  match_type text,
  status text,
  note text,
  starting_at timestamptz,
  localteam_id bigint,
  localteam_name text,
  localteam_code text,
  visitorteam_id bigint,
  visitorteam_name text,
  visitorteam_code text,
  venue_name text,
  venue_city text,
  runs jsonb default '[]'::jsonb,
  raw_payload jsonb,
  updated_at timestamptz default now()
);

create index if not exists idx_matches_status on public.matches (status);
create index if not exists idx_matches_starting_at on public.matches (starting_at desc);
