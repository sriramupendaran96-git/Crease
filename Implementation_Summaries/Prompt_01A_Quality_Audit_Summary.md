# Prompt 01A — Player Intelligence Verification & Quality Audit

**Date:** 2026-12-31
**Scope:** Focused quality audit of `/players` (Player Intelligence Hub) across 5 required areas. No rebuild, no redesign, no Prompt 02 features, no fake data, no database schema changes.

---

## 1. Confirmed Defects Discovered & Fixed

1. **AI Scouting Cache Key Case-Sensitivity Mismatch & Fallback Pollution** (`web/src/app/api/player-intelligence/route.ts`)
   - *Defect:* `POST /api/player-intelligence` read cache key `${player}|${format}|intel` (lowercase), whereas `public.upsert_scouting_report_cache` uppercases `p_format` and saves `PLAYER|FORMAT|INTEL`. Result: **100% cache miss rate**. Worse, when Gemini failed, the fallback template report was written into `scouting_report_cache` with `provider = 'engine'`.
   - *Fix:* Normalized `cacheKey` to `${player}|${fmtUpper}|INTEL`, ignored any stored `provider === 'engine'` fallback rows on read, **stopped caching fallback text**, and returned an honest `aiStatus: "live" | "fallback"` field. UI (`PlayerIntelligenceHub.tsx`) now labels fallback responses cleanly as **`Structured Fallback`** instead of implying a live AI briefing.

2. **Player Comparison Silent Format Substitution & Mixed `ALL`-Format Scaling** (`web/src/app/api/player-intelligence/route.ts`, `web/src/components/PlayerIntelligenceHub.tsx`)
   - *Defect:* When comparing Player A vs Player B, Player B could silently fall back to a different format (e.g., comparing Player A's `T20` vs Player B's `ODI`). Additionally, when `format=ALL`, `batting`/`bowling` summed all formats while `overHeatmap`/`bowling.phases` filtered only `effectiveFormat` (`T20`), and DNA benchmarked multi-format totals against `T20` thresholds.
   - *Fix:* Added `strictFormat=true` enforcement on comparison lookups so Player B is **strictly** queried in Player A's `effectiveFormat` (displaying a clear **`Format mismatch prevented`** alert if Player B has no data in that format). Added a **`Sample (Mat / Bat Balls)`** row to the comparison matrix so sample-size fairness is visible immediately. Scoped `batting`, `bowling`, `phases`, `overHeatmap`, `dismissals`, `rollingForm`, `entryPoints`, `matchups`, and `dna` coherently to `effectiveFormat` (while `totalMatchesAll`, `splits.byTeam`, and `splits.byTournament` retain all formats).

3. **Rotation Index Fallback Formula Mismatch** (`web/src/app/api/player-intelligence/route.ts`)
   - *Defect:* Automated formula cross-check caught a discrepancy on `V Kohli (ODI)`: the live SQL view `player_batting_metrics.rotation_index` computes **`(non_boundary_balls − dots) / non_boundary_balls` = `0.538`**, while the TypeScript fallback formula computed `(runs − boundary_runs) / non_boundary_balls` = `0.6025`.
   - *Fix:* Aligned the fallback formula directly to `(nonBndBalls - dots) / nonBndBalls` (guarded with `nonBndBalls > 0`), matching the SQL view identically across all test players.

4. **Missing `"retired not out"` Dismissal Exclusion** (`web/src/app/api/player-intelligence/route.ts`)
   - *Defect:* Supabase audit found `1` real `'retired not out'` record in `cricsheet_player_innings`, which was wrongly counted as an out (lowering batting average and BPD) because code only excluded `'not out'` and `'retired hurt'`.
   - *Fix:* Introduced shared `NOT_OUT_KINDS = new Set(["", "not out", "retired hurt", "retired not out"])` and `isOutDismissal()` across `summarizeBatting`, `buildSplits`, `dismissalCounts`, and `entryPoints`.

5. **Cricket Scoring-Law Hygiene for Future Ingests** (`sync_cricsheet.py`, `sync_cricsheet_deliveries.py`)
   - *Defect:* `NON_BOWLER_WICKETS` omitted `'retired not out'`, `'timed out'`, and `'handled the ball'`, and `bowler_conceded` did not subtract `'penalty'` extras.
   - *Fix:* Added `'retired not out'`, `'timed out'`, and `'handled the ball'` to exclusions, and subtracted `penalty` extras (`tot_r - byes - legbyes - penalty`).

6. **Wagon Wheel Modeled-Geometry Labeling** (`web/src/components/WagonWheelPanel.tsx`)
   - *Defect:* The caption noted visual distribution without explicitly stating shot directions are **not** real ball-tracking coordinates.
   - *Fix:* Added a **`Modeled Zones`** badge beside `"Interactive Wagon Wheel"` and clarified **`Actual vs Modeled`** directly in the caption (`4s`, `6s`, dots, balls, and dismissals are real match records; shot directions are modeled across zones, not ball-tracking coordinates).

7. **Live Gemini Failure Diagnosis Logging** (`web/src/lib/sqlSafety.ts`)
   - *Defect:* Live testing proved **ALL** deployed AI endpoints (`POST /api/player-intelligence`, `POST /api/scout`, `POST /api/ask-crease`) are currently failing inside `callLlmFast()` in ~`1.0s–1.2s` and returning fallback/busy responses — silent failure hid the exact HTTP status (`403`/`404`/`429`/`400`) in Vercel logs.
   - *Fix:* Added server-side `console.error("[Crease AI] ...")` logging (never exposed in client JSON) and bumped `POST /api/player-intelligence` timeout to `8000ms` so the exact Gemini failure reason is visible in Vercel Function Logs after deploy.

---

## 2. Potential Limitations (Not Defects — Honest Disclosures)

- **Indexed Dataset vs Full Career Records:** Current Supabase data holds **`655` matches** (`2015-08-20` to `2026-12-21`: `370` T20, `145` ODI, `140` TEST), **`107` venues**, **`1,745` distinct players** (`22,448` player-inning rows). This is **not** full career history for every cricketer worldwide — it reflects India back to 2015 plus the newest 25 matches per league across 12 leagues.
- **Unclassified Bowling Styles:** Of **`1,129` distinct bowlers** (`408,834` legal balls), **`139`** are reliably classified (`76` pace = `94,789` balls / `23.2%`; `63` spin = `78,268` balls / `19.1%`), totaling **`42.3%`** of legal balls. **`990` bowlers (`235,777` balls / `57.7%`) remain `Unknown` / `—`**, including major Test/ODI bowlers (`R Ashwin` 19,491b, `Mohammed Shami` 10,103b, `UT Yadav` 6,703b, `I Sharma` 6,449b, `Kuldeep Yadav` 5,974b, `AR Patel` 5,117b, `JM Anderson` 3,857b). Per audit rules, **no styles were guessed**; the 3 previously misclassified spinners (`Rashid Khan`, `Arafat Minhas`, `GD Phillips`) were verified as correctly set to `'spin'`.
- **No Ball-Tracking Coordinates:** Standard feeds do not provide optical ball-tracking X/Y shot angles, pitch maps, line/length, or ball speed.
- **Live Gemini Service Currently Failing on Vercel:** Live HTTP tests returned fallback/busy across `/api/player-intelligence` (`1.07s–1.95s`), `/api/ask-crease` (`502` in `1.22s`), and `/api/scout` (`6.54s`). Most likely cause: expired/missing/quota-limited `GEMINI_API_KEY` or unsupported model ID on the active API key tier. Once pushed, check Vercel Function Logs for `[Crease AI]` to see the exact HTTP status code.
- **Edge Case Rows in DB View:** `player_batting_metrics` contains `3` rows where `balls - (fours + sixes) <= 0` (correctly yielding `NULL` for Rotation Index), `0` negative Rotation Index rows, `0` zero-ball `bat_runs > 0` rows, `0` zero-ball bowling wicket/run rows, and `NULL` Average/BPD for batters with `0` dismissals (correctly displayed as `—`, not `0`).

---

## 3. Verification & Automated Test Results

- **Real Supabase Formula Cross-Check (Passed 100% after fix):**
  - `V Kohli (ODI)`: `runs=3050`, `balls=2947`, `outs=49`, `SR=103.5`, `AVG=62.24`, `BPD=60.14`, `BPB=8.72`, `ROT=0.538` — exact match with SQL view.
  - `V Kohli (T20)`: matched 100%.
  - `JJ Bumrah (ODI)`: matched 100%.
  - `RA Jadeja (TEST)`: matched 100%.
- **Live Deployed Endpoint Checks (`https://crease-ruddy.vercel.app`):**
  - `GET /api/player-intelligence?mode=search&q=Kohli&format=ALL` → `200 OK` (`3.25s`, `1` player)
  - `GET /api/player-intelligence?mode=profile&player=V%20Kohli&format=T20` → `200 OK` (`1.11s`)
  - `GET /api/player-intelligence?mode=profile&player=JJ%20Bumrah&format=ODI` → `200 OK` (`0.98s`, `role=bowler`, `style=pace`)
  - `GET /api/player-intelligence?mode=profile&player=RA%20Jadeja&format=ALL` → `200 OK` (`0.98s`, `role=bowler`, `style=spin`)
  - `GET /api/player-intelligence?mode=profile&player=NonExistentPlayerXYZ&format=T20` → `404` clean error JSON (`0.83s`)
  - `POST /api/player-intelligence` (cache hit & force regen) → `200 OK`, caught defect #1 (`cached=False`, fallback cached as `'engine'`) and defect #7 (Gemini failing live).
- **TypeScript & Next.js Production Build:** Verified after fixes (`TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` — see chat summary for final confirmation).

---

## 4. Tests Still Requiring Live Deployment & Manual Verification
1. After pushing fixes to GitHub/Vercel, inspect **Vercel Function Logs** for `[Crease AI]` when opening **AI Scouting Report** or **Ask AI** to diagnose the exact Gemini HTTP status code (`400` / `403` / `404` / `429` / `503`).
2. Once `GEMINI_API_KEY` / model responds `200 OK`, verify:
   - First `AI Scouting Report` click → `cached: false`, `aiStatus: "live"`, real player-specific numbers in text.
   - Second visit to same player/format → `cached: true`, **`Cached Briefing`** badge displayed.
   - Clicking **`Regenerate`** → fresh live briefing (`cached: false`).
3. In **`/players` → Compare**, pick a player missing the selected format (e.g., a Test-only player against a T20 view) → verify the **`Format mismatch prevented`** alert displays cleanly instead of silently comparing different formats.

---

## 5. Files Modified
- `web/src/app/api/player-intelligence/route.ts`
- `web/src/components/PlayerIntelligenceHub.tsx`
- `web/src/components/WagonWheelPanel.tsx`
- `web/src/lib/sqlSafety.ts`
- `sync_cricsheet.py`
- `sync_cricsheet_deliveries.py`
- `setup_steps.txt` (Step 49)
- `Implementation_Summaries/Prompt_01A_Quality_Audit_Summary.md`
