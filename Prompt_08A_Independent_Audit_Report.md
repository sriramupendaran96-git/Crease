# Crease Analytics — Prompt 08A: Independent Tactical Integrity Audit, Statistical Validation & Fix Report

**Date:** 2027-01-01  
**Module:** 08 — Crease Strategy  
**Audit:** 08A  
**Targets:** `/strategy`, `/api/cricket-strategy/*`, `web/src/lib/cricketStrategy/*`, `web/src/components/strategy/*`  
**Final Verdict:** **`READY FOR MANUAL SMOKE TEST`**  
*(Automated interactive browser smoke testing was blocked by a `429 RESOURCE_EXHAUSTED` quota error on the browser subagent; all 156/156 automated tests, `tsc --noEmit`, `next build`, SSR verification, and 27 live HTTP API checks passed with zero P0/P1 code defects remaining.)*

---

## 1. Executive Summary

An independent line-by-line audit of Module 08 (**Crease Strategy**) was performed against actual source code, upstream ingestion (`sync_cricsheet_deliveries.py`), and live read-only Supabase records (`2,914` matches, `87,772` player innings, `50,924` entry points, `63,068` bowler over rows, `80,380` matchups, `139` bowling style records).

**13 confirmed defects** across **F-08A-01 through F-08A-11** were identified and fixed strictly within authorized Module 08 paths — including **3 P1 defects** (Men's/Women's squad mixing across **37** mixed-gender teams, scenario comparison basis mismatch, and partial/invalid bowling schedules passing `validateLoiAllocation()`). **ZERO** database writes, schema changes, migrations, external APIs, Module 01–07 logic edits, commits, pushes, or deployments occurred.

---

## 2. Live Supabase Data Audit (Read-Only)

| Metric | Verified Value |
|---|---|
| `cricsheet_matches` | `2,914` (`T20`: `1,748M / 218F`; `ODI`: `556M / 139F`; `TEST`: `243M / 10F`; **`0` unknown gender currently**) |
| Mixed-gender `(format, team)` pairs | **`37`** (includes international teams **AND** WPL franchises: `Delhi Capitals` `120M/11F`, `Mumbai Indians` `291M/11F`, `Royal Challengers Bengaluru` `46M/10F`) |
| `India` match counts | `T20`: `292M / 188F`; `ODI`: `536M / 134F`; `TEST`: `221M / 10F` |
| `India` player overlap (recent 40M vs 40F T20) | **`0`** (`29` male players, `25` female players, `OVERLAP: []`) |
| `India` newest 3,000 T20 rows (old mixed fetch) | `1,700` male / `1,300` female (`43%` contamination! `2022-07-29 → 2026-12-30`) |
| `cricsheet_player_innings` | `87,772` (`India T20: 6,159`, `India ODI: 9,334`, `India TEST: 6,254`, `RCB T20: 740 + 3,206 = 3,946`) |
| `cricsheet_entry_points` | `50,924` (top batters: `RG Sharma T20: 421`, `V Kohli T20: 390`, `V Kohli ODI: 309`, `RG Sharma ODI: 283`) |
| `cricsheet_bowler_overs` | `63,068` (`T20: 14,551`, `ODI: 20,494`, `TEST: 28,023`) — **no `gender`, `match_id`, `date`, or `venue`** |
| `cricsheet_matchups` | `80,380` — **no `gender`, `match_id`, `date`, or `venue`** |
| `player_bowling_styles` | `139` (`76` pace, `63` spin; all others remain `unknown`) |
| Super Over rows in DB | `cricsheet_player_innings`: **`146` T20** (`0` ODI/TEST); `cricsheet_entry_points`: **`99` T20** (`0` ODI) |
| Non-standard `overs_limit` column | `0` explicitly flagged in `cricsheet_matches` |
| No-winner / draw / tie / NR matches | `T20: 49`, `ODI: 32`, `TEST: 65` |
| Empirical `cricsheet_matchups` per-ball SD | **`T20: 1.627`** (`34,860b`), **`ODI: 1.238`** (`34,022b`), **`TEST: 1.089`** (`57,215b`) |

---

## 3. Complete Findings Register (F-08A-01 to F-08A-11)

| ID | Severity | Finding | Root Cause | Fix Applied |
|---|---|---|---|---|
| **F-08A-01** | **P1** | Men's & Women's squads mixed across **37** teams (internationals + WPL franchises) | `cricsheet_player_innings` lacks `gender`; `dataLoader.ts` never joined `cricsheet_matches.gender` | Added cached `loadMatchGenderIndex(format)` inside `cricketStrategy/dataLoader.ts`, strict `parseGenderScopeStrict()` (never infers gender, never defaults unknown to male), `match_id`-chunked pre-cap filtering, gender in ALL cache keys, API propagation (`meta`, `team-composition`, `batting-order`, `scenario`, `report`), and visible **Men's \| Women's** selector + empty state in `StrategyHub.tsx` |
| **F-08A-02** | **P1** | Scenario comparison mixed remaining-overs runs (`historicalRefRuns`) with final totals (`simulatedExpectedRuns`) | Inconsistent field basis in `scenarioSimulator.ts` and `ScenarioSimulator.tsx` | Added explicit `currentScore`, `remainingOvers`, `historicalRemainingRuns`, `simulatedRemainingRuns`, `historicalProjectedFinalTotal`, `simulatedProjectedFinalTotal` (`currentScore + remaining`) across all 4 scenario types; aligned `historicalRefRuns` and `simulatedExpectedRuns` to final total |
| **F-08A-03** | **P1** | `validateLoiAllocation()` accepted incomplete/partial bowling allocations as `valid: true` | Checked `allocation.length > oversLimit` instead of `!== oversLimit` | Fixed to require `allocation.length === oversLimit`, sequence continuity check, and exact `infeasible: true, ruleValid: false, allocation: []` return whenever constraints cannot be satisfied (never emits partial fake schedule!) |
| **F-08A-04** | **P2** | `Alternative XI` was identical to `Suggested XI` when `eligible.length > 11` with tied rankings | `teamComposition.ts` filtered `!usedAlt.has(player)` instead of `!used.has(player)` | Fixed to prioritize players outside `Suggested XI` (`!used.has(p.player)`) before falling back to suggested slots 9–11 (caught live by Audit Test #07!) |
| **F-08A-05** | **P2** | Reduced-overs bowling quota allowed all 5 bowlers `ceil(overs/5)` instead of ICC Clause 13.9.2 distribution | `getMaxOversPerBowler()` returned a single upper bound without `(overs % 5)` cap | Added `getIccReducedOversQuota()` returning `{ maxQuota, baseQuota, highQuotaBowlerLimit }` (`12 ov T20`: max `2` bowlers × `3`, rest × `2`; `23 ov ODI`: max `3` bowlers × `5`, rest × `4`) + exact mathematically iff `canCompleteLoiSchedule()` lookahead feasibility guard |
| **F-08A-06** | **P2** | `battingOrderOptimizer.ts` leaked **Super Over** rows (`inning_number > 2`) from `cricsheet_entry_points` | Missing `isRegularInningNum()` check in `computeSlotPerformance()` (`99` T20 SO rows exist!) | Added `isRegularInningNum(format, Number(e.inning_number || 0))` filter + empirical-Bayes shrinkage (`k = 4` inns prior) + `"Insufficient Evidence"` for low-sample fallbacks + explicit `entry_point_proxy` labeling |
| **F-08A-07** | **P2** | `scenarioSimulator.ts` mutated `options` array in place during `preferredOption` sort | Used `options.sort(...)` directly instead of `[...options].sort(...)` | Copied with `[...options].sort(...)` and added `isValidOversNotation()` (`.0–.5`), `wicketsLost < 10`, `oversCompleted < maxOvers`, `target > currentScore`, and wicket-resource moderation |
| **F-08A-08** | **P2** | Missing batting/bowling stats received synthetic default scores (`0.6–0.7` / `cfg.parSr`) | `scoreBatterValue`, `scoreBowlerValue`, and `topOrderScore` substituted par/defaults for `null` | Changed missing primary metrics to `0`; aligned `roleGapWarnings` with `isRegularBowler()`; deduplicated `customPlayers`; relabeled Balance Score as **Heuristic Composite (NOT statistically validated)** |
| **F-08A-09** | **P2** | `TEST` strike-rate `perBallSd` (`0.95`) was `12.8%` narrower than live empirical SD (`1.089`) | Hardcoded constant unchecked against `cricsheet_matchups` | Updated `TEST` `perBallSd` to `1.10` (`EMPIRICAL_PER_BALL_SD` documented against `T20: 1.627`, `ODI: 1.238`, `TEST: 1.089`) and relabeled `srCI95` as **approx. 95% descriptive uncertainty range (NOT a validated predictive CI)** |
| **F-08A-10** | **P2** | `loadEntryPointsForPlayers` chunked `10` players with `.limit(1000)` (truncating Kohli/Rohit!) | `RG Sharma T20=421`, `V Kohli T20=390` → 10 players exceed 1,000 rows silently | Reduced chunk size to **`2` players** + added `isTruncated` tracking and gender filtering via `matchGenderIndex` |
| **F-08A-11** | **P2** | `2,000/3,000`-row caps silently dropped older eras and mixed genders | No truncation metadata or pre-cap filtering | Filtered `match_ids` by verified gender, opposition, and `yearFrom`/`yearTo` **BEFORE** capping (`120` lite / `200` full matches), chunked at `<= 35–40` IDs/query (zero silent page cuts), surfaced `DataScopeMeta` + amber truncation banners in UI |
| **F-08A-12** | **P2** | `sync_cricsheet_deliveries.py` includes Super Overs in pre-aggregated `cricsheet_matchups` & `cricsheet_bowler_overs`, and `mu.balls` includes no-balls faced | `parse_match_deliveries()` iterates all innings; `is_legal_for_batter = not is_wide` | Out of authorized Module 08 scope to modify DB/ingestion; relabeled `"legal balls"` → **`"balls faced"`** for matchups and transparently disclosed upstream Super Over caveat & global format scope in API/UI |
| **F-08A-13** | **P3** | `TacticalReport.tsx` hid Weaknesses card when `weaknesses.length === 0`; `str-bowl-cov` marked `High` solely when `unknownStyleCount === 0` | `if (items.length === 0) return null;` and score-based confidence | Always renders `"No major composition weaknesses flagged"` (plus explicit empty states for Strengths/Matchups); fixed report confidence to track squad evidence strictly and badged `Historical Evidence` vs `Tactical Recommendation` |

---

## 4. Authorized File Modifications

All edits remained strictly inside authorized Module 08 paths:
- `web/src/lib/cricketStrategy/`: `types.ts`, `confidenceEngine.ts`, `historicalBenchmarks.ts`, `dataLoader.ts`, `teamComposition.ts`, `battingOrderOptimizer.ts`, `bowlingAllocation.ts`, `matchupAnalysis.ts`, `scenarioSimulator.ts`, `tacticalRecommendations.ts`
- `web/src/app/api/cricket-strategy/`: `meta/route.ts`, `team-composition/route.ts`, `batting-order/route.ts`, `bowling-allocation/route.ts`, `scenario/route.ts`, `report/route.ts`
- `web/src/components/strategy/`: `StrategyHub.tsx`, `TeamComposition.tsx`, `BattingOrderOptimizer.tsx`, `BowlingAllocation.tsx`, `MatchupAnalysis.tsx`, `ScenarioSimulator.tsx`, `TacticalReport.tsx`
- New audit test suite: `web/scripts/test-cricket-strategy-audit.mjs` (**40 categories**)
- Documentation: `Prompt_08A_Independent_Audit_Report.md`, `Implementation_Summaries/Prompt_08A_Audit_Summary.md`, `setup_steps.txt` (Step 69)

**Confirmed untouched (`git diff --stat`):** `Modules 01–07` business logic (`0` files modified), DB schemas (`0` changes), Supabase records (`0` writes). `AppNavbar.tsx` (`+2`) and `CommandPalette.tsx` (`+3`) reflect only the original Module 08 route links.

---

## 5. Statistical & Cricket-Rule Verification

- **Wide/no-ball/byes/leg-byes/dismissals** verified directly in `sync_cricsheet_deliveries.py` lines `139–185`: `bat_runs` uses `runs.batter`, batter balls faced exclude wides & include no-balls, bowler legal balls exclude wides & no-balls, `bowler_conceded = total_runs - byes - legbyes - penalty`, `non_boundary` excluded from `4s`/`6s`, and `NON_BOWLER_WICKETS` / `NON_DISMISSAL_RETIREMENTS` properly excluded.
- **Exact ICC Bowling Feasibility:** `canCompleteLoiSchedule()` implements exact odd/even slot capacity checking (`ceil(R/2)` / `floor(R/2)`) with `(baseQuota, highQuotaBowlerLimit)` tracking. Verified across **24** feasible adversarial cases (`5, 6, 7, 8` bowlers × `5, 8, 11, 12, 17, 20` overs), **3** infeasible team sizes (`2, 3, 4` bowlers for `20 ov T20`), and impossible death-only constraint (`["B1"]`).
- **Scenario Determinism & Responsiveness:** Fixed seeds reproduce identical arrays; differing seeds vary; switching bowlers (`6.5/6.8` vs `12.0/12.2` RPO) shifts projected totals by `>15` runs; `2` vs `8` wickets down shifts remaining runs strictly downward.

---

## 6. Live API Cold/Warm Benchmarks & Verification (`next start -p 3097`, stopped cleanly)

| Endpoint | HTTP | Latency | Key Verified Output |
|---|---:|---:|---|
| `GET /api/cricket-strategy/meta?format=T20&team=India&gender=male` (COLD / WARM) | `200` | `3,252ms` / **`17ms`** | `120/292` matches, `trunc: true`, `[Arshdeep Singh, AR Patel, SA Yadav]` |
| `GET /api/cricket-strategy/meta?format=T20&team=India&gender=female` (COLD / WARM) | `200` | `292ms` / **`16ms`** | `120/188` matches, `trunc: true`, `[DB Sharma, Shafali Verma, S Mandhana]` |
| `GET /api/cricket-strategy/meta?format=ODI&team=India&gender=male` | `200` | `1,297ms` | `120/536` matches, `[V Kohli, RG Sharma, Kuldeep Yadav]` |
| `GET /api/cricket-strategy/meta?format=TEST&team=India&gender=male` | `200` | `2,503ms` | `120/221` matches, `[V Kohli, R Ashwin, RA Jadeja]` |
| `GET /api/cricket-strategy/meta?format=TEST&team=India&gender=female` | `200` | `312ms` | `10/10` matches, `trunc: false`, `[S Mandhana, DB Sharma, Shafali Verma]` |
| `GET /api/cricket-strategy/meta?...&gender=robot` | **`400`** | `13ms` | Clean rejection |
| **Live India T20 Men vs Women Squad Overlap** | — | — | **`0 []`** |
| `POST team-composition` T20 India male / female / 2018–2021 | `200` | `2,664ms` / `1,736ms` / `1,019ms` | `altDiff: 3` on all; `2018–2021` `trunc: false`! |
| `POST batting-order` T20 India male | `200` | `1,189ms` | `11` unique, `method: entry_point_proxy` |
| `POST bowling-allocation` T20 20ov (6) / 12ov ICC (5) / **20ov INFEASIBLE (4)** / TEST | `200` | `487ms` / `355ms` / `310ms` / `409ms` | `20/20 valid` · `12/12 baseQ=2 maxQ=3 hiLim=2` · **`0/20 valid=false infeas=true`** · `TEST maxQ=null` |
| `POST matchup` Kohli vs Bumrah / same player | `200` / **`400`** | `858ms` / `11ms` | `110b, 164r, SR 149.1, approx 95% [118.3, 179.9]` |
| `POST scenario` death / accel / defend | `200` | `345ms` / `10ms` / `52ms` | `cur+histRem=histFin` & `cur+simRem=simFin` exact (`145+41.3=186.3`, `145+41.7=186.7`) |
| `POST scenario` bad overs `.7` / wkts `10` / target `<=` score | **`400`** | `6–11ms` | All cleanly rejected |
| `POST report` T20 India male / female | `200` | `1,496ms` / `1,416ms` | `str: 2, wk: 0, xi: 11` (triggers explicit empty Weaknesses state) |

*Cold `meta` T20 root cause (~`3.25s`):* `meta/route.ts` calls both Module 07's `loadSlimFormatMatches("T20")` and Module 08's `loadMatchGenderIndex("T20")` in parallel on first cold boot because Module 07's loader omits `gender`. Warm calls serve in `16–17ms` (~`200x` faster). Eliminating the duplicate match read requires adding `gender` to Module 07's loader (outside Module 08's authorized scope — left untouched and documented).

---

## 7. Automated Test, TypeScript, Build & SSR Results

| Check | Result | Exit Code |
|---|---|---:|
| `node scripts/test-cricket-strategy.mjs` (Module 08, re-run post-fix) | **PASS (`24 / 24`)** | `0` |
| `node scripts/test-cricket-strategy-audit.mjs` (Module 08A, 40 categories) | **PASS (`40 / 40`)** | `0` |
| `node scripts/test-cricket-predictions.mjs` (Module 07) | **PASS (`15 / 15`)** | `0` |
| `node scripts/test-cricket-predictions-audit.mjs` (Module 07A) | **PASS (`24 / 24`)** | `0` |
| `node scripts/test-advanced-analytics.mjs` (Module 06) | **PASS (`16 / 16`)** | `0` |
| `node scripts/test-crease-ai.mjs` (Module 05) | **PASS (`37 / 37`)** | `0` |
| **Combined total** | **`156 / 156` PASS** | `0` |
| `npx.cmd tsc --noEmit` | **PASS** | `0` |
| `npm.cmd run build` (Next.js `15.5.31`, `39` routes, `/strategy` `12.9 kB` / `124 kB` FLJS) | **PASS (`28.3s`)** | `0` |
| SSR check `http://localhost:3097/strategy` | `HTTP 200`, `62,031` bytes, zero secret leaks | `0` |
| Interactive Browser Smoke Test (subagent `3be0a7ba-...`) | **NOT EXECUTED** (`429 RESOURCE_EXHAUSTED` quota error) | — |

---

## 8. Remaining Documented Limitations

1. **Interactive browser smoke test deferred:** Automated browser subagent hit `429` quota limit before clicking through the UI. Manual check of desktop (`1280×800`) + mobile (`390×844`) across Men's/Women's toggle, truncation banner, infeasible bowling banner, same-basis scenario cards, and empty Weaknesses card is recommended before push.
2. **Pre-aggregated table scope (`cricsheet_matchups` & `cricsheet_bowler_overs`):** Lack `gender`, `date`, `venue`, and `inning_number`; upstream ingestion includes T20 Super Over deliveries (`146` player-inning / `99` entry-point rows across `2,914` matches). Explicitly disclosed in API and UI.
3. **Cold `meta` T20 (~`3.25s`):** Merging `gender` into Module 07's `loadSlimFormatMatches` would cut cold load further, intentionally deferred to avoid modifying Module 07.
4. **Unavailable cricket metadata:** LHB/RHB handedness, wicketkeeper flags, and per-phase bowler boundary-conceded% are not in Supabase and remain `unknown` / `null`.
5. **Partial bowling-style coverage:** `139` classified bowlers (`76` pace, `63` spin); others remain `unknown`.

---

## 9. Final Verdict

**`READY FOR MANUAL SMOKE TEST`**

- **No** unresolved P0/P1 code defects.
- **No** `git commit`, **no** `git push`, **no** Vercel deployment performed.
- All temporary servers stopped cleanly (`task-2949` canceled).
