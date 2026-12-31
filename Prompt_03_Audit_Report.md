# Crease Analytics — Module 03 Independent Venue Intelligence Audit & Fix Report

- **Module:** Module 03 — Venue & Pitch Intelligence Engine (`/venues`, `/api/venue-intelligence`)
- **Date:** 2026-12-31
- **Original Audit Recommendation:** `READY AFTER FIXES`
- **Post-Fix Status:** **`READY FOR DEPLOYMENT`** (pending Git push & Vercel check)
- **Build Verification:** `TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0` (Next.js 15.5.31)
- **External API Rate Limit Impact:** **ZERO** (no Sportmonks or CricketData calls added; reads only existing cached `194`-row Supabase view and existing indexed tables)

---

## 1. Executive Summary

The independent read-only audit verified that toss/outcome denominators, super-over exclusions, bowling style transparency, and server-side AI re-querying were implemented accurately. It uncovered **3 high/critical defects**, **1 medium defect**, and **1 minor labeling defect** — all of which are now **fixed, live-data verified, and passing a clean production build**.

---

## 2. Findings & Post-Fix Resolution Summary

| ID | Category | Finding | Severity | Status |
|---|---|---|---|---|
| **3.1** | `Confirmed defect` | `venue_bias_index` queried with `.limit(50)` in BOTH `GET` and `POST` of `/api/venue-intelligence`, returning **only `ODI` rows** (`54` ODI rows precede `T20` and `TEST`), making `venueBiasIndex = null` for every `T20` and `TEST` venue inside the detail view and AI brief. | **Critical (P1)** | **FIXED** — Raised both `GET` (line 125) and `POST` (line 223) queries to `.limit(250)`. Confirmed all `194` rows & all `3` global pars returned (`ODI: 478.69`, `T20: 322.18`, `TEST: 997.99`). |
| **5.1** | `Confirmed defect` | Tab 2 Batting `Strike Rate` and `Dot Ball %` (and the AI prompt) used `phase_pacing` **total team runs (including extras)** divided by legal balls — inflating SR by **`+3.1` to `+7.9`** points (`ODI 93.0 vs 88.2`, `T20 145.5 vs 137.6`, `TEST 54.7 vs 51.6`). | **High (P1)** | **FIXED** — Switched Batting `strikeRate` and `dotPct` in `venueEngine.ts` to **true batter totals (`bat_runs`, `bat_balls`, `bat_dots`)** from `cricsheet_player_innings` (chunked at `20` matches `< 1,000` rows). Verified `Dubai T20` = **`116.9` SR / `42.2%` dot %**. |
| **6.1** | `Confirmed defect` | `isDlsOrAdjusted()` only caught Team 2 DLS wins (`inn2Won && inn2Runs <= inn1Runs`), **missing Team 1 DLS/rain-adjusted wins** where official run margin ≠ `inn1 − inn2` (e.g. `t20s:1429396`, `bbl:1493279`, `t20s:1565448`, `odis:1490436`, `odis:1490413`, `odis:1389389`, `odis:1382166`). | **High (P1)** | **FIXED** — Extended `isDlsOrAdjusted()` to detect Team 1 run-margin mismatches (`won by (\d+) run` where `statedMargin !== inn1Runs - inn2Runs`). |
| **1.1** | `Confirmed defect` | Incomplete `1`-innings `no result` matches (`1` ODI, `7` T20s, `1` TEST) polluted `avgInningsRuns`, `avgFirstInnings`, `avgWicketsLost`, `highScoringPct`, `lowScoringPct`, and `scoreDistribution`; abandoned drawn Test innings (`< 10` wkts) and heavily shortened limited-overs innings (`< 15` ov T20 / `< 40` ov ODI) polluted `lowestInnings`. | **Medium (P2)** | **FIXED** — Added `isAbandonedNoResult` and `isShortenedInnings()` guards in `venueEngine.ts`. |
| **5.2** | `Confirmed defect` | Tab 2 trend chart heading read *"Scoring Trends Across Seasons"* while grouping by calendar year (`match_date.slice(0, 4)`). | **Low (P3)** | **FIXED** — Relabeled honestly to **"Scoring Trends by Year"** in `VenueIntelligenceHub.tsx`. |
| **1.2** | `Design limitation` | `TEST` `avgInningsRuns` and `venue_bias_index` (`997.99`) pool 1st–4th innings across 2-, 3-, and 4-innings Tests. | Info | Documented honestly (no change). |
| **4.1** | `Design limitation` | `990 / 1,129` bowlers remain unclassified (`Unknown`); per-bowler boundary-concession counts are not stored in individual bowling rows. | Info | Preserved honestly with transparent UI labels/notes. |

---

## 3. Verified Areas (`No issue found`)

- Single-count toss/outcome accounting (`0` invalid winners; ties/draws/no-results properly excluded from decided denominators).
- Super-over exclusion (`inning <= 2` excludes all `3` live T20 tied super-over matches).
- Wickets remaining in won chases bounded cleanly (`0..10`).
- Won vs lost chase phase run rates exclude unplayed phases (`balls === 0`).
- `POST /api/venue-intelligence` re-queries verified Supabase rows server-side (never trusts client-supplied JSON) with strict non-hallucination prompt rules.
- `Dubai` total `player_innings` rows across all `30` matches = `869` (`< 1,000`), and `20`-match chunking guarantees zero truncation even for the largest venues.

---

## 4. Files Modified During Audit Fixes

- `web/src/app/api/venue-intelligence/route.ts` — Raised both `GET` & `POST` `venue_bias_index` queries to `.limit(250)`; fetched `bat_runs`, `bat_balls`, `bat_dots` cleanly in `20`-match chunks.
- `web/src/lib/venueEngine.ts` — Switched batting `strikeRate` and `dotPct` to true batter stats; added Team 1 DLS run-margin detection in `isDlsOrAdjusted()`; added `isAbandonedNoResult` & `isShortenedInnings()` guards.
- `web/src/components/VenueIntelligenceHub.tsx` — Relabeled Tab 2 chart heading to **"Scoring Trends by Year"**.
- `Prompt_03_Audit_Report.md` — This full audit & fix report (workspace root).
- `Implementation_Summaries/Prompt_03_Venue_Intelligence_Summary.md` — Added post-audit fixes addendum.
- `setup_steps.txt` — Added Step 53.

---

## 5. Final Recommendation

### **READY FOR DEPLOYMENT**

All P1, P2, and P3 defects are resolved, live-verified, and compiled cleanly (`TSC_EXIT_CODE=0`, `BUILD_EXIT_CODE=0`). Push to GitHub to deploy live to Vercel.
