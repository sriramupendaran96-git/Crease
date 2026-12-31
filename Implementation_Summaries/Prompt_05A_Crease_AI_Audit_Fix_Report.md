# Crease Analytics — Prompt 05A: Crease AI Independent Integrity Audit & Fix Report

**Date:** 2026-12-31  
**Module:** Module 05 — Crease AI Conversational Cricket Intelligence  
**Files Audited & Updated:**
- `web/src/lib/creaseAiEngine.ts`
- `web/src/app/api/crease-ai/route.ts`
- `web/src/components/AskAiDrawer.tsx`
- `web/scripts/test-crease-ai.mjs`

**Status Boundaries Respected:** No database writes, no schema changes/migrations, no new paid/external APIs, no GitHub push, no Vercel deployment performed. Modules 01–04 source files untouched.

---

## A. Executive Summary

An independent, live-database and code-level integrity audit of Module 05 (`POST /api/crease-ai`, `creaseAiEngine.ts`, `AskAiDrawer.tsx`) reproduced **1 confirmed P0 silent numerical truncation bug**, **11 confirmed P1/P2 routing, context-memory, multi-intent, and hardening defects**, and **1 UI tab-sync defect**. All confirmed defects were fixed cleanly with targeted edits (zero rebuilds) and covered by **14 new regression tests** (total **37/37 passing**).

Critically, live schema inspection during verification also caught that `cricsheet_bowler_overs` is pre-aggregated by `(bowler, format, over_number)` with unique `id` (no `match_id` column) — pagination was aligned to `.order("id", { ascending: true })` and verified against direct SQL aggregation with **`EXACT_MATCH=True`** across all `1,534` T20 rows and `1,108` ODI rows.

---

## B. Audit Results by Area (A–J)

| Area | Scope | Result | Key Notes |
|---|---|---|---|
| **A. Numerical Accuracy** | Live Supabase vs `route.ts` | **FIXED (P0)** | `death_bowling_leaderboard` previously capped at `.limit(1000)` — silently dropping **534 T20 rows (34.8%)** and **108 ODI rows (9.7%)**, corrupting 3 of the T20 top 5 and dropping `#2 S Lamichhane` in ODI. Now paginated via `fetchAllRows()` with `.order("id")` (`EXACT_MATCH=True`). |
| **B. Intent Detection & Multi-Intent Routing** | 14 categories + edge prompts | **FIXED (P1)** | Fixed `"Compare Chennai and Mumbai as T20 venues"` (`venue_compare`), `"Show Kohli vs Zampa in ODI"` (direct H2H `cricsheet_matchups` duel), `"kohli at wankhede"`, `"how does bumrah bowl in death overs?"` (bowling + death-over facts), `"Who is the best death bowler for India in T20?"` (`death_bowling_leaderboard` with team-scope note), possessive `"Kohli's"`, and `"Show Kohli's performance against spin at Chennai"` (combined venue + format-wide style split + caveat). |
| **C. Conversation Memory & Overrides** | Multi-turn context chain | **FIXED (P1)** | Fixed `"Chennai"` leaking into `playerHints` on Turn 2 (`"What about their Chennai record?"`), which wiped out `["V Kohli", "Babar Azam"]`! Added full 2-player support to `player_venue`. Fixed `"Restrict that to IPL"` leaking `"Restrict"` as a player name (now follow-up preserving players + adding honest league-filter note). Verified `"What about Rohit?"` replaces prior 2-player list cleanly. |
| **D. Data Completeness & Query Limits** | Row caps, pagination, duplicates | **PASS / FIXED** | `cricsheet_bowler_overs` T20 `1,534` rows (0 dupes) & ODI `1,108` rows (0 dupes) now fully paginated. `venue_ranking` switched to `fetchAllRows()` ordered by `match_id` (`T20=360`, `ODI=140`, `TEST=115`). `cricsheet_matchups` max `123` rows per batter/format (safe `<400`). `venue_report` chunked 20 matches per query (`<1,000`). `team_performance` explicitly notes scope difference between last `N` matches and all-time indexed `team_phase_shift_metrics` innings. |
| **E. Verified Facts, AI Interpretation & Hallucination Control** | Unsupported guards & honesty | **FIXED (P1)** | Expanded unsupported guard for `"average bowling speed"` phrasing and prompt/SQL injection text. `aiStatus` honestly reports `"live" \| "fallback" \| "deterministic"`. Never fabricates handedness, ball-tracking, dew/soil, win probabilities, or partnerships. |
| **F. Security & API Robustness** | Injection, context bounds, leak scan | **FIXED (P1)** | Zero raw SQL execution from user input. Added `sanitizeFilterToken()` before `.ilike()`. Added strict max-length bounds, `matchId` regex validation, and `lastCategory` allowlist inside `sanitizeContext()`. Expanded `parseLlmInterpretation()` blocklist to catch `gpt-*`, `claude`, `anthropic`, `api_key`, `system prompt`, `password`, `secret`, `postgres`, `cricsheet_*`, view names, and `llm`. Verified `exec_readonly_sql` blocks `information_schema` (`P0001`). Zero leaks in `AskAiDrawer.tsx`, `creaseAiEngine.ts`, or `route.ts` output strings. |
| **G. UI & UX (`AskAiDrawer.tsx`)** | Tab sync, rendering, retries | **FIXED (P2)** | Fixed `pendingAiPrompt` `useEffect` calling `runQuery(q, "crease-ai")` without calling `setChatMode("crease-ai")`, which previously left `Quick Scout` or `Deep Query` visually highlighted while running `Crease AI`. Verified zero vendor/DB strings in UI JSX. |
| **H. Modules 01–04 Regression** | Routes & files | **PASS** | `git status` confirms zero modifications to Modules 01–04 files; all routes compiled cleanly in `next build` (`/players`, `/matchups`, `/venues`, `/matches`, `/match/[id]`, `/api/*`). |
| **I. Automated Testing** | `web/scripts/test-crease-ai.mjs` | **PASS** | Expanded from `23` to **`37 / 37`** passing unit & regression tests (`TEST_EXIT=0`). |
| **J. Performance & Code Quality** | `tsc`, `next build`, helpers | **PASS** | Extracted reusable `fetchAllRows`, `fetchPlayerVenueStats`, `fetchDirectH2H`, and `fetchVenueSummary` helpers; `TSC_EXIT=0`, `BUILD_EXIT=0` (`/api/crease-ai` `151 B`). |

---

## C. Confirmed Defect Details (Before → After)

### 1. P0 — `death_bowling_leaderboard` Silent `.limit(1000)` Truncation
- **File:** `web/src/app/api/crease-ai/route.ts`
- **Before:** `.limit(1000)` without `.order()` dropped **534 T20 rows** and **108 ODI rows**:
  - T20 truncated top 5: `SP Narine (4.22)`, `JA Richardson (6.32)`, `GC Viljoen (6.56)`, `Shadab Khan (6.83)`, `A Nortje (6.97)` — **missing #2, #3, #4!**
  - ODI truncated top 5: `KIC Asalanka (2.29)`, `Shakib Al Hasan (4.33)`, `RA Jadeja (4.64)`, `MA Starc (5.0)`, `MA Wood (5.17)` — **missing #2 `S Lamichhane`!**
- **After:** Paginated via `fetchAllRows()` ordered by unique `id`:
  - T20 (`1,534` rows, `EXACT_MATCH=True`): **`SP Narine (4.22)`**, **`N Mlaba (5.71)`**, **`P Vastrakar (6.14)`**, **`DJ Hawoe (6.25)`**, **`JA Richardson (6.32)`**, **`S Asha (6.50)`**
  - ODI (`1,108` rows, `EXACT_MATCH=True`): **`KIC Asalanka (2.29)`**, **`S Lamichhane (4.04)`**, **`Shakib Al Hasan (4.33)`**, **`RA Jadeja (4.64)`**, **`MA Starc (5.00)`**, **`MA Wood (5.17)`**

### 2. P1 — Venue Keyword Leak & Multi-Turn Context Corruption
- **File:** `web/src/lib/creaseAiEngine.ts`, `web/src/app/api/crease-ai/route.ts`
- **Before:** `"Compare Kohli and Babar in T20"` → `"What about their Chennai record?"` extracted `players=["Chennai"]`, wiping out both players from context! Also `player_venue` only queried `playerHints[0]`.
- **After:** All matched venue surface tokens (`"chennai"`, `"chepauk"`, `"mumbai"`, etc.) are excluded from player extraction, and `player_venue` supports **1 or 2 players** side-by-side (plus keeps both players + venue in `nextContext`).

### 3. P1 — Multi-Intent, City Ambiguity, H2H, Bowling Profile & Follow-Up Gaps
- Added `"mumbai"`, `"sydney"`, `"melbourne"`, `"kolkata"` to `KNOWN_VENUE_KEYWORDS`; generalized `resolveVenue()` to search `venue` and `city` and trigger clarification on multi-ground cities/generic terms (`oval`, `mumbai`, `melbourne`, `sydney`, `kolkata`).
- Added `venue_compare` route (`"Compare Chennai and Mumbai as T20 venues"`).
- Added `fetchDirectH2H()` for `"Show Kohli vs Zampa in ODI"` (live verified: `88r / 102b, 1w, 37 dots, 5×4, 0×6`).
- Added bowling & death-over facts in `player_profile` when `isBowlingQuery` or `phase === "death"` (live verified: `JJ Bumrah` T20 death `193b, 242r, 14w, 7.52 econ`; all-phase `613b, 730r, 35w, 7.15 econ`).
- Added `leagueHint` preservation & honest caveat for `"Restrict that to IPL"`.
- Added explicit `team_performance` sample-scope caveat (India last 10 T20 matches vs `121` all-time indexed innings in `team_phase_shift_metrics`).
- Added combined venue + format-wide Pace/Spin lookup + caveat for `"Show Kohli's performance against spin at Chennai"`.
- Stripped possessive `'s` per token (`"Kohli's"` → `"Kohli"`) and added lowercase leading-name regex (`"kohli at wankhede"`).

### 4. P1 — Unsupported Guard, Context Sanitizer & Leak Blocklist Hardening
- Caught `"average bowling speed"` and prompt/SQL-injection strings cleanly as `unsupported` (no longer extracted as fake player names like `["SELECT", "DROP TABLE"]`).
- Added max lengths (`80/120/40`), `matchId` regex validation, and `lastCategory` allowlist in `sanitizeContext()`.
- Expanded `parseLlmInterpretation()` blocklist to strip model IDs, keys, prompts, credentials, and internal table/view names.
- Added `sanitizeFilterToken()` before `.ilike()` calls in `resolvePlayer` and `resolveVenue`.

### 5. P2 — `AskAiDrawer.tsx` Active Tab Sync
- Added `setChatMode("crease-ai");` in the `pendingAiPrompt` effect so the active tab visually matches the executed engine.

---

## D. Automated & Manual Verification Results

| Check | Result |
|---|---|
| `node scripts/test-crease-ai.mjs` | **PASS** — `37 / 37` tests (`TEST_EXIT=0`) |
| `npx.cmd tsc --noEmit` | **PASS** — `0` errors (`TSC_EXIT=0`) |
| `npm.cmd run build` (Next.js 15.5.31) | **PASS** — `BUILD_EXIT=0` (`/api/crease-ai` `151 B`) |
| Live Supabase paginated parity (`T20` & `ODI` death overs) | **PASS** — `EXACT_MATCH=True` (`1,534` T20 / `1,108` ODI rows, `0` dupes) |
| `exec_readonly_sql` protected schema guard | **PASS** — `information_schema` rejected (`P0001`) |
| Internal vendor/DB/model leak scan (`AskAiDrawer.tsx`, `creaseAiEngine.ts`, `route.ts`) | **PASS** — `0` client/UI leaks |
| Live browser smoke test & Vercel live Gemini key check | **NOT RUN LOCALLY** — verify after pushing to GitHub/Vercel |

---

## E. Files Changed in Prompt 05A

- `web/src/lib/creaseAiEngine.ts` (intent routing, venue-token exclusion, city keywords, possessive stripping, H2H/bowling/league flags, `sanitizeContext` bounds, `parseLlmInterpretation` blocklist, prompt-injection/speed guards)
- `web/src/app/api/crease-ai/route.ts` (`fetchAllRows` pagination ordered by `id`/`match_id`, `sanitizeFilterToken`, generalized `resolveVenue` w/ `city`, `fetchDirectH2H`, multi-player `player_venue`, `venue_compare`, bowling/death-over `player_profile`, team sample-scope caveat, league caveat)
- `web/src/components/AskAiDrawer.tsx` (`setChatMode("crease-ai")` on `pendingAiPrompt`)
- `web/scripts/test-crease-ai.mjs` (`23 → 37` regression tests)
- `Implementation_Summaries/Prompt_05A_Crease_AI_Audit_Fix_Report.md` (this report)
- `setup_steps.txt` (Step 57)

---

## F. Known Data Limitations (Honest Boundaries)

- `player_bowling_styles`: `139 / 1,129` bowlers classified (`76` pace, `63` spin; `990` unclassified / `57.64%` of matchup balls remain `Unknown`).
- No ball-tracking coordinates, speed, handedness/sub-styles, live dew/soil/grass, partnerships, or predictive win probabilities are fabricated.
- League-only filtering (e.g., IPL-only subset inside Crease AI chat) and team-filtered death-over economy leaderboards currently surface format-wide indexed figures with explicit caveats.
- `cricsheet_player_innings` still holds minor pre-existing all-run 4/6 variance outside the 16 retirement matches re-synced during the Prompt 02 audit (will align on next full `sync_cricsheet.py` sync).
- Previously observed Vercel Gemini API `HTTP 502`/fallback behavior must be re-checked in Vercel function logs after deployment.

---

## G. Remaining Risks / Post-Deploy Smoke Test Checklist

After pushing to GitHub and waiting for Vercel to redeploy, manually test these 6 prompts in the live `Ask AI` drawer:
1. `Which bowlers have the best death-over economy in T20?` → verify `N Mlaba`, `P Vastrakar`, `DJ Hawoe` appear behind `SP Narine`.
2. `Compare Virat Kohli and Babar Azam in T20` → follow up `What about their Chennai record?` → follow up `Now compare their performance against spin` → verify context keeps both players.
3. `Show Kohli vs Zampa in ODI` → verify direct H2H card (`88r / 102b, 1 dismissal`).
4. `Compare Chennai and Mumbai as T20 venues` → verify `"Mumbai"` ambiguity clarification pills appear.
5. `how does bumrah bowl in death overs?` → verify `7.52 RPO`, `14w`, `193b`.
6. Check Vercel logs for `[Crease AI]` to confirm whether live Gemini interpretation is active (`Live AI`) or falling back cleanly (`Structured Fallback · Verified Facts Only`).

---

## H. Final Deployment Verdict

**`READY AFTER MANUAL SMOKE TEST`**

All confirmed code, numerical-truncation, routing, context-memory, security, and UI-sync defects are fixed and verified locally with `37/37` unit tests, `tsc --noEmit`, `next build`, live paginated Supabase parity checks, and zero-leak scans. Live browser drawer interaction and Vercel live LLM behavior remain to be smoke-tested immediately after pushing to GitHub.

---

## I. Git Push Command (Ready for Owner Review — NOT Executed)

```powershell
cd D:\Crease
git add web/src/lib/creaseAiEngine.ts web/src/app/api/crease-ai/route.ts web/src/components/AskAiDrawer.tsx web/scripts/test-crease-ai.mjs Implementation_Summaries/Prompt_05_Crease_AI_Summary.md Implementation_Summaries/Prompt_05A_Crease_AI_Audit_Fix_Report.md setup_steps.txt
git commit -m "Module 05 Crease AI + Prompt 05A audit fixes (pagination, routing, H2H, security)"
git push
```
