# Crease Analytics — Module 02: Matchup Intelligence Engine (`/matchups`)
**Implementation Summary**

- **Date:** 2026-12-31
- **Route:** `/matchups` (`GET / POST /api/matchup-intelligence`)
- **Theme:** Midnight Indigo, Electric Cyan, Warm Gold & Crimson Rose with interactive hover/click/focus glows
- **Build Verification:** `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` (Next.js 15.5.31)

---

## 1. Features Implemented

- **Search-First Matchup Workspace (`/matchups`):**
  - Clean batter search bar and optional duel bowler search bar powered by live server-side autocomplete (no cluttered fixed player lists on initial load).
  - Format selector (`T20`, `ODI`, `TEST`, `ALL`) with automatic fallback warning badge if a batter has no records in the requested format.
  - Persistent state across reloads and navigation using both URL query parameters (`?batter=...&bowler=...&format=...&tab=...`) and `localStorage` (`crease-matchups-state`).
  - Integrated **`Ask AI`** button that launches the global slide-over `AskAiDrawer` pre-filled with the active batter/bowler/format matchup question.
- **Tactical Summary & On-Demand AI Brief Card:**
  - Always renders deterministic key findings (style tempo gap, toughest matchup, favorable target, collapse behavior, unclassified style transparency note) and a concise tactical plan immediately without requiring any AI call.
  - Includes an on-demand **`Generate AI Brief`** button calling `POST /api/matchup-intelligence` with honest **`Live AI`** vs **`Structured Fallback`** status badges.
- **4 Interactive Analytical Tabs:**
  1. **Individual Bowlers:** Style filter pills (`All`, `Pace`, `Spin`, `Unknown`), minimum-balls threshold (`6+`, `12+`, `18+`, `30+`), sortable columns (`Balls`, `Outs`, `SR`, `Dot%`, `Edge Score`), **Toughest Matchups** and **Favorable Targets** highlight cards (minimum 12 balls), visual dominance score bar (`0–100`), Edge pill (`Batter Edge`, `Bowler Edge`, `Balanced`, `Low Sample`), and sample reliability dot (`High`, `Mod`, `Small`). Clicking any row jumps directly into the head-to-head duel for that bowler.
  2. **Head-to-Head Duel:** Glowing `Batter vs Bowler` banner, custom SVG **Dominance Edge Arc Gauge** (`0–100`), 10-tile KPI grid (`Runs/Balls`, `SR`, `Dismissals`, `Average`, `Dot%`, `BPD`, `BPB`, `Boundary%`, `Fours`, `Sixes`), clickable **Multi-Format Duel Breakdown** table (`T20` / `ODI` / `TEST`), and the bowler's **Phase Danger Profile** (`Powerplay` / `Middle` / `Death` wickets, economy, and balls).
  3. **Bowling Styles (`Pace` vs `Spin`):** Prominent **Style Classification Coverage %** banner, side-by-side comparison bars for classified `Pace` vs `Spin` (`Strike Rate`, `Dot Ball %`, `Boundary %`, `BPD`), and a full 3-row breakdown table showing `Pace`, `Spin`, and `Unknown` (`unclassified`) transparently.
  4. **Match Situations:** **Phase Tempo** cards (`Powerplay`, `Middle`, `Death` / `Early`, `Middle`, `Late` for Tests), **Collapse vs Normal Entry** comparison cards with SR delta badge (or honest `Low sample (<12b)` badge when collapse balls are `< 12`), **Entry-Over Buckets** bars, and **Wickets-at-Entry Pressure Tiers** (`0–1`, `2–3`, `4+` wickets down).
- **Platform Navigation:**
  - Added **`Matchups`** (`Swords` icon) to both desktop & mobile navigation in `AppNavbar.tsx`.
  - Added **`Matchups Engine`** quick jump to `CommandPalette.tsx` (`⌘K` / `Ctrl+K`).
- **UI Hygiene:**
  - Zero vendor, database, SQL, model, or internal table names appear in any user-facing text or client JSON response.

---

## 2. Existing Features Preserved

All previously built routes, data pipelines, and UI systems remain intact and passed the full production build:
- `/` (Overview, Playable Hero, Run Rate Telemetry Chart, Analytics Showcase)
- `/lab` (Run Rates & Analytics Lab, Delivery Lab Panel)
- `/players` (Player Intelligence & Scouting Platform + Prompt 01A fixes)
- `/venues` (Pitch Reports)
- `/analysis` (Pacing & Teams)
- `/scout` (AI Scout)
- `/match/[id]` (Live/Detailed Match Telemetry)
- Global `AskAiDrawer` (`Cmd+J`/`Ctrl+J`), `CommandPalette` (`Cmd+K`/`Ctrl+K`), `LiveTelemetryBar`, bespoke ascending stumps-telemetry `CreaseLogo` & `icon.svg`, and Day/Night stadium photograph backdrops.

---

## 3. Database Changes

**None required.** Module 02 reuses existing read-only Supabase tables with zero schema mutations:
- `public.cricsheet_matches` (`655` matches)
- `public.cricsheet_matchups` (`25,928` batter × bowler × format rows)
- `public.player_bowling_styles` (`139` classified bowlers)
- `public.cricsheet_entry_points` (`13,584` batter entry-situation rows)
- `public.cricsheet_bowler_overs` (`20,017` bowler × format × over rows)

*(The server page `/matchups` runs two lightweight `head: true` count queries; all detailed views query via `/api/matchup-intelligence`.)*

---

## 4. Data Sources

All metrics derive from actual indexed ball-by-ball match records stored in Supabase (**655 matches**, not full global careers):
- **Actual Recorded Counts:** Runs, balls, dots, fours, sixes, dismissals, entry overs, wickets down at entry, `after_collapse` flag, and bowler over spells/wickets.
- **Calculated Metrics:** Average, Strike Rate, BPD, BPB, Dot %, Boundary %, Ball Share %, Style Coverage %, Economy, Dominance Score (`0–100`), Edge classification, and Sample Reliability tier.
- **Verified External Style Classifications:** Only the `139` bowlers with verified `pace` (`76`) or `spin` (`63`) classifications are tagged as `Pace` or `Spin`. The remaining `990` bowlers (`57.64%` of balls) are kept strictly as **`Unknown`**.
- **No Fabricated Data:** No pitch maps, ball-tracking line/length coordinates, ball speeds, or guessed bowling styles are generated.

---

## 5. Calculations

Implemented in `web/src/lib/matchupEngine.ts` (and dismissal hygiene aligned with Prompt 01A):

- **Average:** `runs / dismissals` (`—` when `dismissals = 0`)
- **Strike Rate (SR):** `(runs / balls) × 100`
- **Balls Per Dismissal (BPD):** `balls / dismissals` (`—` when `dismissals = 0`)
- **Balls Per Boundary (BPB):** `balls / (fours + sixes)` (`—` when `fours + sixes = 0`)
- **Dot Ball %:** `(dots / balls) × 100`
- **Boundary %:** `((fours + sixes) / balls) × 100`
- **Economy (Bowler Phase Profile):** `(runs × 6) / balls`
- **Dismissal Hygiene:** `NOT_OUT_KINDS = { "", "not out", "retired hurt", "retired not out" }`
- **Sample Reliability Tiers:**
  - `High`: `≥ 36 balls`
  - `Moderate`: `18–35 balls`
  - `Small`: `< 18 balls`
- **Format Par Baselines:**
  - `T20`: Par SR `135`, Par BPD `22`, Par Dot % `36%`
  - `ODI`: Par SR `92`, Par BPD `38`, Par Dot % `52%`
  - `TEST`: Par SR `55`, Par BPD `52`, Par Dot % `72%`
- **Dominance / Edge Score (`0–100`, where `50` = neutral):**
  - `srDelta = ((SR − parSR) / parSR) × 32`
  - `dotDelta = ((parDot − dotPct) / parDot) × 20`
  - `wicketPenalty = clamp(((BPD − parBPD) / parBPD) × 24, −32, +18)` if `dismissals > 0`, else `+12` if `balls ≥ 24`, else `0`
  - `dominanceScore = clamp(round(50 + srDelta + dotDelta + wicketPenalty), 0, 100)`
- **Edge Classification:**
  - `balls < 12` → `Low Sample` (`insufficient`)
  - `dominanceScore ≥ 60` → `Batter Edge`
  - `dominanceScore ≤ 40` → `Bowler Edge`
  - `41–59` → `Balanced`
- **Collapse SR Delta:** Shown only when both `collapse` and `normal` entries have `≥ 12 balls` (aligned between backend `buildMatchupSummary` and frontend card badge); smaller collapse samples display `Low sample (<12b)`.

---

## 6. AI Integration

- `POST /api/matchup-intelligence` calls the shared `callLlmFast()` helper (Gemini primary with OpenAI fallback and timeout protection).
- Grounded strictly in the supplied JSON context (`styleCoveragePct`, `styleSplits`, `topThreats`, `favorableTargets`, `collapse`, `normal`, and active `h2hDuel` when present).
- System prompt enforces:
  - No invented statistics or ball-tracking claims (no line/length/speed).
  - No mention of databases, SQL, APIs, vendors, or model names.
  - Explicit mention of small samples (`< 18 balls`) and unclassified style gaps.
  - Concise 3–4 sentence tactical briefing.
- Always returns `engine: "crease-ai"` and honest `aiStatus: "live" | "fallback"`.
- If the external AI service is unavailable, the UI shows the **`Structured Fallback`** badge and users still get full deterministic tactical findings and plans.

---

## 7. Incomplete Items

- **Live Vercel post-push smoke test:** Not yet executed because Module 02 changes are still local and have not been pushed to GitHub/Vercel.
- **External AI service outage on Vercel:** As noted during Prompt 01A, live Gemini requests on Vercel were previously failing (`HTTP 502` / fallback). Because the code has not been pushed yet, the `[Crease AI]` server logs confirming the exact HTTP error status/key issue still need to be checked on Vercel after push.
- **Unclassified Bowling Styles (`990 / 1,129` bowlers):** Left honestly as `Unknown` (`57.64%` of total indexed balls). No speculative classification was performed.
- **No AI response caching table for matchups yet:** Unlike `/api/player-intelligence`, `POST /api/matchup-intelligence` generates on-demand briefs without persistent Supabase caching.

---

## 8. Testing Performed

1. **TypeScript & Production Build:**
   - First `tsc --noEmit` caught 1 typing error in `MatchupIntelligenceHub.tsx` (`UsersIcon` wrapper vs Lucide `Target` icon component). Fixed immediately.
   - Re-ran `npx.cmd tsc --noEmit` → **`TSC_EXIT_CODE=0`**.
   - Ran `npm.cmd run build` → **`BUILD_EXIT_CODE=0`** (`/matchups` `14.5 kB`, `/api/matchup-intelligence` `144 B`, zero build errors).
2. **Live Database & Data Hygiene Audit (`exec_readonly_sql` + table head counts):**
   - `cricsheet_matches`: **`655`**
   - `cricsheet_matchups`: **`25,928`** (`0` rows with `balls <= 0`, `runs < 0`, `dots < 0`, or `dismissals < 0`)
   - `player_bowling_styles`: **`139`** (`76` pace = `95,475` balls / `23.25%`; `63` spin = `78,467` balls / `19.11%`; `990` unclassified = `236,692` balls / `57.64%`; total = `410,634` balls)
   - `cricsheet_entry_points`: **`13,584`** (`entry_bucket` values match UI sort order verbatim: T20 `1-3/4-10/11-15/16+`, ODI `1-10/11-25/26-40/41+`, TEST `1-20/21-50/51-80/81+`)
   - `cricsheet_bowler_overs`: **`20,017`**
   - **Row-cap truncation check:** Highest single-batter row count across all formats is `V Kohli` (`260` rows), safely below `.limit(500)`.
3. **Real-Record Reconciliation & Formula Cross-Check (`V Kohli`, ODI):**
   - `V Kohli` ODI style splits sum cleanly: `861 (pace) + 350 (spin) + 1,736 (unclassified) = 2,947 balls` (`41.1%` classified).
   - `V Kohli` ODI entry points sum cleanly: `2,938 (normal) + 9 (collapse) = 2,947 balls` (100% exact reconciliation with `cricsheet_matchups`).
   - Verified formula outputs:
     - vs `A Zampa`: `88r / 102b, 37d, 5×4, 0×6, 1w` → `Avg 88.0`, `SR 86.3`, `BPD 102.0`, `BPB 20.4`, `Dot 36.3%`, `Bnd 4.9%`, `Score 72` (`Batter Edge`).
     - vs `Pace`: `954r / 861b, 390d, 105×4, 22×6, 24w` → `Avg 39.8`, `SR 110.8`, `BPD 35.9`, `BPB 6.8`, `Dot 45.3%`, `Bnd 14.8%`, `Score 58` (`Balanced`).
     - vs `Spin`: `305r / 350b, 138d, 18×4, 5×6, 2w` → `Avg 152.5`, `SR 87.1`, `BPD 175.0`, `BPB 15.2`, `Dot 39.4%`, `Bnd 6.6%`, `Score 71` (`Batter Edge`).
4. **UI Leak Check:**
   - Scanned `MatchupIntelligenceHub.tsx` and `matchupEngine.ts` with PowerShell `Select-String` for vendor/DB/SQL/table names → **0 visible leaks** (only internal JS handler name `openAiWithPrompt`).

---

## 9. Known Issues & Limitations

- **Coverage Scope:** Stats reflect the indexed `655`-match dataset (`2015–2026`), not full international/domestic careers.
- **Unclassified Bowler Share:** `57.64%` of all matchup balls (`990` of `1,129` bowlers) currently lack verified pace/spin tags and remain `Unknown`.
- **Small-Sample Collapse Splits:** Some batters (e.g., `V Kohli` in ODI with `1` collapse inning / `9` balls) have very few collapse entries; the UI now flags those honestly as `Low sample (<12b)`.
- **Live AI Endpoint Status:** Until the API key/model issue flagged in Prompt 01A is resolved on Vercel, **`Generate AI Brief`** will gracefully display `Structured Fallback`.
- **No Matchup Build-Time Visual Browser Run:** Verified via TypeScript, production build, and live data/formula checks; visual layout, mobile scroll, and Day/Night contrast should be confirmed manually after pushing.

---

## 10. Files Changed

### Created
- `web/src/lib/matchupEngine.ts` — Pure matchup enrichment, Dominance/Edge Score formula, sample tiers, and deterministic tactical summary engine
- `web/src/app/api/matchup-intelligence/route.ts` — `GET` (`search`, `batter`, `h2h`) and `POST` (AI brief with graceful fallback) API route
- `web/src/components/MatchupIntelligenceHub.tsx` — Full 4-tab search-first Matchup Intelligence UI with dual URL/`localStorage` persistence
- `web/src/app/matchups/page.tsx` — Server wrapper page with `<Suspense>` boundary and live pair/match counts
- `Implementation_Summaries/Prompt_02_Matchup_Intelligence_Summary.md` — This standalone summary

### Modified
- `web/src/components/AppNavbar.tsx` — Added `Matchups` link (`Swords` icon) to desktop & mobile navigation
- `web/src/components/CommandPalette.tsx` — Added `Matchups Engine` jump item and `Swords` icon
- `setup_steps.txt` — Added Step 50

---

## Manual Testing Checklist (No Coding Required)

After pushing to GitHub and waiting for Vercel to finish deploying:

1. **Open `/matchups`:** Click **Matchups** in the top navigation bar. Confirm the search-first page loads cleanly with the Midnight Indigo & Electric Cyan theme and your Day/Night stadium backdrop.
2. **Test Command Palette:** Press `Ctrl+K` (or `⌘K`), type `Matchups`, and confirm you can jump directly to `/matchups`.
3. **Search a Batter:** Type `Kohli` in **Batter Search**, pick `V Kohli`, and switch Format to **ODI**. Verify you see `2,947` indexed balls faced, `41.1%` style coverage, Key Matchup Findings, and a Tactical Plan.
4. **Check Individual Bowlers Tab:**
   - Filter **Style** to `Spin`, set **Min Balls** to `12+`, and sort by **Balls** and **Edge Score**.
   - Confirm `A Zampa` appears with `102` balls, `88` runs, `1` out, `86.3` SR, and Edge Score `72`.
5. **Launch Head-to-Head Duel:** Click the `A Zampa` row. Confirm it switches to **Head-to-Head Duel**, displays the SVG Dominance Edge Gauge (`72 / 100`), KPI tiles, Multi-Format table, and `A Zampa`'s Phase Danger Profile.
6. **Check Bowling Styles Tab:** Click **Bowling Styles**. Confirm the coverage banner reads `41.1% classified`, `Pace` vs `Spin` bars compare cleanly, and the table explicitly includes **`Unknown`** (`1,736` balls).
7. **Check Match Situations Tab:** Click **Match Situations**. Verify Phase Tempo bars (`Powerplay`, `Middle`, `Death`), **Collapse vs Normal Entry** (confirm `Low sample (<12b)` appears for `V Kohli` ODI collapse with `9` balls), Entry-Over Buckets, and Wickets-at-Entry Pressure Tiers.
8. **Test Persistence & Refresh:** Refresh the browser page (`F5`). Confirm `V Kohli`, `A Zampa`, `ODI`, and your active tab remain selected.
9. **Test AI Brief & Ask AI Drawer:**
   - Click **Generate AI Brief** — confirm it shows either `Live AI` with a 3–4 sentence brief or an honest `Structured Fallback` notice (no crash or blank error).
   - Click **Ask AI** — confirm the slide-over drawer opens pre-filled with a matchup question.
10. **Check Day/Night Modes & Mobile:** Toggle Day and Night mode and resize the browser window narrow (phone width) to verify tables scroll horizontally cleanly and text stays legible.

---

## Post-Audit Fixes Addendum (2026-12-31)

Following the Independent Analytical Integrity Audit (full report in `Prompt_02_Audit_Report.md`), all P1/P2 defects and Dominance Score cliff issues were resolved and re-verified:

- **Test bowling overs cap removed (`sync_cricsheet_deliveries.py`, `api/deliveries/route.ts`, `api/matchup-intelligence/route.ts`):** Backfilled all `655` existing matches; `cricsheet_bowler_overs` grew from `20,017` → **`28,845`** rows (`TEST`: `253,500` balls, `4,449` wickets, `max_ov = 210` — **exact parity** with `player_innings` and `matchups`).
- **Stale `retired not out` cleared:** Re-synced the `16` matches containing `retired hurt` / `retired not out`; `Mohammed Shami` (`TEST`) now matches **`49 == 49`** across tables, and non-dismissal retirements no longer inflate `wickets_at_entry` or `after_collapse`.
- **`non_boundary` all-run fours/sixes excluded** in delivery tables (`ODI 6479/1432`, `T20 10276/4923`, `TEST 15285/1386`).
- **Dominance Score zero-dismissal ramp smoothed** (`0 → +12` over `0 → 36` balls instead of jumping `+12` at ball `24`).
- **AI Brief context fixed** (`h2hDuel` only sent when formats match; `phases`, `entryBuckets`, and `wicketsAtEntry` added).
- **Tab 3 `Low sample (<18b)` pill**, widened `mode=search` limit (`120 → 500`), and `console.error` logging for Gemini timeouts/OpenAI failures added.
- **Re-verified:** `PY_COMPILE_EXIT=0`, `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0`. Status upgraded to **READY FOR DEPLOYMENT** (pending Git push & Vercel check).
