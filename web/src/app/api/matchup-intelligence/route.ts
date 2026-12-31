import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { callLlmFast } from "@/lib/sqlSafety";
import {
  BowlingStyleLabel,
  buildMatchupSummary,
  enrichMatchupRow,
  SituationBucket,
  StyleSplitRow,
} from "@/lib/matchupEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const NOT_OUT_KINDS = new Set(["", "not out", "retired hurt", "retired not out"]);

function isOut(kind: string | null | undefined): boolean {
  return !NOT_OUT_KINDS.has((kind || "").trim().toLowerCase());
}

async function safeSelect<T>(
  promise: PromiseLike<{ data: unknown; error: { message?: string } | null }>
): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error || !Array.isArray(data)) return [];
    return data as T[];
  } catch {
    return [];
  }
}

function finalizeBucket(
  label: string,
  acc: {
    innings: number;
    runs: number;
    balls: number;
    dots: number;
    fours: number;
    sixes: number;
    dismissals: number;
  }
): SituationBucket {
  const bnds = acc.fours + acc.sixes;
  return {
    label,
    ...acc,
    average: acc.dismissals > 0 ? Number((acc.runs / acc.dismissals).toFixed(1)) : null,
    strikeRate: acc.balls > 0 ? Number(((acc.runs / acc.balls) * 100).toFixed(1)) : null,
    dotPct: acc.balls > 0 ? Number(((acc.dots / acc.balls) * 100).toFixed(1)) : null,
    boundaryPct: acc.balls > 0 ? Number(((bnds / acc.balls) * 100).toFixed(1)) : null,
  };
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Analytics service is temporarily unavailable." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "search";
  const format = (searchParams.get("format") || "T20").toUpperCase();

  // 1) Autocomplete Search for Batters or Bowlers across matchup records
  if (mode === "search") {
    const role = searchParams.get("role") === "bowler" ? "bowler" : "batter";
    const q = (searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ players: [] });

    let req = supabase
      .from("cricsheet_matchups")
      .select(`${role},format,balls`)
      .ilike(role, `%${q}%`)
      .order("balls", { ascending: false })
      .limit(500);

    if (format !== "ALL") {
      req = req.eq("format", format);
    }

    const rows = await safeSelect<{
      batter?: string;
      bowler?: string;
      format: string;
      balls: number;
    }>(req);

    const agg = new Map<string, { name: string; formats: Set<string>; balls: number }>();
    for (const r of rows) {
      const name = role === "bowler" ? r.bowler || "" : r.batter || "";
      if (!name) continue;
      const cur = agg.get(name) || { name, formats: new Set<string>(), balls: 0 };
      cur.formats.add(r.format);
      cur.balls += r.balls || 0;
      agg.set(name, cur);
    }

    const players = Array.from(agg.values())
      .map((p) => ({ name: p.name, formats: Array.from(p.formats).sort(), balls: p.balls }))
      .sort((a, b) => b.balls - a.balls)
      .slice(0, 20);

    return NextResponse.json({ players });
  }

  // 2) Full Batter Matchup Intelligence (Individual + Style + Match Situations)
  if (mode === "batter") {
    const batter = (searchParams.get("batter") || "").trim();
    if (!batter) {
      return NextResponse.json({ error: "batter parameter is required." }, { status: 400 });
    }

    const [muRowsAll, entryRowsAll, inningRowsAll] = await Promise.all([
      safeSelect<{
        batter: string;
        bowler: string;
        format: string;
        runs: number;
        balls: number;
        dots: number;
        fours: number;
        sixes: number;
        dismissals: number;
      }>(
        supabase
          .from("cricsheet_matchups")
          .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
          .eq("batter", batter)
          .order("balls", { ascending: false })
          .limit(500)
      ),
      safeSelect<{
        format: string;
        entry_over: number;
        entry_bucket: string;
        wickets_at_entry: number;
        after_collapse: boolean;
        bat_runs: number;
        bat_balls: number;
        fours: number;
        sixes: number;
        bat_dots: number;
        dismissal_kind: string | null;
      }>(
        supabase
          .from("cricsheet_entry_points")
          .select(
            "format,entry_over,entry_bucket,wickets_at_entry,after_collapse,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind"
          )
          .eq("batter", batter)
          .limit(400)
      ),
      safeSelect<{
        match_type: string | null;
        pp_runs: number;
        pp_balls: number;
        mid_runs: number;
        mid_balls: number;
        death_runs: number;
        death_balls: number;
      }>(
        supabase
          .from("cricsheet_player_innings")
          .select("match_type,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls")
          .eq("player", batter)
          .limit(400)
      ),
    ]);

    if (muRowsAll.length === 0) {
      return NextResponse.json(
        { error: `No matchup records found for "${batter}".` },
        { status: 404 }
      );
    }

    const availableFormats = Array.from(new Set(muRowsAll.map((r) => r.format))).sort();
    let effectiveFormat = format;
    if (effectiveFormat === "ALL" || !availableFormats.includes(effectiveFormat)) {
      if (availableFormats.includes("T20")) effectiveFormat = "T20";
      else if (availableFormats.includes("ODI")) effectiveFormat = "ODI";
      else effectiveFormat = availableFormats[0];
    }

    const muScoped = muRowsAll.filter((r) => r.format === effectiveFormat);
    const bowlerNames = Array.from(new Set(muScoped.map((r) => r.bowler)));

    // Fetch bowling styles ONLY for bowlers actually faced
    const styleMap = new Map<string, BowlingStyleLabel>();
    for (let i = 0; i < bowlerNames.length; i += 100) {
      const chunk = bowlerNames.slice(i, i + 100);
      const stRows = await safeSelect<{ player: string; bowler_type: string }>(
        supabase.from("player_bowling_styles").select("player,bowler_type").in("player", chunk)
      );
      for (const s of stRows) {
        if (s.bowler_type === "pace" || s.bowler_type === "spin") {
          styleMap.set(s.player, s.bowler_type);
        }
      }
    }

    const matchups = muScoped.map((r) =>
      enrichMatchupRow({
        ...r,
        style: styleMap.get(r.bowler) || "unclassified",
      })
    );

    const totalBallsAllStyles = matchups.reduce((s, r) => s + r.balls, 0);
    const styleAgg: Record<
      BowlingStyleLabel,
      {
        bowlers: Set<string>;
        runs: number;
        balls: number;
        dots: number;
        fours: number;
        sixes: number;
        dismissals: number;
      }
    > = {
      pace: { bowlers: new Set(), runs: 0, balls: 0, dots: 0, fours: 0, sixes: 0, dismissals: 0 },
      spin: { bowlers: new Set(), runs: 0, balls: 0, dots: 0, fours: 0, sixes: 0, dismissals: 0 },
      unclassified: { bowlers: new Set(), runs: 0, balls: 0, dots: 0, fours: 0, sixes: 0, dismissals: 0 },
    };

    for (const m of matchups) {
      const bucket = styleAgg[m.style];
      bucket.bowlers.add(m.bowler);
      bucket.runs += m.runs;
      bucket.balls += m.balls;
      bucket.dots += m.dots;
      bucket.fours += m.fours;
      bucket.sixes += m.sixes;
      bucket.dismissals += m.dismissals;
    }

    const styleSplits: StyleSplitRow[] = (["pace", "spin", "unclassified"] as BowlingStyleLabel[]).map(
      (st) => {
        const b = styleAgg[st];
        const bnds = b.fours + b.sixes;
        return {
          style: st,
          bowlers: b.bowlers.size,
          runs: b.runs,
          balls: b.balls,
          dots: b.dots,
          fours: b.fours,
          sixes: b.sixes,
          dismissals: b.dismissals,
          ballSharePct:
            totalBallsAllStyles > 0 ? Number(((b.balls / totalBallsAllStyles) * 100).toFixed(1)) : 0,
          average: b.dismissals > 0 ? Number((b.runs / b.dismissals).toFixed(1)) : null,
          strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : null,
          bpd: b.dismissals > 0 ? Number((b.balls / b.dismissals).toFixed(1)) : null,
          bpb: bnds > 0 ? Number((b.balls / bnds).toFixed(1)) : null,
          dotPct: b.balls > 0 ? Number(((b.dots / b.balls) * 100).toFixed(1)) : null,
          boundaryPct: b.balls > 0 ? Number(((bnds / b.balls) * 100).toFixed(1)) : null,
        };
      }
    );

    const classifiedBalls = styleAgg.pace.balls + styleAgg.spin.balls;
    const styleCoveragePct =
      totalBallsAllStyles > 0
        ? Number(((classifiedBalls / totalBallsAllStyles) * 100).toFixed(1))
        : 0;

    // Match Situations: Phases (PP / Mid / Death)
    const innScoped = inningRowsAll.filter(
      (r) => (r.match_type || "T20").toUpperCase() === effectiveFormat
    );
    const phaseTotals = {
      pp: { runs: 0, balls: 0 },
      mid: { runs: 0, balls: 0 },
      death: { runs: 0, balls: 0 },
    };
    for (const r of innScoped) {
      phaseTotals.pp.runs += r.pp_runs || 0;
      phaseTotals.pp.balls += r.pp_balls || 0;
      phaseTotals.mid.runs += r.mid_runs || 0;
      phaseTotals.mid.balls += r.mid_balls || 0;
      phaseTotals.death.runs += r.death_runs || 0;
      phaseTotals.death.balls += r.death_balls || 0;
    }
    const phases = [
      {
        label: effectiveFormat === "ODI" ? "Powerplay (1–10)" : effectiveFormat === "TEST" ? "Early (1–25)" : "Powerplay (1–6)",
        runs: phaseTotals.pp.runs,
        balls: phaseTotals.pp.balls,
        sr: phaseTotals.pp.balls > 0 ? Number(((phaseTotals.pp.runs / phaseTotals.pp.balls) * 100).toFixed(1)) : null,
      },
      {
        label: effectiveFormat === "ODI" ? "Middle (11–40)" : effectiveFormat === "TEST" ? "Middle (26–65)" : "Middle (7–15)",
        runs: phaseTotals.mid.runs,
        balls: phaseTotals.mid.balls,
        sr: phaseTotals.mid.balls > 0 ? Number(((phaseTotals.mid.runs / phaseTotals.mid.balls) * 100).toFixed(1)) : null,
      },
      {
        label: effectiveFormat === "ODI" ? "Death (41–50)" : effectiveFormat === "TEST" ? "Late (66+)" : "Death (16–20)",
        runs: phaseTotals.death.runs,
        balls: phaseTotals.death.balls,
        sr: phaseTotals.death.balls > 0 ? Number(((phaseTotals.death.runs / phaseTotals.death.balls) * 100).toFixed(1)) : null,
      },
    ];

    // Match Situations: Entry-over buckets, Collapse vs Normal, Wickets-at-entry pressure
    const entryScoped = entryRowsAll.filter(
      (e) => (e.format || "").toUpperCase() === effectiveFormat
    );
    const makeEmpty = () => ({
      innings: 0,
      runs: 0,
      balls: 0,
      dots: 0,
      fours: 0,
      sixes: 0,
      dismissals: 0,
    });
    const addEntry = (acc: ReturnType<typeof makeEmpty>, e: (typeof entryScoped)[number]) => {
      acc.innings += 1;
      acc.runs += e.bat_runs || 0;
      acc.balls += e.bat_balls || 0;
      acc.dots += e.bat_dots || 0;
      acc.fours += e.fours || 0;
      acc.sixes += e.sixes || 0;
      if (isOut(e.dismissal_kind)) acc.dismissals += 1;
    };

    const bucketMap = new Map<string, ReturnType<typeof makeEmpty>>();
    const collapseAcc = makeEmpty();
    const normalAcc = makeEmpty();
    const wktTiers = {
      low: makeEmpty(), // 0-1 wkts down
      mid: makeEmpty(), // 2-3 wkts down
      high: makeEmpty(), // 4+ wkts down
    };

    for (const e of entryScoped) {
      const bAcc = bucketMap.get(e.entry_bucket) || makeEmpty();
      addEntry(bAcc, e);
      bucketMap.set(e.entry_bucket, bAcc);

      if (e.after_collapse) addEntry(collapseAcc, e);
      else addEntry(normalAcc, e);

      if (e.wickets_at_entry <= 1) addEntry(wktTiers.low, e);
      else if (e.wickets_at_entry <= 3) addEntry(wktTiers.mid, e);
      else addEntry(wktTiers.high, e);
    }

    const bucketOrder = ["1-3", "4-10", "11-15", "16+", "1-10", "11-25", "26-40", "41+", "1-20", "21-50", "51-80", "81+"];
    const entryBuckets = Array.from(bucketMap.entries())
      .map(([k, acc]) => finalizeBucket(k, acc))
      .sort((a, b) => bucketOrder.indexOf(a.label) - bucketOrder.indexOf(b.label));

    const collapse = finalizeBucket("After Collapse (2+ wkts in 18b)", collapseAcc);
    const normal = finalizeBucket("Normal Entry", normalAcc);
    const wicketsAtEntry = [
      finalizeBucket("0–1 Wkts Down (Top Order)", wktTiers.low),
      finalizeBucket("2–3 Wkts Down (Rebuild)", wktTiers.mid),
      finalizeBucket("4+ Wkts Down (Deep Pressure)", wktTiers.high),
    ];

    const nemesis = [...matchups]
      .filter((r) => r.balls >= 12)
      .sort((a, b) => a.dominanceScore - b.dominanceScore || b.dismissals - a.dismissals)
      .slice(0, 4);

    const favorable = [...matchups]
      .filter((r) => r.balls >= 12)
      .sort((a, b) => b.dominanceScore - a.dominanceScore || (b.strikeRate ?? 0) - (a.strikeRate ?? 0))
      .slice(0, 4);

    const summary = buildMatchupSummary(
      batter,
      effectiveFormat,
      matchups,
      styleSplits,
      collapse,
      normal
    );

    return NextResponse.json({
      batter,
      effectiveFormat,
      availableFormats,
      totalBallsFaced: totalBallsAllStyles,
      styleCoveragePct,
      matchups,
      nemesis,
      favorable,
      styleSplits,
      situations: {
        phases,
        entryBuckets,
        collapse,
        normal,
        wicketsAtEntry,
      },
      summary,
    });
  }

  // 3) Exact Head-to-Head Batter vs Bowler Duel
  if (mode === "h2h") {
    const batter = (searchParams.get("batter") || "").trim();
    const bowler = (searchParams.get("bowler") || "").trim();
    if (!batter || !bowler) {
      return NextResponse.json(
        { error: "Both batter and bowler parameters are required." },
        { status: 400 }
      );
    }

    const [duelRows, styleRows, bowlerOvers] = await Promise.all([
      safeSelect<{
        batter: string;
        bowler: string;
        format: string;
        runs: number;
        balls: number;
        dots: number;
        fours: number;
        sixes: number;
        dismissals: number;
      }>(
        supabase
          .from("cricsheet_matchups")
          .select("*")
          .eq("batter", batter)
          .eq("bowler", bowler)
      ),
      safeSelect<{ bowler_type: string }>(
        supabase.from("player_bowling_styles").select("bowler_type").eq("player", bowler).limit(1)
      ),
      safeSelect<{
        format: string;
        over_number: number;
        balls: number;
        runs: number;
        wickets: number;
        spells: number;
      }>(
        supabase
          .from("cricsheet_bowler_overs")
          .select("format,over_number,balls,runs,wickets,spells")
          .eq("bowler", bowler)
          .order("over_number", { ascending: true })
          .limit(350)
      ),
    ]);

    const style: BowlingStyleLabel =
      styleRows[0]?.bowler_type === "pace" || styleRows[0]?.bowler_type === "spin"
        ? styleRows[0].bowler_type
        : "unclassified";

    if (duelRows.length === 0) {
      return NextResponse.json({
        batter,
        bowler,
        style,
        found: false,
        duels: [],
        selected: null,
        bowlerPhases: [],
      });
    }

    const duels = duelRows
      .map((r) => enrichMatchupRow({ ...r, style }))
      .sort((a, b) => b.balls - a.balls);

    const selected =
      duels.find((d) => d.format === format) || duels[0];

    const isT20 = selected.format === "T20";
    const ovScoped = bowlerOvers.filter((o) => o.format === selected.format);
    const ranges = isT20
      ? [
          { label: "Powerplay (1–6)", lo: 1, hi: 6 },
          { label: "Middle (7–15)", lo: 7, hi: 15 },
          { label: "Death (16–20)", lo: 16, hi: 20 },
        ]
      : selected.format === "ODI"
      ? [
          { label: "Powerplay (1–10)", lo: 1, hi: 10 },
          { label: "Middle (11–40)", lo: 11, hi: 40 },
          { label: "Death (41–50)", lo: 41, hi: 50 },
        ]
      : [
          { label: "Early (1–25)", lo: 1, hi: 25 },
          { label: "Middle (26–65)", lo: 26, hi: 65 },
          { label: "Late (66+)", lo: 66, hi: 999 },
        ];

    const bowlerPhases = ranges.map((pr) => {
      const sl = ovScoped.filter((o) => o.over_number >= pr.lo && o.over_number <= pr.hi);
      const b = sl.reduce((s, x) => s + (x.balls || 0), 0);
      const rn = sl.reduce((s, x) => s + (x.runs || 0), 0);
      const w = sl.reduce((s, x) => s + (x.wickets || 0), 0);
      const sp = sl.reduce((s, x) => s + (x.spells || 0), 0);
      return {
        label: pr.label,
        balls: b,
        wickets: w,
        spells: sp,
        economy: b > 0 ? Number(((rn * 6) / b).toFixed(2)) : null,
      };
    });

    return NextResponse.json({
      batter,
      bowler,
      style,
      found: true,
      duels,
      selected,
      bowlerPhases,
    });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

// POST: AI Tactical Matchup Brief (graceful fallback when AI service is unavailable)
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const batter = String(body.batter || "").trim();
  const bowler = String(body.bowler || "").trim();
  const format = String(body.format || "T20").toUpperCase();
  const context = body.context as Record<string, unknown> | undefined;

  if (!batter) {
    return NextResponse.json({ error: "batter is required." }, { status: 400 });
  }

  const systemPrompt = `You are Crease Analytics' Tactical Matchup Analyst.
Explain how the batter performs against the specific bowler, bowling styles (pace vs spin), and match situations using ONLY the exact supplied JSON numbers.
STRICT RULES:
1. Never invent statistics or ball-tracking details (no line/length/speed claims).
2. Never mention databases, SQL, APIs, vendors, or AI model names.
3. Explicitly note small samples (<18 balls) or unclassified bowling-style gaps when relevant.
4. Keep output crisp: 3–4 direct tactical sentences.`;

  const llm = await callLlmFast({
    systemPrompt,
    userPrompt: JSON.stringify({ batter, bowler: bowler || null, format, data: context }),
    temperature: 0.25,
    maxOutputTokens: 380,
    timeoutMs: 8000,
  });

  if (llm.ok) {
    return NextResponse.json({
      batter,
      bowler: bowler || null,
      format,
      aiStatus: "live",
      engine: "crease-ai",
      brief: llm.text,
    });
  }

  return NextResponse.json({
    batter,
    bowler: bowler || null,
    format,
    aiStatus: "fallback",
    engine: "crease-ai",
    brief:
      "AI briefing service is temporarily unavailable. Use the exact dominance score, style split, collapse comparison, and nemesis table above for grounded matchup decisions.",
  });
}
