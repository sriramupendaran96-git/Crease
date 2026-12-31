# Crease Analytics — Module 03: Venue & Pitch Intelligence Engine (`/venues`)
**Implementation Summary**

- **Date:** 2026-12-31
- **Route Enhanced:** `/venues` (existing **Pitch Reports** tab — no duplicate navigation clutter)
- **API Route:** `GET / POST /api/venue-intelligence`
- **Theme:** Midnight Indigo, Electric Cyan, Warm Gold & Crimson Rose with interactive hover/click/focus glows
- **Build Verification:** `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` (Next.js 15.5.31)

---

## 1. Features Implemented

- **Search-First Venue Discovery Workspace (`/venues`):**
  - Server-side venue autocomplete (`GET /api/venue-intelligence?mode=search`) with format (`T20`, `ODI`, `TEST`, `ALL`) and year filters.
  - Shows exact indexed match counts, city location, format coverage, and year span in search results.
  - Preserves and upgrades the existing **Quick Pitch Index** (`venue_bias_index` + Pace vs Spin cards) on the uncluttered initial screen, now covering all **`107` unique venues** (raised from `limit(80)` to `limit(250)`). Clicking any card or search result opens the full 5-tab intelligence view.
  - Dual state persistence via URL parameters (`?venue=...&format=...&year=...&tab=...`) and `localStorage` (`crease-venues-state`).
  - Integrated **`Ask AI`** button opening the global slide-over `AskAiDrawer` pre-filled with the active venue & format question.
- **5 Analytical Intelligence Tabs:**
  1. **Overview:** Venue name, city location (honestly omitting country since match metadata stores city only), indexed matches, format coverage, sample reliability tier (`High ≥8m`, `Moderate 4–7m`, `Small <4m`), **Ground Profile** (strictly gated on `>= 4` matches so one outlier match never classifies a venue), Venue Bias Index vs global format par, Highest & Lowest completed team innings (excluding super overs and incomplete no-result single innings), Avg 1st vs Avg 2nd innings, Match Outcome Distribution stacked bar (`Bat First Won`, `Chase Won`, `Draws`, `Ties`, `No Result`), Key Findings, Tactical Takeaway, and on-demand **`Generate AI Brief`** card.
  2. **Batting Conditions:** Avg runs/innings, Avg wickets lost, Strike Rate, Boundary %, Dot Ball %, 4s/6s counts, 1st vs 2nd innings comparison bars, High-Scoring vs Low-Scoring innings frequency (with explicit format thresholds: T20 `≥180 / ≤140`, ODI `≥300 / ≤220`, TEST `≥380 / ≤220`), Tempo Profile classification, and **Scoring Trends Across Seasons**.
  3. **Bowling Conditions:** **Style Classification Coverage %** banner, Pace vs Spin comparison bars (classified bowlers only, with `Low sample (<60b)` guard), complete 3-row **Pace, Spin & Unknown** table (`Bowlers`, `Balls`, `Share`, `Wkts`, `Wkts/Inn`, `Econ`, `Avg`, `SR`, `Dot%`, `Wkt%`), Phase-Wise Bowling & Scoring Pressure cards (`Powerplay`, `Middle`, `Death` / `Early`, `Middle`, `Late`), team bowling boundary-concession % with honest note explaining per-bowler boundary counts aren't stored individually, and explicit disclaimer not to infer pitch assistance purely from bowler success.
  4. **Toss & Outcomes:** Prominent **Correlation, Not Causation** banner clearly separating *Toss Winner Won Match*, *Batting First Won*, *Chasing Won*, *Chose Bat vs Field* counts, win % after choosing to bat vs choosing to field, and a **Format-Specific Toss Impact** table (`T20` / `ODI` / `TEST`).
  5. **Innings & Chase:** Reconciled strictly for single limited-overs formats (`T20` / `ODI`), excluding super overs (inning `> 2`) and DLS/adjusted wins (reported transparently). Shows **Chase Success Rate**, Avg Successful Chase, Avg Failed Chase, Avg Wickets Remaining in won chases, **1st vs 2nd Innings Score Distribution**, **Chasing Difficulty by Target Range**, and **Chase Phase Run-Rate Patterns** (Won vs Lost chases across Powerplay/Middle/Death). Shows an honest informational card when `TEST` or `ALL` is selected.
- **UI & Security Hygiene:**
  - Zero vendor, database, SQL, model, or internal table names appear in any UI copy or client JSON response.

---

## 2. Existing Features Preserved

- Enhanced `/venues` directly instead of creating a duplicate route or extra navbar item.
- All existing Pitch Index cards (`Venue Bias Index` + `Pace/Spin RPO & wicket %`) remain visible on initial `/venues` load (now clickable and filterable by format across all `107` grounds).
- Preserved `/`, `/lab`, `/players` (Prompt 01 & 01A), `/matchups` (Prompt 02 & Audit fixes), `/analysis`, `/scout`, `/match/[id]`, `AskAiDrawer`, `CommandPalette`, `AppNavbar`, bespoke `CreaseLogo` & `icon.svg`, and Day/Night stadium backdrops.
- Updated `CommandPalette.tsx` subtitle for `/venues` to reflect the expanded intelligence.

---

## 3. Database Changes

**None required.** Module 03 reuses existing read-only Supabase tables and views with zero schema or record changes:
- `public.cricsheet_matches` (`655` matches across `107` unique venues; `0` nulls in `season`, `toss_winner`, `toss_decision`, `innings_summary`, `phase_pacing`)
- `public.cricsheet_player_innings` (per-match bowling spells joined to `player_bowling_styles`)
- `public.player_bowling_styles` (`139` verified pace/spin bowlers)
- `public.venue_bias_index` (`194` venue × format rows covering all `107` unique venues)
- `public.venue_bowler_type_stats` (`355` rows powering the initial quick directory cards)

---

## 4. Data Sources

- **Actual Recorded Match Data:** Scores, wickets, overs, dates, cities, toss winners/decisions, match winners, result texts, phase runs/balls/dots/fours/sixes/wickets, and individual bowler spells.
- **Calculated Metrics:** Venue Bias Index, ground profile, batting tempo profile, high/low-scoring frequency, bowling economy/average/SR/wicket%/wickets-per-inning, style coverage %, toss vs outcome win %, chase success rates, target ranges, wickets remaining, and won-vs-lost chase phase run rates.
- **Verified Style Classifications:** Only the `139` verified bowlers are tagged `Pace` (`76`) or `Spin` (`63`). Remaining bowlers are separated honestly as **`Unknown`**.
- **No Fabricated Data:** No invented country labels (only `city` is stored), soil/grass descriptions, pitch dimensions, dew measurements, or per-bowler boundary-concession numbers.

---

## 5. Calculations

Implemented in [venueEngine.ts](file:///d:/Crease/web/src/lib/venueEngine.ts):

- **Super Over Exclusion:** For `T20` and `ODI`, `validInningsList()` and phase aggregation exclude innings `> 2` (`3` T20 tied super-over matches verified in live DB).
- **Lowest Completed Innings Guard:** Excludes incomplete no-result single-innings matches (`winner` present, or draw/tie, or `wickets >= 10`).
- **Venue Bias Index:** `avgMatchRuns / globalFormatAvgRuns` (single format only; `>= 1.07` = *High-Scoring / Batting-Friendly*, `<= 0.93` = *Controlled / Bowler-Supportive*, otherwise *Balanced*, strictly gated on **`>= 4` matches**).
- **Batting Strike Rate:** `(phaseRuns / phaseBalls) × 100`
- **Boundary % / Team Bowling Boundary-Concession %:** `((fours + sixes) / phaseBalls) × 100`
- **Dot Ball %:** `(dots / balls) × 100`
- **Bowling Economy:** `(runs × 6) / balls`
- **Bowling Average:** `runs / wickets` (`—` when `wickets = 0`)
- **Bowling Strike Rate:** `balls / wickets` (`—` when `wickets = 0`)
- **Wicket %:** `(wickets / balls) × 100`
- **Wickets Per Inning:** `styleWickets / totalScopedInnings`
- **Chase Reconciliation (`T20` & `ODI`):** Excludes ties, draws, no-results, and DLS/adjusted targets (`result_text` contains `d/l`/`dls`/`duckworth`, or `inn2Won && inn2Runs <= inn1Runs`). Target = `inn1.runs + 1`; Wickets remaining = `clamp(10 - inn2.wickets, 0, 10)`.
- **Sample Reliability Tiers:** `High` (`≥ 8` matches), `Moderate` (`4–7` matches), `Small` (`< 4` matches).

---

## 6. AI Integration

- `POST /api/venue-intelligence` **re-queries verified Supabase records server-side** (does not trust client-supplied JSON stats) before calling `callLlmFast()`.
- Grounded strictly in verified overview, batting, bowling (`styleCoveragePct`, `styles`, `phases`), toss, and chase summaries.
- System prompt forbids inventing soil/grass/dimensions/dew, presenting toss correlation as causation, claiming bowler success proves pitch assistance, or mentioning databases/SQL/vendors/model names.
- Returns `engine: "crease-ai"` and honest `aiStatus: "live" | "fallback"`. UI remains 100% functional with deterministic findings and tactical takeaways when AI is unavailable.

---

## 7. Incomplete Items

- **Live Vercel post-push smoke test:** Changes are local only and have not been pushed/verified on Vercel yet.
- **Country field:** `cricsheet_matches` stores `city`, not `country`; country labels are intentionally omitted rather than guessed.
- **Per-bowler boundary concession:** Not stored in `cricsheet_player_innings`, so boundary-concession % is accurately presented at the **team phase bowling** level with an explicit note.
- **Unclassified bowling styles:** Same dataset-wide limitation as Modules 01 & 02 (`990 / 1,129` bowlers remain `Unknown`).
- **Live AI diagnostics:** As noted previously, check Vercel `[Crease AI]` logs after push if **Generate AI Brief** displays `Structured Fallback`.

---

## 8. Testing Performed

1. **TypeScript & Production Build:**
   - Removed 1 unused import (`CoinIcon as _unused`) spotted before compiling.
   - `npx.cmd tsc --noEmit` → **`TSC_EXIT_CODE=0`**.
   - `npm.cmd run build` → **`BUILD_EXIT_CODE=0`** (`/venues` `12.2 kB`, First Load JS `124 kB`; `/api/venue-intelligence` `146 B`).
2. **Live Data & Edge-Case Verification (`exec_readonly_sql`):**
   - `cricsheet_matches` unique venues **`107`** == `venue_bias_index` unique venues **`107`** (`655` total matches, `2015-08-20` to `2026-12-21`).
   - Super-over T20 ties identified (`3` matches: `t20s:1496937` Dubai, `t20s:1442989` Pallekele, `sat:1494261` Johannesburg) — cleanly excluded from innings/chase math by `inning <= 2`.
   - Verified `0` DLS/adjusted result texts currently in the dataset; guard remains active for future syncs.
   - Cross-checked `Dubai International Cricket Stadium` (`T20`): **`25` matches**, `24` decided, `1` tie, `13` toss-winner wins, `7` chose bat / `18` chose field, bias `0.860` (`277.08` avg match runs vs `322.18` par); style splits reconcile (`pace 962b` + `spin 1,212b` + `unclassified 3,457b` = `5,631b`, `38.6%` classified).
   - Verified query caps: max matches at any venue = **`30`** (`< 300` cap); max bowler-inning rows at any venue = **`365`** (`< 1,000` per 40-match chunk).
3. **UI Vendor/DB Leak Check:**
   - Scanned `VenueIntelligenceHub.tsx`, `venueEngine.ts`, and `venues/page.tsx` via PowerShell `Select-String` → **0 visible leaks** (only internal server-side DB imports, JS function name `openAiWithPrompt`, and code comment).

---

## 9. Known Issues & Limitations

- Dataset covers `655` indexed matches (`2015–2026`), so some venues have `< 4` matches and are honestly flagged `Insufficient Sample`.
- Country metadata is absent from indexed records (city shown instead).
- Per-bowler boundary-concession splits are unavailable (team phase bowling boundary % shown instead).
- Unclassified bowlers remain labeled `Unknown` rather than guessed.
- Visual rendering (responsive layout, Day/Night stadium contrast, and mobile table scrolling) has not yet been browser-tested after deployment.

---

## 10. Files Changed

### Created
- `web/src/lib/venueEngine.ts` — Pure 5-lens Venue & Pitch Intelligence engine
- `web/src/app/api/venue-intelligence/route.ts` — `GET` (`search`, `venue`) and server-verified `POST` AI briefing endpoint
- `web/src/components/VenueIntelligenceHub.tsx` — Search-first discovery UI, quick directory, and 5 analytical tabs
- `Implementation_Summaries/Prompt_03_Venue_Intelligence_Summary.md` — This standalone summary

### Modified
- `web/src/app/venues/page.tsx` — Upgraded existing Pitch Reports page to wrap `<VenueIntelligenceHub />` in `<Suspense>` with all `107` venues
- `web/src/components/CommandPalette.tsx` — Updated `/venues` subtitle
- `setup_steps.txt` — Added Step 52

---

## Manual Testing Checklist (No Coding Required)

After pushing to GitHub and waiting for Vercel to redeploy:

1. **Open Pitch Reports (`/venues`):** Confirm the clean search bar, format pills, and quick Pitch Index cards load in the Midnight Indigo & Electric Cyan theme.
2. **Search a Ground:** Type `Dubai` in **Search Ground / Venue** and pick **Dubai International Cricket Stadium**. Set Format to **T20**.
3. **Verify Overview Tab:** Confirm `25` indexed matches, `High sample`, `Venue Bias Index 0.860`, Location `Dubai`, Highest/Lowest completed innings, and Match Outcome Distribution bar (showing `1` tie cleanly).
4. **Check Batting Conditions Tab:** Verify Avg Runs/Inn, Strike Rate, Boundary %, Dot %, 1st vs 2nd Innings bars, High vs Low-Scoring frequency (`≥180 / ≤140`), and Season/Year trend bars.
5. **Check Bowling Conditions Tab:** Confirm Style Coverage reads `38.6%`, Pace vs Spin comparison bars appear cleanly, **`Unknown`** appears separately in the table, and Phase cards show Team Bowling Boundary-Concession % with the explanatory note.
6. **Check Toss & Outcomes Tab:** Verify the *Correlation, Not Causation* notice, `Toss Winner Won Match` (`13/24`) vs `Batting First Won` vs `Chasing Won`, `Opt Bat` vs `Opt Field` win %, and the format-specific table (`ODI`, `T20`).
7. **Check Innings & Chase Tab:** Verify Chase Success Rate, Avg Successful/Failed Chase, Avg Wickets Left, 1st vs 2nd Innings Score Distribution, Target Ranges, and Won vs Lost Chase Phase Run Rates. Then switch Format to **TEST** on a Test venue (e.g., `Wankhede Stadium, Mumbai`) and confirm Chase tab shows the honest Test notice.
8. **Check Filters & Persistence:** Select a specific **Year**, switch tabs, refresh (`F5`), and confirm your selected venue, format, year, and tab stay intact.
9. **Test Small-Sample Guard:** Search a venue with 1–3 matches and confirm it displays **`Small sample`** and **`Insufficient Sample`** rather than guessing a ground profile.
10. **Test AI Brief & Ask AI:** Click **Generate AI Brief** (verify `Live AI` or `Structured Fallback`) and click **Ask AI** to confirm the slide-over drawer opens with a venue question.

---

## Post-Audit Fixes Addendum (2026-12-31)

Following the Independent Venue Intelligence Integrity Audit (full report in `Prompt_03_Audit_Report.md`), all 5 identified defects were resolved with **zero extra Sportmonks/CricketData API calls**:

- **`.limit(50) → .limit(250)` on `venue_bias_index` (`GET` & `POST` in `api/venue-intelligence/route.ts`):** Confirmed all `194` rows & all `3` global format pars returned (`ODI 478.69`, `T20 322.18`, `TEST 997.99`), restoring real `venueBiasIndex` and ground profiles for every `T20` and `TEST` venue.
- **True Batter `strikeRate` & `dotPct` (`venueEngine.ts`):** Switched from `phase_pacing` team totals (with extras) to `cricsheet_player_innings` (`bat_runs`, `bat_balls`, `bat_dots`, chunked at `20` matches `< 1,000` rows). Verified `Dubai T20` = **`116.9` SR / `42.2%` dot %**.
- **Team 1 DLS / adjusted-win detector (`isDlsOrAdjusted()`):** Now catches run-margin mismatches (`statedMargin !== inn1Runs - inn2Runs`) in addition to Team 2 adjusted wins.
- **Abandoned / shortened innings hygiene:** Excluded `1`-innings `no result` matches from averages/distributions and excluded abandoned drawn Test innings & heavily shortened limited-overs innings (`<15` ov T20 / `<40` ov ODI, `<10` wkts) from `lowestInnings`.
- **Label fix (`VenueIntelligenceHub.tsx`):** Relabeled Tab 2 chart heading to **"Scoring Trends by Year"**.
- **Re-verified:** `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0`. Status upgraded to **READY FOR DEPLOYMENT**.
