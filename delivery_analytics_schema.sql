-- Crease Pulse: Compact Delivery-Level Analytics Tables
-- Run this in Supabase Dashboard -> SQL Editor BEFORE running sync_cricsheet_deliveries.py
-- Pre-aggregated from Cricsheet ball-by-ball JSON (stays tiny on Supabase 500 MB free tier).

-- 1) Individual Batter vs Bowler Matchup Matrix
CREATE TABLE IF NOT EXISTS public.cricsheet_matchups (
  id text PRIMARY KEY,
  batter text NOT NULL,
  bowler text NOT NULL,
  format text NOT NULL,
  runs integer DEFAULT 0,
  balls integer DEFAULT 0,
  dots integer DEFAULT 0,
  fours integer DEFAULT 0,
  sixes integer DEFAULT 0,
  dismissals integer DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_matchups_batter ON public.cricsheet_matchups (batter, format);
CREATE INDEX IF NOT EXISTS idx_cs_matchups_bowler ON public.cricsheet_matchups (bowler, format);

-- 2) Batter Entry-Point Analysis (by over bucket & collapse state)
CREATE TABLE IF NOT EXISTS public.cricsheet_entry_points (
  id text PRIMARY KEY,
  match_id text NOT NULL,
  inning_number integer NOT NULL,
  batter text NOT NULL,
  format text NOT NULL,
  entry_over integer NOT NULL,
  entry_bucket text NOT NULL,
  wickets_at_entry integer DEFAULT 0,
  after_collapse boolean DEFAULT false,
  bat_runs integer DEFAULT 0,
  bat_balls integer DEFAULT 0,
  fours integer DEFAULT 0,
  sixes integer DEFAULT 0,
  bat_dots integer DEFAULT 0,
  dismissal_kind text,
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_ep_batter ON public.cricsheet_entry_points (batter, format);
CREATE INDEX IF NOT EXISTS idx_cs_ep_bucket ON public.cricsheet_entry_points (entry_bucket, format);

-- 3) Bowling Over-Distribution Heatmap (Overs 1..20 for T20, 1..50 for ODI)
CREATE TABLE IF NOT EXISTS public.cricsheet_bowler_overs (
  id text PRIMARY KEY,
  bowler text NOT NULL,
  format text NOT NULL,
  over_number integer NOT NULL,
  balls integer DEFAULT 0,
  runs integer DEFAULT 0,
  wickets integer DEFAULT 0,
  dots integer DEFAULT 0,
  spells integer DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_bo_bowler ON public.cricsheet_bowler_overs (bowler, format);

-- Enable public read-only RLS (writes stay restricted to sb_secret_...)
ALTER TABLE public.cricsheet_matchups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cricsheet_entry_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cricsheet_bowler_overs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read on cricsheet_matchups" ON public.cricsheet_matchups;
CREATE POLICY "Allow public read on cricsheet_matchups"
  ON public.cricsheet_matchups FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow public read on cricsheet_entry_points" ON public.cricsheet_entry_points;
CREATE POLICY "Allow public read on cricsheet_entry_points"
  ON public.cricsheet_entry_points FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow public read on cricsheet_bowler_overs" ON public.cricsheet_bowler_overs;
CREATE POLICY "Allow public read on cricsheet_bowler_overs"
  ON public.cricsheet_bowler_overs FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.cricsheet_matchups TO anon, authenticated;
GRANT SELECT ON public.cricsheet_entry_points TO anon, authenticated;
GRANT SELECT ON public.cricsheet_bowler_overs TO anon, authenticated;
