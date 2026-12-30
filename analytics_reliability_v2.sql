-- Crease Pulse: Data Reliability v2 (Bayesian Smoothing + AI Scouting Report Cache)
-- Run ONCE in Supabase Dashboard -> SQL Editor.
-- Safe to re-run (CREATE OR REPLACE VIEW / CREATE TABLE IF NOT EXISTS).

-- ============================================================================
-- 1) BAYESIAN-SMOOTHED PLAYER BATTING METRICS VIEW
--    Preserves all v1 columns for backward compatibility and adds:
--      - adj_strike_rate, adj_bpd, adj_bpb, adj_rotation_index (Empirical Bayes)
--      - sample_tier ('established' | 'moderate' | 'emerging')
--      - data_hash (deterministic fingerprint to auto-invalidate AI cache on new data)
-- ============================================================================
CREATE OR REPLACE VIEW public.player_batting_metrics
WITH (security_invoker = true) AS
WITH agg AS (
  SELECT
    BTRIM(pi.player) AS player,
    UPPER(BTRIM(pi.match_type)) AS format,
    COUNT(*) FILTER (WHERE pi.bat_balls > 0 OR pi.dismissal_kind IS NOT NULL) AS innings,
    COUNT(DISTINCT pi.match_id) AS matches_played,
    SUM(COALESCE(pi.bat_runs, 0)) AS runs,
    SUM(COALESCE(pi.bat_balls, 0)) AS balls,
    SUM(COALESCE(pi.fours, 0)) AS fours,
    SUM(COALESCE(pi.sixes, 0)) AS sixes,
    SUM(COALESCE(pi.bat_dots, 0)) AS dots,
    COUNT(*) FILTER (
      WHERE pi.dismissal_kind IS NOT NULL
        AND LOWER(BTRIM(pi.dismissal_kind)) NOT IN ('not out', 'retired hurt')
    ) AS dismissals,
    SUM(COALESCE(pi.pp_runs, 0)) AS pp_runs,
    SUM(COALESCE(pi.pp_balls, 0)) AS pp_balls,
    SUM(COALESCE(pi.mid_runs, 0)) AS mid_runs,
    SUM(COALESCE(pi.mid_balls, 0)) AS mid_balls,
    SUM(COALESCE(pi.death_runs, 0)) AS death_runs,
    SUM(COALESCE(pi.death_balls, 0)) AS death_balls
  FROM public.cricsheet_player_innings AS pi
  WHERE pi.player IS NOT NULL
    AND BTRIM(pi.player) <> ''
    AND pi.match_type IS NOT NULL
    AND BTRIM(pi.match_type) <> ''
  GROUP BY BTRIM(pi.player), UPPER(BTRIM(pi.match_type))
),
base AS (
  SELECT
    *,
    (fours + sixes) AS boundaries,
    GREATEST(balls - dots - (fours + sixes), 0) AS rotation_balls,
    GREATEST(balls - (fours + sixes), 0) AS non_boundary_balls,
    -- Format-appropriate Bayesian prior weight (pseudo-balls)
    CASE
      WHEN format IN ('T20', 'IT20') THEN 60.0
      WHEN format IN ('ODI', 'ODM') THEN 120.0
      ELSE 240.0
    END AS prior_balls
  FROM agg
  WHERE balls > 0
),
format_priors AS (
  SELECT
    format,
    (SUM(runs) * 100.0) / NULLIF(SUM(balls), 0) AS prior_sr,
    SUM(balls)::numeric / NULLIF(SUM(dismissals), 0) AS prior_bpd,
    SUM(balls)::numeric / NULLIF(SUM(boundaries), 0) AS prior_bpb,
    SUM(rotation_balls)::numeric / NULLIF(SUM(non_boundary_balls), 0) AS prior_rot_idx,
    SUM(dots)::numeric / NULLIF(SUM(balls), 0) AS prior_dot_rate
  FROM base
  GROUP BY format
),
calc AS (
  SELECT
    b.*,
    fp.prior_sr,
    fp.prior_bpd,
    fp.prior_bpb,
    fp.prior_rot_idx,
    fp.prior_dot_rate,
    (b.pp_runs * 100.0) / NULLIF(b.pp_balls, 0) AS pp_sr_raw,
    (b.mid_runs * 100.0) / NULLIF(b.mid_balls, 0) AS mid_sr_raw,
    (b.death_runs * 100.0) / NULLIF(b.death_balls, 0) AS death_sr_raw,
    -- Shrinkage weight for non-boundary balls (proportional to prior_balls)
    (b.prior_balls * 0.75) AS prior_nb_balls
  FROM base AS b
  INNER JOIN format_priors AS fp ON fp.format = b.format
)
SELECT
  player,
  format,
  matches_played,
  innings,
  runs,
  balls,
  dismissals,
  fours,
  sixes,
  dots,
  ROUND(runs::numeric / NULLIF(dismissals, 0), 2) AS average,
  ROUND((runs * 100.0) / NULLIF(balls, 0), 2) AS strike_rate,

  -- Raw intent & risk metrics
  ROUND(balls::numeric / NULLIF(dismissals, 0), 2) AS bpd,
  ROUND(balls::numeric / NULLIF(boundaries, 0), 2) AS bpb,
  ROUND((dots * 100.0) / NULLIF(balls, 0), 2) AS dot_ball_pct,
  ROUND((boundaries * 100.0) / NULLIF(balls, 0), 2) AS boundary_pct,
  ROUND((rotation_balls * 100.0) / NULLIF(balls, 0), 2) AS rotation_pct,
  ROUND(rotation_balls::numeric / NULLIF(non_boundary_balls, 0), 3) AS rotation_index,

  -- Phase strike rates & Phase Shift deltas
  pp_balls,
  ROUND(pp_sr_raw, 2) AS pp_sr,
  mid_balls,
  ROUND(mid_sr_raw, 2) AS mid_sr,
  death_balls,
  ROUND(death_sr_raw, 2) AS death_sr,
  ROUND(mid_sr_raw - pp_sr_raw, 2) AS phase_shift_mid_vs_pp,
  ROUND(death_sr_raw - mid_sr_raw, 2) AS phase_shift_death_vs_mid,
  ROUND(death_sr_raw - pp_sr_raw, 2) AS phase_shift_death_vs_pp,

  -- Empirical-Bayes Smoothed Metrics (prevents small-sample bias!)
  ROUND(
    ((runs + prior_balls * (prior_sr / 100.0)) / NULLIF(balls + prior_balls, 0)) * 100.0,
    2
  ) AS adj_strike_rate,
  ROUND(
    (balls + prior_balls)
      / NULLIF(dismissals + (prior_balls / NULLIF(prior_bpd, 0)), 0),
    2
  ) AS adj_bpd,
  ROUND(
    (balls + prior_balls)
      / NULLIF(boundaries + (prior_balls / NULLIF(prior_bpb, 0)), 0),
    2
  ) AS adj_bpb,
  ROUND(
    (rotation_balls + prior_nb_balls * prior_rot_idx)
      / NULLIF(non_boundary_balls + prior_nb_balls, 0),
    3
  ) AS adj_rotation_index,
  ROUND(
    ((dots + prior_balls * prior_dot_rate) / NULLIF(balls + prior_balls, 0)) * 100.0,
    2
  ) AS adj_dot_ball_pct,

  -- Reliability classification
  CASE
    WHEN balls >= (prior_balls * 3) THEN 'established'
    WHEN balls >= prior_balls THEN 'moderate'
    ELSE 'emerging'
  END AS sample_tier,

  -- Deterministic content hash to auto-invalidate cached AI scouting reports
  md5(
    concat_ws(
      '|',
      format,
      balls,
      runs,
      dismissals,
      fours,
      sixes,
      dots,
      pp_balls,
      mid_balls,
      death_balls
    )
  ) AS data_hash
FROM calc
ORDER BY adj_strike_rate DESC;

GRANT SELECT ON public.player_batting_metrics TO anon, authenticated;


-- ============================================================================
-- 2) AI SCOUTING REPORT CACHE TABLE + NARROW UPSERT RPC
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scouting_report_cache (
  cache_key text PRIMARY KEY,
  player text NOT NULL,
  format text NOT NULL,
  data_hash text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('gemini', 'openai', 'engine')),
  report_json jsonb NOT NULL,
  balls_at_generation integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scout_cache_lookup
  ON public.scouting_report_cache (player, format);

ALTER TABLE public.scouting_report_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read on scouting_report_cache"
  ON public.scouting_report_cache;
CREATE POLICY "Allow public read on scouting_report_cache"
  ON public.scouting_report_cache
  FOR SELECT TO anon, authenticated USING (true);

-- Narrow SECURITY DEFINER writer so Vercel (which only holds the publishable key)
-- can persist validated scouting cache entries without opening table-wide INSERT/UPDATE RLS.
CREATE OR REPLACE FUNCTION public.upsert_scouting_report_cache(
  p_player text,
  p_format text,
  p_data_hash text,
  p_provider text,
  p_report_json jsonb,
  p_balls integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player text := BTRIM(p_player);
  v_format text := UPPER(BTRIM(p_format));
  v_key text;
BEGIN
  IF v_player = '' OR v_format = '' OR p_data_hash IS NULL OR p_data_hash = '' THEN
    RAISE EXCEPTION 'Invalid cache metadata.';
  END IF;
  IF p_provider NOT IN ('gemini', 'openai', 'engine') THEN
    RAISE EXCEPTION 'Invalid provider.';
  END IF;
  IF octet_length(p_report_json::text) > 16384 THEN
    RAISE EXCEPTION 'Report payload exceeds max cache size.';
  END IF;

  v_key := v_player || '|' || v_format;

  INSERT INTO public.scouting_report_cache (
    cache_key, player, format, data_hash, provider, report_json, balls_at_generation, updated_at
  )
  VALUES (
    v_key, v_player, v_format, p_data_hash, p_provider, p_report_json, GREATEST(COALESCE(p_balls, 0), 0), now()
  )
  ON CONFLICT (cache_key) DO UPDATE SET
    data_hash = EXCLUDED.data_hash,
    provider = EXCLUDED.provider,
    report_json = EXCLUDED.report_json,
    balls_at_generation = EXCLUDED.balls_at_generation,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_scouting_report_cache(text, text, text, text, jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_scouting_report_cache(text, text, text, text, jsonb, integer)
  TO anon, authenticated, service_role;
GRANT SELECT ON public.scouting_report_cache TO anon, authenticated;
