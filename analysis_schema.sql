-- Crease Pulse: Historical Analytics Schema (Cricsheet)
-- Run this in Supabase Dashboard -> SQL Editor BEFORE running sync_cricsheet.py

create table if not exists public.cricsheet_matches (
  match_id text primary key,
  league text not null,
  match_type text,
  gender text,
  season text,
  event_name text,
  match_date date,
  venue text,
  city text,
  team_1 text,
  team_2 text,
  toss_winner text,
  toss_decision text,
  winner text,
  result_text text,
  overs_limit integer,
  innings_summary jsonb default '[]'::jsonb,
  phase_pacing jsonb default '[]'::jsonb,
  over_progression jsonb default '[]'::jsonb,
  scorecard jsonb default '[]'::jsonb,
  updated_at timestamptz default now()
);

create index if not exists idx_cs_matches_date on public.cricsheet_matches (match_date desc);
create index if not exists idx_cs_matches_league on public.cricsheet_matches (league);
create index if not exists idx_cs_matches_venue on public.cricsheet_matches (venue);
create index if not exists idx_cs_matches_type on public.cricsheet_matches (match_type);

create table if not exists public.cricsheet_player_innings (
  id text primary key,
  match_id text not null references public.cricsheet_matches(match_id) on delete cascade,
  league text not null,
  match_type text,
  match_date date,
  venue text,
  inning_number integer not null,
  player text not null,
  team text not null,
  opponent text not null,
  bat_runs integer default 0,
  bat_balls integer default 0,
  fours integer default 0,
  sixes integer default 0,
  bat_dots integer default 0,
  dismissal_kind text,
  pp_runs integer default 0,
  pp_balls integer default 0,
  mid_runs integer default 0,
  mid_balls integer default 0,
  death_runs integer default 0,
  death_balls integer default 0,
  bowl_balls integer default 0,
  bowl_maidens integer default 0,
  bowl_runs integer default 0,
  bowl_wickets integer default 0,
  bowl_dots integer default 0,
  bowl_wides integer default 0,
  bowl_noballs integer default 0,
  updated_at timestamptz default now()
);

create index if not exists idx_cs_pi_player on public.cricsheet_player_innings (player);
create index if not exists idx_cs_pi_team on public.cricsheet_player_innings (team);
create index if not exists idx_cs_pi_venue on public.cricsheet_player_innings (venue);
create index if not exists idx_cs_pi_date on public.cricsheet_player_innings (match_date desc);

-- Enable public read-only access (writes stay restricted to sb_secret_...)
alter table public.cricsheet_matches enable row level security;
alter table public.cricsheet_player_innings enable row level security;

drop policy if exists "Allow public read on cricsheet_matches" on public.cricsheet_matches;
create policy "Allow public read on cricsheet_matches"
  on public.cricsheet_matches for select to anon, authenticated using (true);

drop policy if exists "Allow public read on cricsheet_player_innings" on public.cricsheet_player_innings;
create policy "Allow public read on cricsheet_player_innings"
  on public.cricsheet_player_innings for select to anon, authenticated using (true);
