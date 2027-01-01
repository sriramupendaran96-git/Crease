# Crease Analytics — Module 07: Crease Predict (Cricket Prediction & Simulation Engine)

**Implementation Summary**  
**Date:** 2027-01-01  
**Route:** `/predictions`  
**API Namespace:** `/api/cricket-predictions/*`  
**Status:** Local implementation & verification complete — **not committed, pushed, or deployed**

---

## 1. Features Implemented

- **Dedicated `/predictions` Workspace (`PredictionHub.tsx`):**
  - Format selector (`T20` / `ODI` / `TEST`), indexed coverage bar, and embedded **Model Validation & Calibration Panel**.
  - **Match Prediction (`MatchPrediction.tsx`):** Pre-match and post-toss outcome probabilities summing to exact `100%` (explicit `TEST` draw and `LOI` tie/no-result shares), transparent feature-weight breakdown, dynamic toss-free weighting before toss is known, and separate data-confidence tier.
  - **Score Prediction (`ScorePrediction.tsx`):** First-innings total projection with pooled-SD IQR scenario bounds (`lowerScenario` / `upperScenario`), projected run rate, expected wickets, and format-specific phase/session splits.
  - **Chase Intelligence (`ChasePrediction.tsx` + `WinProbabilityChart.tsx`):** Live DLS-inspired remaining-resource chase probability, terminal states (`won`, `lost`, `tied`), CRR/RRR, projected final score, progressive win-probability SVG curve, and a separate approximate `TEST` 4th-innings frame.
  - **Player Projections (`PlayerProjection.tsx`):** Empirical batting/bowling distributions (median, IQR, expected SR/economy, smoothed `30+` / `50+` / `100+` and `1+` / `2+` wicket probabilities), optional opposition factor (`>= 3` inns), and honest `Insufficient Data` withholding under `3` innings.
  - **Match Simulation (`MatchSimulator.tsx` + `SimulationScorecard.tsx`):** Reproducible seeded Mulberry32 Monte Carlo simulator (`10`–`5,000` runs cap) with separate `LOI` ball-by-ball and `TEST` session-innings engines.
  - **Validation Panel (`ValidationPanel.tsx`):** Out-of-sample chronological 70/30 accuracy vs baseline, Log Loss, Brier Score, ECE, Platt calibration parameters & bins, score MAE/RMSE/IQR coverage, chase metrics, and simulation mean/SD parity.
- **Six Read-Only API Routes (`/api/cricket-predictions/*`):** `GET meta`, `POST match`, `POST score`, `POST chase`, `POST player`, and `POST simulate`.
- **Automated Test Suite (`web/scripts/test-cricket-predictions.mjs`):** 15 unit and invariant tests (`15/15` passing).

---

## 2. Existing Features Preserved

- **Modules 01–06 completely untouched:** `git status --short` shows only new untracked Module 07 paths (`web/src/lib/cricketPrediction/`, `web/src/app/api/cricket-predictions/`, `web/src/components/predictions/`, `web/src/app/predictions/`, `web/scripts/test-cricket-predictions.mjs`).
- Existing regression suites remain green: Module 06 (`16/16` PASS) and Module 05 Crease AI (`37/37` PASS).
- Existing Day/Night stadium backdrops, Midnight Indigo / Electric Cyan / Warm Gold theme, brand intro animation, and floating `Ask AI` drawer remain untouched.

---

## 3. Database Changes

- **None.** Strictly read-only against existing Supabase tables (`cricsheet_matches`, `cricsheet_player_innings`, `player_batting_metrics`). Zero schema changes, migrations, views, RPCs, or database writes.

---

## 4. Data Sources

| Capability | Source Table (Read-Only) | Actual vs Calculated |
|---|---|---|
| Match winner, score, chase, simulation, backtesting | `cricsheet_matches` (`2,914` matches: `T20=1,966`, `ODI=695`, `TEST=253`) | Actual match outcomes, toss, venue, innings summaries & phase pacing; probabilities, Platt calibration, bounds & Monte Carlo samples calculated in TypeScript |
| Player projections | `cricsheet_player_innings` (`87,772` rows; `146` T20 Super Overs excluded) | Actual per-inning runs, balls, boundaries & bowling figures; empirical quantiles, blends & milestone rates calculated |
| Player search autocomplete | `player_batting_metrics` | Actual indexed player names sorted by balls faced |

---

## 5. Calculations

1. **Match Winner (`predictionEngine.ts`):** Weighted logit over bounded `[-1, +1]` signals — Overall Team Strength (`25%`), Recent Form last 10 (`20%`), Batting RPO (`15%`), Bowling RPO (`15%`), Venue (`10%`, active if `>= 3` matches), Head-to-Head (`10%`, active if `>= 2` decided), Toss (`5%`, strictly `0%` when unknown). Active weights re-normalize to `100%`. Calibrated via L2-regularized Platt scaling (`a * rawLogit + b`) fitted strictly on the chronological training validation slice. Explicit draw (`TEST`) and tie/NR (`LOI`) shares keep totals at exact `100%`.
2. **Confidence Tier (`probabilityCalibration.ts`):** Separate from win probability — derived from sample sizes and feature completeness (`High`, `Moderate`, `Low`, `Insufficient Data`).
3. **First-Innings Score (`scorePrediction.ts`):** Format/team/opponent/venue blend with uncertainty band `± 0.674 * pooledSD`. Separate `TEST` session model (`1–30`, `31–80`, `81+`) vs `LOI` phases (`T20` `1–6/7–15/16–20`, `ODI` `1–10/11–40/41–50`).
4. **Chase Probability (`chaseProbability.ts`):** DLS-inspired remaining-resource curve `ovFrac^power * wicketFactor` (`power = 0.88` T20 / `0.82` ODI) with exact terminal states (`won`, `lost`, `tied`); separate approximate 90-over final-day `TEST` model.
5. **Player Projection (`playerProjection.ts`):** Career mean (`65%`) + recent up to 6 innings (`25%`) + opposition factor (`10%`, only when `>= 3` inns vs opponent). Empirical IQR (`25th–75th` percentiles) and smoothed milestone probabilities.
6. **Monte Carlo Simulation (`matchSimulator.ts`):** Seeded Mulberry32 PRNG (`10..5,000` cap); `LOI` ball-by-ball obeys 6 legal balls/over, wides/no-balls, max 10 wickets, immediate chase stop, and explicit ties; `TEST` uses a separate session-innings simulator.
7. **Historical Validation (`historicalValidation.ts`):** Strict chronological 70/30 split (`match_date < cutoffDate`), rolling prior windows (`350` cal / `450` test), Log Loss, Brier Score, ECE, MAE/RMSE/IQR coverage.

---

## 6. AI Integration

- **Not applicable in Module 07 (zero LLM calls).** All predictions, explanations, calibration metrics, and simulations are deterministic statistical calculations so zero Gemini free-tier quota is consumed and zero LLM-hallucinated probabilities can occur.

---

## 7. Incomplete Items

- **Navbar & Command Palette entry:** Deliberately omitted to preserve zero edits across Modules 01–06; `/predictions` is accessed directly by URL until Module 07A approval.
- **Cold-start validation optimization:** `meta/route.ts` full validation currently runs in `28.3s` (T20) / `41.6s` (ODI) locally including Supabase fetch — exceeds Vercel `maxDuration = 25` on cold start unless cached or `?validate=0` is used.
- **Live browser click-through smoke test:** Not yet executed manually in a running browser.
- **Full `TEST` multi-session chase engine:** Currently uses an approximate 90-over final-day reference frame.

---

## 8. Testing

| Verification | Result |
|---|---|
| `node scripts/test-cricket-predictions.mjs` (Module 07) | **PASS** — `15 / 15` (`MOD7_TEST_EXIT=0`) |
| `node scripts/test-advanced-analytics.mjs` (Module 06) | **PASS** — `16 / 16` (`MOD6_TEST_EXIT=0`) |
| `node scripts/test-crease-ai.mjs` (Module 05) | **PASS** — `37 / 37` (`MOD5_TEST_EXIT=0`) |
| `npx.cmd tsc --noEmit` | **PASS** — `0` errors (`TSC_EXIT=0`) |
| `npm.cmd run build` (Next.js 15.5.31) | **PASS** — `BUILD_EXIT=0` (`/predictions` `10.3 kB` / `121 kB`; 6 API routes `167 B` each) |
| Live chronological backtest (`T20` / `ODI` / `TEST`) | **PASS** — `T20: 48.5% vs 52.5% (LogLoss 0.6756, Brier 0.2432, ECE 0.0552)`; `ODI: 63.9% vs 51.5% (LogLoss 0.6277, Brier 0.2195, ECE 0.0569)`; `TEST: 60.7% vs 52.5% (LogLoss 0.7007, Brier 0.2496, ECE 0.1065)` |
| UI & API security / vendor leak scan | **PASS** — `0` leaks |

---

## 9. Known Issues

- **T20 accuracy below baseline (`48.5%` vs `52.5%`):** Late-2026 T20 test window contains domestic BBL/ILT20/SMA matches with sparse history in the IPL+India-weighted training set. Target for Module 07A: Elo + league-tier priors.
- **LOI simulation variance under-dispersion:** Historical vs simulated SD is `43.0` vs `18.7` (`T20`) and `76.6` vs `29.5` (`ODI`) because deliveries lack a match-level pitch/conditions random effect.
- **Cold-start latency on `GET /api/cricket-predictions/meta`:** `28.3s` (T20) and `41.6s` (ODI) locally incl. Supabase fetch exceeds Vercel's `25s` timeout if uncached.
- **TEST calibration overconfidence:** `ECE 0.1065` (`n=177` train matches) in `60–100%` buckets.
- **Bowling-style metadata gap:** `139 / 1,129` bowlers classified (`pace`/`spin` only).

---

## 10. Files Changed

### Created
- `web/src/lib/cricketPrediction/types.ts`
- `web/src/lib/cricketPrediction/probabilityCalibration.ts`
- `web/src/lib/cricketPrediction/featureEngineering.ts`
- `web/src/lib/cricketPrediction/predictionEngine.ts`
- `web/src/lib/cricketPrediction/scorePrediction.ts`
- `web/src/lib/cricketPrediction/chaseProbability.ts`
- `web/src/lib/cricketPrediction/playerProjection.ts`
- `web/src/lib/cricketPrediction/matchSimulator.ts`
- `web/src/lib/cricketPrediction/historicalValidation.ts`
- `web/src/lib/cricketPrediction/dataLoader.ts`
- `web/src/app/api/cricket-predictions/meta/route.ts`
- `web/src/app/api/cricket-predictions/match/route.ts`
- `web/src/app/api/cricket-predictions/score/route.ts`
- `web/src/app/api/cricket-predictions/chase/route.ts`
- `web/src/app/api/cricket-predictions/player/route.ts`
- `web/src/app/api/cricket-predictions/simulate/route.ts`
- `web/src/app/predictions/page.tsx`
- `web/src/components/predictions/PredictionHub.tsx`
- `web/src/components/predictions/MatchPrediction.tsx`
- `web/src/components/predictions/ScorePrediction.tsx`
- `web/src/components/predictions/ChasePrediction.tsx`
- `web/src/components/predictions/PlayerProjection.tsx`
- `web/src/components/predictions/MatchSimulator.tsx`
- `web/src/components/predictions/WinProbabilityChart.tsx`
- `web/src/components/predictions/SimulationScorecard.tsx`
- `web/src/components/predictions/ValidationPanel.tsx`
- `web/scripts/test-cricket-predictions.mjs`
- `Prompt_07_Implementation_Report.md`
- `Implementation_Summaries/Prompt_07_Cricket_Prediction_Summary.md`

### Modified
- `setup_steps.txt` (appended Step 64 only; zero edits to Modules 01–06)

---

## Manual Testing Checklist (No Programming Knowledge Needed)

1. **Open the page:** Start the local server (`npm.cmd run dev` inside `web`) and visit `http://localhost:3000/predictions`. Confirm the header, format buttons (`T20`, `ODI`, `TEST`), and 5 tabs load cleanly.
2. **Check Match Prediction:** Pick two different teams (leave toss blank) and run the prediction. Confirm all percentages add up to `100%`, the toss row shows `0%` weight, and a Confidence badge appears separately from the win chance. Now select a toss winner + `bat`/`field` and confirm toss weight activates.
3. **Check TEST Draw support:** Switch format to `TEST` and predict a match between two Test teams. Confirm a `Draw` probability is shown alongside both teams and everything totals `100%`.
4. **Check Score Prediction:** Open the `Score Prediction` tab, select batting/bowling teams (and optionally a venue), and verify a projected score with a Lower–Upper range and phase/session breakdown renders.
5. **Check Chase Intelligence:** Open `Chase Intelligence`, enter a target (e.g., `180`), score (`110`), overs (`12.3`), and wickets (`3`). Confirm chase vs defence probabilities update and the win-probability curve displays. Then test a won chase (score >= target) to verify it shows `100%` won.
6. **Check Player Projections:** Open `Player Projections`, search for a well-known player (e.g., `V Kohli` or `MS Dhoni`) and confirm batting/bowling ranges and milestone chances show. Try a player with very few matches in that format to verify `Insufficient Data` appears cleanly instead of guessed numbers.
7. **Check Match Simulation:** Open `Match Simulation`, run `500` simulations with a seed, note the average score and win percentages, then click run again with the **same seed** to confirm you get the exact same numbers.
8. **Check Validation Panel:** Review the `Model Validation & Calibration` card at the bottom and confirm real metrics (`Accuracy`, `Baseline`, `Log Loss`, `Brier`, `Calibration Bins`) display honestly for `T20`, `ODI`, and `TEST`.
9. **Check Day/Night Mode & Existing Tabs:** Toggle Day/Night mode to verify crisp readability over the stadium backdrop, and click back to `Players`, `Matchups`, `Venues`, `Matches`, and `Analytics` to confirm nothing else changed.
