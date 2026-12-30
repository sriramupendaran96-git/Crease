-- Crease Pulse: Advanced Batting & Team Phase Analytics Views
-- Run this in Supabase Dashboard -> SQL Editor
-- Pairs with existing views: public.venue_bias_index & public.venue_bowler_type_stats

-- ============================================================================
-- 1) PLAYER BATTING METRICS (BPD, BPB, Rotation Index, Phase Shift)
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
calc AS (
  SELECT
    *,
    (fours + sixes) AS boundaries,
    GREATEST(balls - dots - (fours + sixes), 0) AS rotation_balls,
    GREATEST(balls - (fours + sixes), 0) AS non_boundary_balls,
    (pp_runs * 100.0) / NULLIF(pp_balls, 0) AS pp_sr_raw,
    (mid_runs * 100.0) / NULLIF(mid_balls, 0) AS mid_sr_raw,
    (death_runs * 100.0) / NULLIF(death_balls, 0) AS death_sr_raw
  FROM agg
  WHERE balls > 0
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

  -- Balls Per Dismissal (higher = harder to get out)
  ROUND(balls::numeric / NULLIF(dismissals, 0), 2) AS bpd,

  -- Balls Per Boundary (lower = more frequent boundaries)
  ROUND(balls::numeric / NULLIF(boundaries, 0), 2) AS bpb,

  -- Dot Ball & Boundary percentages
  ROUND((dots * 100.0) / NULLIF(balls, 0), 2) AS dot_ball_pct,
  ROUND((boundaries * 100.0) / NULLIF(balls, 0), 2) AS boundary_pct,

  -- Rotation Index: share of non-boundary balls that score (0.000 to 1.000)
  ROUND((rotation_balls * 100.0) / NULLIF(balls, 0), 2) AS rotation_pct,
  ROUND(rotation_balls::numeric / NULLIF(non_boundary_balls, 0), 3) AS rotation_index,

  -- Phase strike rates & Phase Shift (strike-rate delta between phases)
  pp_balls,
  ROUND(pp_sr_raw, 2) AS pp_sr,
  mid_balls,
  ROUND(mid_sr_raw, 2) AS mid_sr,
  death_balls,
  ROUND(death_sr_raw, 2) AS death_sr,
  ROUND(mid_sr_raw - pp_sr_raw, 2) AS phase_shift_mid_vs_pp,
  ROUND(death_sr_raw - mid_sr_raw, 2) AS phase_shift_death_vs_mid,
  ROUND(death_sr_raw - pp_sr_raw, 2) AS phase_shift_death_vs_pp
FROM calc
ORDER BY runs DESC;

GRANT SELECT ON public.player_batting_metrics TO anon, authenticated;


-- ============================================================================
-- 2) TEAM PHASE SHIFT METRICS (Powerplay -> Middle -> Death Run Rate Shift)
-- ============================================================================
CREATE OR REPLACE VIEW public.team_phase_shift_metrics
WITH (security_invoker = true) AS
WITH expanded AS (
  SELECT
    m.match_id,
    BTRIM(ph ->> 'team') AS team,
    UPPER(BTRIM(m.match_type)) AS format,
    COALESCE((ph -> 'phases' -> 'powerplay' ->> 'runs')::numeric, 0) AS pp_runs,
    COALESCE((ph -> 'phases' -> 'powerplay' ->> 'balls')::numeric, 0) AS pp_balls,
    COALESCE((ph -> 'phases' -> 'powerplay' ->> 'wickets')::numeric, 0) AS pp_wkts,
    COALESCE((ph -> 'phases' -> 'powerplay' ->> 'dots')::numeric, 0) AS pp_dots,
    COALESCE((ph -> 'phases' -> 'middle' ->> 'runs')::numeric, 0) AS mid_runs,
    COALESCE((ph -> 'phases' -> 'middle' ->> 'balls')::numeric, 0) AS mid_balls,
    COALESCE((ph -> 'phases' -> 'middle' ->> 'wickets')::numeric, 0) AS mid_wkts,
    COALESCE((ph -> 'phases' -> 'middle' ->> 'dots')::numeric, 0) AS mid_dots,
    COALESCE((ph -> 'phases' -> 'death' ->> 'runs')::numeric, 0) AS death_runs,
    COALESCE((ph -> 'phases' -> 'death' ->> 'balls')::numeric, 0) AS death_balls,
    COALESCE((ph -> 'phases' -> 'death' ->> 'wickets')::numeric, 0) AS death_wkts,
    COALESCE((ph -> 'phases' -> 'death' ->> 'dots')::numeric, 0) AS death_dots
  FROM public.cricsheet_matches AS m
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(m.phase_pacing) = 'array' THEN m.phase_pacing
      ELSE '[]'::jsonb
    END
  ) AS ph
  WHERE m.match_type IS NOT NULL
    AND BTRIM(m.match_type) <> ''
    AND ph ->> 'team' IS NOT NULL
    AND BTRIM(ph ->> 'team') <> ''
),
agg AS (
  SELECT
    team,
    format,
    COUNT(*) AS innings,
    SUM(pp_runs) AS pp_runs,
    SUM(pp_balls) AS pp_balls,
    SUM(pp_wkts) AS pp_wkts,
    SUM(pp_dots) AS pp_dots,
    SUM(mid_runs) AS mid_runs,
    SUM(mid_balls) AS mid_balls,
    SUM(mid_wkts) AS mid_wkts,
    SUM(mid_dots) AS mid_dots,
    SUM(death_runs) AS death_runs,
    SUM(death_balls) AS death_balls,
    SUM(death_wkts) AS death_wkts,
    SUM(death_dots) AS death_dots
  FROM expanded
  GROUP BY team, format
),
rates AS (
  SELECT
    *,
    (pp_runs * 6.0) / NULLIF(pp_balls, 0) AS pp_rr_raw,
    (mid_runs * 6.0) / NULLIF(mid_balls, 0) AS mid_rr_raw,
    (death_runs * 6.0) / NULLIF(death_balls, 0) AS death_rr_raw
  FROM agg
)
SELECT
  team,
  format,
  innings,
  ROUND(pp_rr_raw, 2) AS pp_rpo,
  ROUND(pp_wkts / NULLIF(innings, 0), 2) AS pp_wkts_per_inn,
  ROUND((pp_dots * 100.0) / NULLIF(pp_balls, 0), 2) AS pp_dot_pct,

  ROUND(mid_rr_raw, 2) AS mid_rpo,
  ROUND(mid_wkts / NULLIF(innings, 0), 2) AS mid_wkts_per_inn,
  ROUND((mid_dots * 100.0) / NULLIF(mid_balls, 0), 2) AS mid_dot_pct,

  ROUND(death_rr_raw, 2) AS death_rpo,
  ROUND(death_wkts / NULLIF(innings, 0), 2) AS death_wkts_per_inn,
  ROUND((death_dots * 100.0) / NULLIF(death_balls, 0), 2) AS death_dot_pct,

  -- Team Phase Shift (run-rate acceleration between phases)
  ROUND(mid_rr_raw - pp_rr_raw, 2) AS phase_shift_mid_vs_pp,
  ROUND(death_rr_raw - mid_rr_raw, 2) AS phase_shift_death_vs_mid,
  ROUND(death_rr_raw - pp_rr_raw, 2) AS phase_shift_death_vs_pp
FROM rates
ORDER BY format, innings DESC, death_rpo DESC;

GRANT SELECT ON public.team_phase_shift_metrics TO anon, authenticated;
