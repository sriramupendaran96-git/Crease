# Crease Analytics — Prompt 08B: Independent Manual UI Smoke Test, Functional Validation & Defect Remediation Report

**Module:** 08 — Crease Strategy  
**Audit:** 08B  
**Date:** 2027-01-01  
**Primary Route:** `/strategy`  
**API Namespace:** `/api/cricket-strategy/*`  
**Final Verdict:** **`READY WITH DOCUMENTED P2/P3 ISSUES`** *(0 unresolved P0/P1/P2 defects inside Module 08; 2 minor P3 out-of-scope shared-component notes on `AskAiDrawer.tsx` remain documented below)*

---

## 1. Executive Summary

An independent, interactive browser QA and API-matrix validation of **Module 08 — Crease Strategy** was executed against the local Next.js `15.5.31` production build (`http://localhost:3096/strategy`, read-only Supabase) across **Desktop (`1280×800`)**, **Tablet (`768×1024`)**, and **Mobile (`390×844`)**.

Initial interactive testing uncovered **1 critical P1 defect** (`D-08B-01`: stale Men's `selectedPlayers` retained on `Batting Order` during rapid `Men's → Women's` switch because both squads had `45` players), **1 P2 UX defect** (`D-08B-02`: format switch reset `Women's` back to `Men's`), and **1 P2 analytical ranking defect** caught by the live API matrix (`D-08B-03`: 4-spell debutant `MJ Suthar` outranked `R Ashwin` and `JJ Bumrah` in `TEST` composition due to unshrunk wickets/spell). All three defects were fixed strictly within authorized Module 08 files, covered by **2 new regression tests (`#41`, `#42`)**, rebuilt cleanly, and **re-verified live in the interactive browser (`4/4` PASS)**.

- **Automated tests:** **`158 / 158` PASS** (`Mod 08: 24/24`, `Mod 08A+08B: 42/42`, `Mod 07: 15/15`, `Mod 07A: 24/24`, `Mod 06: 16/16`, `Mod 05: 37/37`)
- **TypeScript & build:** `tsc --noEmit` (`exit 0`), `next build` (`exit 0`, `19.7s`, `39` routes green, `/strategy` `13.2 kB` / `124 kB` FLJS)
- **Temporary servers:** stopped cleanly (`task-2975`, `task-3006`)
- **Git / DB / Deploy:** **0** commits, **0** pushes, **0** deployments, **0** DB writes, **0** schema changes, **0** Module 01–07 edits.

---

## 2. Environment & Browser Details

- **App Runtime:** Next.js `15.5.31` production server (`npx.cmd next start -p 3096`), read-only Supabase (`cricsheet_*` + `player_bowling_styles`).
- **Interactive Browser Tool:** Built-in webview browser subagent (`5f15f5e3-2cfb-4b63-b2a2-86005bd7c4ac`), host-verified origin `http://localhost:3096`, `blocked_origins: none`.
- **Viewports Tested:** Desktop `1280×800`, Tablet `768×1024`, Mobile `390×844`.
- **Node/Verification Matrix:** Live API matrix script (`verify_08b_api.mjs`) + 6 automated test suites + `tsc --noEmit` + `next build`.

---

## 3. Desktop, Tablet & Mobile Results

| Viewport | Page Width vs Viewport | Horizontal Page Overflow | Summary |
|---|---|---|---|
| **Desktop (`1280×800`)** | `1272px` ≤ `1280px` | **`0px`** | All 6 tabs, selectors, tables, over grid, scenario cards, and reports render crisply with zero console or hydration errors |
| **Tablet (`768×1024`)** | `760px` ≤ `768px` | **`0px`** | Playing XI table (`670.4px`) fits cleanly; 3-col Scenario Sim grid readable without card overlap; tab strip scrollable (`712px`) |
| **Mobile (`390×844`)** | `382.4px` ≤ `390px` | **`0px`** | Controls stack cleanly, tab strip (`350.4px`) scrolls horizontally without page overflow, Bowling Plan & Tactical Report readable |

---

## 4. Test Suite Results (A–L)

| Suite | Scope | Status | Key Observed Evidence |
|---|---|---|---|
| **A** | Initial Load & Navigation | **PASS** | `HTTP 200`, `0` JS/hydration errors, `0px` overflow, expected metadata `Men's · 120/292m · 45 squad · 2022-09-06 → 2026-12-27 · Mixed team isolated` |
| **B** | Gender Isolation (`Men's` / `Women's` / rapid switch / invalid) | **PASS** *(after `D-08B-01` fix)* | Live API overlap `0 []`; Playing XI clears immediately on switch; `Batting Order` now remounts cleanly with Women's players (`0` male players, `11/11` High confidence); invalid gender rejected `HTTP 400` (`10–20ms`) |
| **C** | Format × Gender Matrix (all 6 India combos + Year filters) | **PASS** *(after `D-08B-02` fix)* | T20 M `200/292`, T20 W `188/188` (`trunc=false`), ODI M `200/536`, ODI W `134/134` (`trunc=false`), TEST M `200/221`, TEST W `10/10` (`trunc=false`); `2018–2021` `60/60` (`trunc=false`), `2022–2024` `83/83` (`trunc=false`); format switch now preserves active `Women's` scope |
| **D** | Team Composition | **PASS** *(after `D-08B-03` fix)* | Unique 11-player Suggested XI & Alternative XI (`altDiff=3` in all 6 combos), custom player dedup (`5` w/ dupes → `3`), `"Heuristic Balance Score"` explicit, `TEST` Men's top 5 now `R Ashwin (532w)`, `JJ Bumrah (241w)`, `PP Ojha (113w)`, `RA Jadeja (350w)`, `V Sehwag (28w)` |
| **E** | Batting Order Optimizer | **PASS** *(after `D-08B-01` fix)* | `11` unique players in T20 M, T20 W, ODI M, TEST M; subtitle exact match `"Entry-point proxy (wickets at entry), not verified batting-card positions · Super Overs excluded"`; Women's T20 re-test: `#1 Shafali Verma`, `#2 S Mandhana`, `#3 RM Ghosh`, `#4 H Kaur`, ..., `#11 Renuka Singh` (`0` fallbacks, `0` male players) |
| **F** | Bowling Allocation | **PASS** | `T20 20ov 5b` `[4,4,4,4,4]` valid; `6b` `[4,3,3,4,4,2]` valid; `T20 12ov 5b` `[3,2,2,3,2]` ICC-exact (`hiLim=2`); `ODI 23ov 5b` `[5,5,4,4,5]` ICC-exact (`hiLim=3`); `T20 20ov 4b` & death-only `1b` both **`0/20 valid=false infeas=true`**; `TEST` `No LOI Quota` (`maxQ=null`) |
| **G** | Matchup Analysis | **PASS** | `V Kohli` vs `JJ Bumrah` T20: `110` balls faced, `164` runs, `5` wkts, Avg `32.8`, SR `149.1`, **`Approx. 95%: 118.3–179.9`**, Super Over disclosure visible; same player button disabled / API `HTTP 400`; unknown player `Insufficient evidence` |
| **H** | Scenario Simulator | **PASS** | All 5 same-basis labels on every card (`Current Score`, `Historical Remaining Runs`, `Simulated Remaining Runs`, `Historical Projected Final Total`, `Simulated Projected Final Total`); `145/2` (`183.7` / `187.0`) > `145/6` (`172.0`) > `145/8` (`168.5` / `170.4`); `defend_target` `67.5%` → `76%` (`+1 wkt`); `H_SEED_DET=true`, `H_SEED_VAR=true`; invalid `15.6` overs, `10` wkts, `target<=score` all `HTTP 400` |
| **I** | Tactical Report | **PASS** | Clear `(Historical Evidence)` vs `(Tactical Recommendation)` headings; empty Weaknesses explicitly displays **`No major composition weaknesses flagged`**; `Ask Crease AI` button visible |
| **J** | Responsive Design | **PASS** | `0px` horizontal page overflow at `1280×800`, `768×1024`, `390×844` (see P3 FAB note below) |
| **K** | Accessibility & Interaction | **PASS** | `role="group"`, `role="tablist"`, `aria-selected`, `aria-pressed`, visible cyan `:focus-visible` ring verified on mobile & desktop |
| **L** | Regression Suites, `tsc`, Build | **PASS** | **`158 / 158` PASS** (`exit 0`), `tsc --noEmit` (`exit 0`), `next build` (`exit 0`, `19.7s`) |

---

## 5. Gender Isolation Evidence

- **API Overlap Check (`India T20`):** `B_T20_OVERLAP: 0 []` (`45` male vs `45` female squad).
- **Direct In-Tab Switch Re-Test (after `D-08B-01` fix):**
  - Started on **Men's T20 India Batting Order** → `11` male players (`Abhishek Sharma`, `SV Samson`, `SA Yadav`, `Ishan Kishan`, `Tilak Varma`, `S Dube`, `HH Pandya`, `AR Patel`, `Ravi Bishnoi`, `Arshdeep Singh`, `CV Varun`).
  - Switched directly to **Women's** without leaving the tab → squad chips updated exclusively to Women's players → **Optimize Batting Order** returned `11` Women's players (`Shafali Verma`, `S Mandhana`, `RM Ghosh`, `H Kaur`, `JI Rodrigues`, `DB Sharma`, `P Vastrakar`, `N Shree Charani`, `A Reddy`, `RP Yadav`, `Renuka Singh`), **`0` male players, `0` fallbacks, all `11` `High` confidence**.
- **Format Switch Preservation Re-Test (after `D-08B-02` fix):**
  - `T20 Women's` → `ODI`: `Women's` stayed `aria-pressed="true"` (`120/134m · 45 squad`).
  - `ODI Women's` → `TEST`: `Women's` stayed `aria-pressed="true"` (`10/10m · 37 squad`).

---

## 6. Host-Verified Screenshots Captured

- Latest mobile Tactical Report (host-verified): `C:\Users\Sri Ram\.gemini\antigravity\brain\62ecfb40-cb6d-412b-82d8-a9e41db7f840\browser_evidence\5f15f5e3-2cfb-4b63-b2a2-86005bd7c4ac\final_step_57.png`
- Latest desktop Men's TEST Playing XI post-fix (host-verified): `C:\Users\Sri Ram\.gemini\antigravity\brain\62ecfb40-cb6d-412b-82d8-a9e41db7f840\browser_evidence\5f15f5e3-2cfb-4b63-b2a2-86005bd7c4ac\final_step_84.png`

---

## 7. Defect Register

| ID | Severity | Component / API | Root Cause | Fix Applied | Regression Test | Verification |
|---|---|---|---|---|---|---|
| **D-08B-01** | **P1** (Fixed) | `StrategyHub.tsx` → `BattingOrderOptimizer.tsx` (and sibling tabs) | `handleGenderChange()` updated `genderScope` before `loadMeta()` finished; because both India Men's & Women's T20 squads had `45` players, `key` (`bat-T20-India-female-45`) stayed unchanged and `useState(squad.slice(0,11))` kept `11` stale Men's players | Added `reqIdRef` stale-response guard, `metaMatchesSelection` strict check, `metaEpoch` + `squadSig` key, loading gate `{!loading && activeTab === ...}`, so tabs NEVER mount with stale opposite-gender squads | Audit Test **`#41`** | Re-tested live in browser: `11/11` Women's players, `0` male players, `0` fallbacks (**PASS**) |
| **D-08B-02** | **P2** (Fixed) | `StrategyHub.tsx` format selector | `useEffect` on `[format]` called `loadMeta(format, undefined, null)`, resetting `Women's` back to `Men's` on format switch | Replaced reactive `useEffect` with initial-mount ref + explicit `handleFormatChange()` calling `loadMeta(newFormat, team || undefined, genderScope)` | Audit Test **`#41`** | Re-tested live in browser: `T20 → ODI → TEST` keeps `Women's` active (**PASS**) |
| **D-08B-03** | **P2** (Fixed) | `teamComposition.ts` `scoreBowlerValue()` / `scoreBatterValue()` | Unshrunk `wktsPerSpell` + only `20%` volume weight let `4`-spell debutant `MJ Suthar` (`4.0` wps) outrank `R Ashwin` (`198` spells, `532` wkts) and `JJ Bumrah` (`103` spells, `241` wkts) | Applied empirical-Bayes shrinkage (`k = 8` spells bowling / `k = 6` inns batting) and bumped volume weight (`25%` bowling / `22%` batting) | Audit Test **`#42`** | Verified live API + browser screenshot `final_step_84.png`: **`#1 R Ashwin`, `#2 JJ Bumrah`, `#3 PP Ojha`, `#4 RA Jadeja`** (**PASS**) |
| **D-08B-04** | **P3** (Open — Shared Component) | `AskAiDrawer.tsx` (Module 05, out of authorized scope) | Fixed bottom-right `Ask AI` FAB overlaps bottom-right corner of underlying cards at mid-scroll positions on mobile/desktop; closed offscreen drawer keeps `T20/ODI/TEST` buttons mounted in DOM | Increased bottom page clearance inside `StrategyHub.tsx` (`pb-20 → pb-28`); left shared `AskAiDrawer.tsx` untouched per strict scope boundaries | Visual inspection (`final_step_57.png`, `final_step_84.png`) | Documented as minor P3 shared-component polish item |
| **D-08B-05** | **P3** (Open — Info) | `meta/route.ts` cold boot | First cold `meta T20 India male` right after server startup took `8,361ms` (warm `16–17ms`, subsequent `meta` `415ms`) due to parallel Module 07 + `loadMatchGenderIndex` match reads | Left Module 07 untouched per scope boundaries; documented | API matrix benchmark | Acceptable warm performance (`16–17ms`) |

---

## 8. Files Modified in Prompt 08B

- `web/src/components/strategy/StrategyHub.tsx` (stale-squad guard, `reqIdRef`, `squadSig`, preserve `genderScope` on format/team switch, `pb-28` clearance)
- `web/src/lib/cricketStrategy/teamComposition.ts` (empirical-Bayes shrinkage in `scoreBowlerValue` & `scoreBatterValue`)
- `web/scripts/test-cricket-strategy-audit.mjs` (added regression tests `#41` & `#42` → **`42/42`**)
- Documentation: `Prompt_08B_Independent_UI_Smoke_Test_Report.md`, `Implementation_Summaries/Prompt_08B_Smoke_Test_Summary.md`, `setup_steps.txt` (Step 70)

**Confirmed untouched (`git diff --stat`):** `Modules 01–07` business logic (`0` files modified), DB schemas (`0` changes), Supabase records (`0` writes).

---

## 9. Regression Test Results (Post-Fix)

| Suite | Result | Exit Code |
|---|---|---:|
| `node scripts/test-cricket-strategy.mjs` | **PASS (`24 / 24`)** | `0` |
| `node scripts/test-cricket-strategy-audit.mjs` | **PASS (`42 / 42`)** | `0` |
| `node scripts/test-cricket-predictions.mjs` | **PASS (`15 / 15`)** | `0` |
| `node scripts/test-cricket-predictions-audit.mjs` | **PASS (`24 / 24`)** | `0` |
| `node scripts/test-advanced-analytics.mjs` | **PASS (`16 / 16`)** | `0` |
| `node scripts/test-crease-ai.mjs` | **PASS (`37 / 37`)** | `0` |
| **Combined total** | **`158 / 158` PASS** | `0` |
| `npx.cmd tsc --noEmit` | **PASS** | `0` |
| `npm.cmd run build` (`15.5.31`, `39` routes, `/strategy` `13.2 kB`) | **PASS (`19.7s`)** | `0` |

---

## 10. Known Limitations

1. Pre-aggregated `cricsheet_matchups` & `cricsheet_bowler_overs` lack `gender`, `date`, `venue`, and `inning_number`; upstream ingestion includes T20 Super Over deliveries (explicitly disclosed in API/UI).
2. `AskAiDrawer.tsx` floating FAB (`D-08B-04`) overlaps card corners mid-scroll on mobile/tablet; optional future Module 05 polish.
3. First cold `meta` fetch right after server start (~`3.3–8.4s`) reflects parallel match index + Module 07 slim load (`16–17ms` warm).
4. LHB/RHB handedness, wicketkeeper flags, and per-phase bowler boundary-conceded% remain unavailable and honestly marked `unknown`/`null`.

---

## 11. Final Release Recommendation

**`B. READY WITH DOCUMENTED P2/P3 ISSUES`**

All P0, P1, and P2 defects inside Module 08 (`D-08B-01`, `D-08B-02`, `D-08B-03`) are **fixed and verified live** with **`158 / 158` tests passing**, clean `tsc` and production build, zero console/hydration errors, zero horizontal overflow across desktop/tablet/mobile, and only minor **P3** out-of-scope shared-component ergonomics notes remaining (`AskAiDrawer.tsx` FAB & cold `meta` double match read). **NO** commits, pushes, or deployments have been executed.
