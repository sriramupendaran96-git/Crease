# Crease Analytics — Module 02 Independent Analytical Integrity Audit & Fix Report

- **Module:** Module 02 — Matchup Intelligence Engine (`/matchups`)
- **Date:** 2026-12-31
- **Original Audit Recommendation:** `READY AFTER FIXES`
- **Post-Fix Status:** **`READY FOR DEPLOYMENT`** (after pushing local commits to GitHub/Vercel)
- **Build Verification:** `PY_COMPILE_EXIT=0`, `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` (Next.js 15.5.31)

---

## 1. Executive Assessment

The initial read-only audit confirmed that the core batter-versus-bowler matchup ledger reconciled cleanly across formats (`410,634` balls faced), with clean style separation, zero-division safety, and zero regressions. However, it surfaced **two critical defects** (Test bowling overs truncated at over 50; stale `retired not out` dismissal in live Supabase) plus **five moderate/minor statistical, AI-context, and UX defects**.

All confirmed defects and the Dominance Score step-function cliff have now been **fixed, backfilled into Supabase (`655` matches preserved, zero new matches added), re-verified with live SQL parity queries, and rebuilt cleanly**.

---

## 2. Findings & Post-Fix Resolution Summary

| ID | Category | Finding | Severity | Status |
|---|---|---|---|---|
| **2.1** | `Confirmed defect` | **Test bowling overs truncated at over 50** in `sync_cricsheet_deliveries.py` (`144,591` of `253,500` balls; `2,434` of `4,449` wickets; `Late 66+` always `0`). Also capped in `api/deliveries/route.ts` and `hi: 99` / `.limit(150)` in `api/matchup-intelligence/route.ts`. | **Critical (P1)** | **FIXED & BACKFILLED** — `TEST` `cricsheet_bowler_overs` now has **`253,500` balls, `4,449` wickets, `max_ov = 210` (`15,690` rows)**. |
| **2.2** | `Confirmed defect` | **Stale `retired not out` dismissal** for `Mohammed Shami` (`tests:1223869`) remained in live `cricsheet_matchups` and `cricsheet_player_innings` (`50` vs `49`). | **High (P2)** | **FIXED & RE-VERIFIED** — Re-ran delivery backfill + targeted refresh of 16 retirement matches. `Mohammed Shami` now shows **`mu_outs = 49 == ep_outs = 49`**. |
| **3.1** | `Confirmed defect` | **`retired hurt` / `retired not out`** (`17` events) incremented `total_wkts` and `recent_wkt_balls` (`after_collapse`) in `sync_cricsheet_deliveries.py` and `phase_stats["wickets"]` in `sync_cricsheet.py`. | **Medium (P2)** | **FIXED & BACKFILLED** — Excluded via `NON_DISMISSAL_RETIREMENTS`. |
| **3.2** | `Confirmed defect` | **`mode=search` row cap (`limit(120)`)** in `api/matchup-intelligence/route.ts` could under-count balls or drop low-volume players for common surnames. | **Low (P3)** | **FIXED** — Widened to `.limit(500)`. |
| **3.3** | `Confirmed defect` | **All-run fours and sixes** (`runs.non_boundary`) were previously counted as boundaries (`56` fours and `3` sixes across the dataset). | **Low (P3)** | **FIXED IN DELIVERY TABLES** — `cricsheet_matchups` & `cricsheet_entry_points` updated (`ODI 6479/1432`, `T20 10276/4923`, `TEST 15285/1386`). Remaining `cricsheet_player_innings` rows not in the 16 retirement matches will align on the next full `sync_cricsheet.py` sync. |
| **3.4** | `Design limitation` | Batter `entry_over` and `wickets_at_entry` are recorded on the **first ball faced**, not arrival at the non-striker's end. | Info | Documented honestly (no change). |
| **4.1** | `Design limitation` | **Dominance Score `+12` zero-dismissal cliff at ball 24** (`ODI 48.7 -> 62.2`, `T20 52.9 -> 64.0`, `TEST 52.0 -> 61.5`). | **Medium (P3)** | **FIXED (SMOOTHED)** — Replaced step cliff with linear ramp `Math.min(12, Math.max(0, (balls / 36) * 12))`. Post-fix averages: `ODI 54.0 → 59.6 → 62.3`, `T20 57.8 → 61.1 → 63.6`, `TEST 57.4 → 60.1 → 61.0`. |
| **4.2** | `Design limitation` | Hardcoded format par baselines (`ODI 92 / 38 / 52%`, `T20 135 / 22 / 36%`, `TEST 55 / 52 / 72%`) drift slightly from live dataset means (`ODI 88.2 / 36.6 / 52.5%`, `T20 137.6 / 18.9 / 37.4%`, `TEST 51.6 / 57.3 / 73.8%`). | Info | Retained intentionally for stability; documented transparently. |
| **4.3** | `Design limitation` | No empirical-Bayes shrinkage in `dominanceScore` / `nemesis` / `favorable` (`>=12b` rows compete un-shrunk). | Info | Documented; `Low/Mod/High` sample dots remain visible. |
| **4.4** | `Potential risk` | Tab 3 Pace vs Spin comparison bars rendered without a warning when either style had `< 18` balls. | **Low (P3)** | **FIXED** — Added `Low sample (<18b)` amber pill on Tab 3 comparison cards when `pace.balls < 18 || spin.balls < 18`. |
| **4.5** | `Design limitation` | `990 / 1,129` bowlers (`57.64%` of matchup balls) remain unclassified (`Unknown`). | Info | Preserved honestly; never guessed. |
| **5.1** | `Confirmed defect` | **Cross-format `h2hDuel` mismatch** in `MatchupIntelligenceHub.tsx` `generateAiBrief()` (could send `format: "T20"` alongside a `TEST` duel row). Also missing `phases`, `entryBuckets`, and `wicketsAtEntry` in AI context. | **Medium (P2)** | **FIXED** — Now sends `h2hDuel` (and `bowler`) only when `h2h.selected.format === data.effectiveFormat`, and includes `phases`, `entryBuckets`, and `wicketsAtEntry`. |
| **5.2** | `Confirmed defect` | `sqlSafety.ts` `callLlmFast()` did not `console.error` Gemini timeouts or OpenAI failures. | **Low (P3)** | **FIXED** — Added `console.error("[Crease AI] ...")` for both Gemini timeouts and OpenAI errors. |
| **5.3** | `Potential risk` | `POST /api/matchup-intelligence` trusts client-supplied `context` JSON without server-side re-querying. | Info | Low-risk read-only analytical text; documented for future hardening. |
| **6.1** | `Potential risk` | `AppNavbar.tsx` desktop tab bar now holds 7 items inside `lg:flex` (`1024px–1180px` tight fit). | Low | Check visually on a narrow laptop viewport after push. |

---

## 3. Post-Fix Live Database Reconciliation

Verified via read-only `exec_readonly_sql` queries after backfill (`655` matches preserved):

| Format | `cricsheet_matchups` (Balls / Outs) | `cricsheet_entry_points` (Balls) | `cricsheet_bowler_overs` (Balls / Wkts / Max Ov) | `cricsheet_player_innings` (Bat Balls / Bowl Balls / Bowl Wkts) | Parity |
|---|---|---|---|---|---|
| **ODI** | `74,545` / `2,038` | `74,545` | `74,392` / `2,038` / `50` | `74,545` / `74,392` / `2,038` | **EXACT** |
| **T20** | `81,268` / `4,310` | `81,268` | `80,942` / `4,310` / `20` | `81,268` / `80,942` / `4,310` | **EXACT** |
| **TEST** | `254,821` / `4,449` | `254,821` | `253,500` / `4,449` / **`210`** | `254,821` / `253,500` / `4,449` | **EXACT** |

- **Total rows in `cricsheet_bowler_overs`:** `20,017` → **`28,845`** (`+8,828` previously dropped Test bowler-over rows restored).
- **`Mohammed Shami` (`TEST`):** `mu_outs = 49` == `ep_outs = 49`.
- **Total `cricsheet_matches`:** **`655`** (unchanged).
- **Anomaly checks:** `0` invalid/negative rows in `cricsheet_matchups` and `cricsheet_bowler_overs`.

---

## 4. Files Modified During Audit Fixes

- `sync_cricsheet_deliveries.py` — Removed Test 50-over cap, added `NON_DISMISSAL_RETIREMENTS` guard, checked `runs.non_boundary`.
- `sync_cricsheet.py` — Excluded `retired hurt` / `retired not out` from `total_wkts` & `phase_stats["wickets"]`, checked `runs.non_boundary`.
- `web/src/lib/matchupEngine.ts` — Smoothed zero-dismissal `wicketPenalty` linear ramp (`0 → +12` over `0 → 36` balls).
- `web/src/app/api/matchup-intelligence/route.ts` — Widened `search` limit (`120 → 500`), `bowlerOvers` limit (`150 → 350`), and Test `Late (66+)` ceiling (`99 → 999`).
- `web/src/app/api/deliveries/route.ts` — Removed Test `maxOver = 50` cap in `mode=heatmap`.
- `web/src/lib/sqlSafety.ts` — Added `console.error` logging for Gemini timeouts & OpenAI failures.
- `web/src/components/MatchupIntelligenceHub.tsx` — Fixed cross-format `h2hDuel` AI payload mismatch, added situation fields to AI context, added `Low sample (<18b)` pill on Tab 3 Pace vs Spin bars.
- `Prompt_02_Audit_Report.md` — This full audit & fix report (workspace root).
- `Implementation_Summaries/Prompt_02_Matchup_Intelligence_Summary.md` — Updated with post-audit fixes addendum.
- `setup_steps.txt` — Added Step 51.

---

## 5. Final Recommendation

### **READY FOR DEPLOYMENT**

All P1 and P2 confirmed defects are resolved and verified against live Supabase data, with zero TypeScript or Next.js build errors. Remaining items are minor documented limitations (`Unknown` bowling styles `57.64%`, live Vercel AI key diagnostics via `[Crease AI]` logs, and `1024px` navbar visual check after push).
