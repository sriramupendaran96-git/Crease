# Prompt 1 — Player Intelligence & Scouting Platform (`/players`)

**Date:** 2026-12-31
**Project:** Crease Analytics (`d:\Crease`)
**Build Verification:** `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` (`next build` compiled in `25.1s`)

---

## 1. Features Implemented
- **Search-First Unified Player Profiles (`/players`):** Prominent live autocomplete search bar across batters, bowlers, and all-rounders with automatic role detection (`Batter`, `Bowler`, `All-Rounder`), bowling style tag (`PACE` / `SPIN`), sample confidence tier (`Established` / `Moderate` / `Emerging`), teams represented, total matches indexed, and format selector (`ALL`, `T20`, `ODI`, `TEST`).
- **Advanced Batting & Bowling Analytics:**
  - *Batting:* Runs, Average, Strike Rate, High Score, BPD, BPB, Rotation Index, Dot %, Boundary %, Boundary Run %, 4s/6s, 30+/50+/100+ milestones.
  - *Bowling:* Wickets, Overs, Economy, Bowling SR, Average, Dot %, Wicket %, Maidens, Wides/No-Balls, Best Figures.
- **Player DNA & Performance Classification:** Format-aware 6-axis normalized (`0–100`) scoring, overall `DNA Rating / 100`, and role archetypes (*Explosive Finisher*, *360° Strike Rotator*, *Powerplay Enforcer*, *Red-Ball Wall*, *Death Specialist*, *Economical Enforcer*, *Two-Way All-Rounder*, etc.).
- **Phase-Wise Analysis:** Powerplay / Middle / Death batting Strike Rate bars (with `Death − PP` Phase Shift), bowling Wickets / Economy / SR / Spells per phase, and **Entry-Point Analysis & Collapse Resilience** (2+ wickets in prior 18 balls).
- **Head-to-Head Matchups:** Side-by-side **Batting vs Bowlers** and **Bowling vs Batters** tables showing runs, balls, SR, dot %, and dismissals.
- **Adaptability Splits & Form Log:** **Multi-Format Adaptability** toggle (`By Team` | `By Tournament`) plus recent 20-match log.
- **Side-by-Side Player Comparison:** Secondary compare search box overlaying **two Player DNA radars** (Electric Cyan vs Warm Gold) plus a metric edge matrix highlighting the winner on each stat.
- **Strengths, Weaknesses & Tactical Notes:** Derived directly from real calculated stats, phase drops, dismissal patterns, and extras discipline.
- **AI-Powered Scouting Reports:** On-demand prescriptive briefing (`AI Scouting Report` tab) with caching, `Regenerate` button, shimmer loaders, and a direct `Ask AI` button that opens the global slide-over drawer pre-loaded with that player.
- **Interactive Visualizations:**
  - `PlayerDnaRadar` (single + 2-player overlay with axis hover detail)
  - `RollingFormSparkline` (innings runs bars + 5-innings rolling average curve with hover detail)
  - `DismissalBreakdownBar` (stacked bar with percentages)
  - `OverHeatmapGrid` (1–20 / 1–50 electric-cyan spell/wicket/economy heatmap)
  - Embedded `WagonWheelPanel` (filters, Off/Leg split, Replay, hover zone inspector)
- **State Persistence:** Dual **URL query params + `localStorage`** (`crease-players-intel-state`) preserving `{ player, compare, format, section }` across navigation and page refreshes.

---

## 2. Existing Features Preserved
- `/`, `/lab`, `/analysis`, `/venues`, `/scout`, `/match/[id]`, `AskAiDrawer` (FAB + slide-over), `CommandPalette` (`⌘K`), `LiveTelemetryBar`, Day/Night stadium backdrops, **Midnight Indigo & Electric Cyan + Warm Gold** palette, and the bespoke ascending stumps-telemetry `CreaseLogo` / `icon.svg`.
- Legacy `GET /api/players` and `PlayersDashboard.tsx` remain untouched on disk for backward compatibility.
- Zero vendor, database, SQL, or source names are exposed in any user-facing label.

---

## 3. Database Changes
- **None required.** Reuses existing live Supabase tables, views, and RPCs:
  - `public.cricsheet_player_innings`
  - `public.player_batting_metrics`
  - `public.cricsheet_bowler_overs`
  - `public.player_bowling_styles`
  - `public.cricsheet_matchups`
  - `public.cricsheet_entry_points`
  - `public.scouting_report_cache` + `public.upsert_scouting_report_cache` RPC (non-blocking optional cache write)

---

## 4. Data Sources (Actual vs Calculated / Modeled)
- **Actual stored match data:** Runs, balls, 4s, 6s, dots, dismissals, maidens, wides, no-balls, teams, venues, leagues, match dates, entry-over buckets, collapse flags, head-to-head matchups, bowling over spells, and pace/spin styles.
- **Calculated values:** Average, Strike Rate, Economy, Bowling SR, BPD, BPB, Rotation Index, Boundary Run %, Phase Shift deltas, 5-innings Rolling Average, Player DNA `0–100` scores, and Strengths/Weaknesses thresholds.
- **Modeled visual geometry:** `WagonWheelPanel` uses **real** 4s, 6s, dots, balls, and dismissal counts, with shot directions distributed consistently across field zones because standard feeds do not publish ball-tracking X/Y coordinates. No line-and-length / Hawk-Eye pitch coordinates are invented.

---

## 5. Calculations
- **Batting:**
  - `Average = runs / dismissals` · `SR = (runs / balls) × 100`
  - `BPD = balls / dismissals` · `BPB = balls / (fours + sixes)`
  - `Dot % = (dots / balls) × 100` · `Boundary % = ((fours + sixes) / balls) × 100`
  - `Boundary Run % = ((fours×4 + sixes×6) / runs) × 100`
  - `Rotation Index = (balls − fours − sixes − dots) / (balls − fours − sixes)` *(corrected in Prompt 01A audit to match `player_batting_metrics.rotation_index`)*
  - `Phase Shift (Death − PP) = death_sr − pp_sr`
- **Bowling:**
  - `Economy = (runs × 6) / balls` · `Bowling SR = balls / wickets` · `Average = runs / wickets`
  - `Dot % = (bowl_dots / bowl_balls) × 100` · `Wicket % = (wickets / bowl_balls) × 100`
- **Player DNA (`0–100` linear clamped scaling against format-specific benchmarks):**
  - *Batting Lens:* `Tempo (SR, 24%)` + `Power (inv BPB, 22%)` + `Stability (BPD, 22%)` + `Rotation (Idx, 16%)` + `Finishing (Death SR, 16%)` = `Impact (Overall Rating)`.
  - *Bowling Lens:* `Contain (inv Econ, 24%)` + `Wickets (inv SR, 26%)` + `Pressure (Dot %, 18%)` + `Powerplay (11%)` + `Death (11%)` + `Control (inv Extras/ov, 10%)` = `Overall Rating`.
- **Role Detection:** `bowler` if `bowlBalls > 0 && batBalls === 0` or `bowlBalls >= 2.2 × batBalls` (with `>= 60` balls); `batter` if `batBalls >= 2.5 × bowlBalls`; otherwise `all-rounder`.

---

## 6. AI Integration
- `POST /api/player-intelligence` calls `callLlmFast()` (`gemini-2.5-flash` → `gemini-2.5-flash-lite` → `gemini-3.8-flash` with `thinkingBudget: 0` + timeout + OpenAI fallback).
- Grounded strictly in the player's real JSON payload: `{ role, style, dna, batting, bowling, strengths, weaknesses, commonDismissal }`.
- Outputs structured JSON `{ headline, confidence, executiveSummary, matchupDirectives[], bowlingOrBattingPlan[], watchouts[] }`, caches quietly under `${player}|${format}|intel`, and falls back to structured rule-based guidance if the AI service is temporarily busy.

---

## 7. Incomplete / Pending Verification Items
- **Live Vercel runtime test pending push:** `/players` and `/api/player-intelligence` have been compiled locally; live end-to-end HTTP checks (including `POST /api/player-intelligence` response & cache hit/miss) must be tested after deployment.
- **Ball-tracking pitch maps (line/length/speed) and true X/Y wagon angles:** Not implemented because current feeds do not provide optical ball-tracking coordinates.
- **Unclassified bowlers:** `139` of `835` bowlers currently have `pace` / `spin` tags in `player_bowling_styles`; untagged bowlers display `—` for style until remaining batches run.

---

## 8. Testing Performed
- **TypeScript (`npx.cmd tsc --noEmit`):** Passed (`TSC_EXIT_CODE=0`).
- **Next.js Production Build (`npm.cmd run build`):** Passed (`BUILD_EXIT_CODE=0`, compiled in `25.1s`, `/players` `13.3 kB`, `/api/player-intelligence` `142 B`).
- **Real Supabase Data Verification (3 archetypes):**
  - `V Kohli` (Batter): `220` innings, `3` formats, `50+` batting matchups & entry points, `6` over rows.
  - `JJ Bumrah` (Bowler, `pace`): `241` innings, `3` formats, `100` over rows, `50+` bat/bowl matchups & entry points.
  - `RA Jadeja` (All-Rounder, `spin`): `340` innings, `3` formats, `99` over rows, `50+` bat/bowl matchups & entry points.

---

## 9. Known Issues & Limitations
- **Player name format:** Stored as initials + surname (`V Kohli`, `JJ Bumrah`, `RG Sharma`); searching by surname works best.
- **Sample slice:** Current database holds `655` matches (India back to 2015 + newest 25 per league across 12 leagues), not complete historical careers for every player worldwide.
- **Comparison format pairing:** Comparing two players currently aligns both to Player A's `effectiveFormat`.
- **Caching key note:** `POST /api/player-intelligence` writes `p_format: "${format}|intel"` to `upsert_scouting_report_cache` inside a non-blocking `try/catch` so reports still return cleanly even if the cache RPC rejects custom format suffixes.

---

## 10. Files Changed
- Created: `web/src/lib/playerDna.ts`
- Created: `web/src/app/api/player-intelligence/route.ts`
- Created: `web/src/components/PlayerCharts.tsx`
- Created: `web/src/components/PlayerIntelligenceHub.tsx`
- Updated: `web/src/app/players/page.tsx`
- Updated: `setup_steps.txt` (Step 48)
- Created: `Implementation_Summaries/Prompt_01_Player_Intelligence_Summary.md`

---

## Manual Testing Checklist (No Coding Needed)
1. Open **`/players`** after Vercel finishes deploying.
2. Type **`Kohli`** → click **`V Kohli`** → verify **Batter** badge, archetype, **DNA Rating / 100**, radar chart (hover any axis), **Strengths / Weaknesses**, **Rolling Form** sparkline, and **Dismissal Breakdown**.
3. Open **Batting & Phases** → verify Powerplay / Middle / Death bars, Entry-Point buckets, and the interactive **Wagon Wheel** (`4s & 6s` / `6s` / `Replay`).
4. Search **`Bumrah`** → verify **Bowler** badge + `PACE` tag → open **Bowling & Heatmap** → hover over several over tiles (e.g., `Ov 19`, `Ov 20`) to verify spells, wickets, and economy.
5. Open **Matchups** and **Adaptability & Log** → toggle **`By Team`** vs **`By Tournament`**.
6. In the second search bar (**Compare against a 2nd player...**), search **`Sharma`** → click **`RG Sharma`** → verify both radars overlap (**Cyan vs Warm Gold**) and winning metrics highlight in the table.
7. Click **AI Scouting Report** → wait for the shimmer loader → verify a tactical briefing appears; click **Regenerate** to confirm refresh works.
8. Navigate to **Overview (`/`)**, then click **Players** in the navbar → verify your searched player, comparison, format, and active tab are still intact.
9. Switch between **Day** and **Night** mode using the top-right toggle and verify crisp contrast & glow on both themes.
