import { MapPin } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import type { VenueBiasIndex, VenueBowlerTypeStat } from "@/lib/tacticalEngine";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pitch Reports — CREASE.",
  description: "Venue Bias Index, par scoring rates, and pace vs spin splits across grounds.",
};

export default async function VenuesPage() {
  const supabase = createBrowserSupabaseClient();

  let biasRows: VenueBiasIndex[] = [];
  let bowlerRows: VenueBowlerTypeStat[] = [];

  if (supabase) {
    const [bRes, bwRes] = await Promise.all([
      supabase
        .from("venue_bias_index")
        .select("*")
        .order("matches_played", { ascending: false })
        .limit(60),
      supabase.from("venue_bowler_type_stats").select("*").limit(400),
    ]);
    biasRows = (bRes.data as VenueBiasIndex[]) || [];
    bowlerRows = (bwRes.data as VenueBowlerTypeStat[]) || [];
  }

  const bwMap = new Map<string, { pace?: VenueBowlerTypeStat; spin?: VenueBowlerTypeStat }>();
  for (const r of bowlerRows) {
    const k = `${r.venue}|${r.format}`;
    const entry = bwMap.get(k) || {};
    if (r.bowler_type === "pace") entry.pace = r;
    if (r.bowler_type === "spin") entry.spin = r;
    bwMap.set(k, entry);
  }

  return (
    <div className="min-h-screen">
      <AppNavbar />
      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <div className="mb-6 rounded-2xl border border-[#d4ddd7] bg-white/85 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-[#131d19]/88">
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-500">
            <MapPin className="h-3.5 w-3.5" />
            Pitch Intelligence
          </div>
          <h1 className="mt-1 text-[24px] font-bold tracking-[-0.03em] text-[#111d18] dark:text-emerald-50">
            Venue &amp; Surface Reports
          </h1>
          <p className="mt-1 text-[13px] text-[#4f6159] dark:text-emerald-100/65">
            Live Venue Bias Index vs global format average paired with Pace vs Spin economy and wicket rates.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {biasRows.map((v) => {
            const bw = bwMap.get(`${v.venue}|${v.format}`);
            const idx = Number(v.venue_bias_index ?? 1);
            const badge =
              idx >= 1.07
                ? "border-amber-500/35 bg-amber-500/12 text-amber-500"
                : idx <= 0.93
                ? "border-rose-500/35 bg-rose-500/12 text-rose-500"
                : "border-emerald-500/35 bg-emerald-500/12 text-emerald-500";
            return (
              <div
                key={`${v.venue}-${v.format}`}
                className="rounded-2xl border border-[#d4ddd7] bg-white/85 p-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#131d19]/88"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#5a6d64] dark:text-emerald-100/55">
                      {v.format} · {v.matches_played} matches
                    </div>
                    <h2 className="mt-0.5 truncate text-[15px] font-semibold text-[#111d18] dark:text-emerald-50">
                      {v.venue}
                    </h2>
                  </div>
                  <span className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${badge}`}>
                    {idx.toFixed(3)}
                  </span>
                </div>

                <div className="mt-2 font-mono text-[11.5px] text-[#5a6d64] dark:text-emerald-100/55 tabular-nums">
                  Avg {v.avg_total_runs ?? "—"} runs vs par {v.global_format_avg_runs ?? "—"}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-[#d4ddd7] bg-[#f4f6f4] p-2.5 dark:border-white/10 dark:bg-[#0c1311]/70">
                    <div className="font-mono text-[9.5px] uppercase text-emerald-500">Pace</div>
                    <div className="font-mono text-[14px] font-bold tabular-nums">
                      {bw?.pace?.runs_per_over ?? "—"} RPO
                    </div>
                    <div className="font-mono text-[10px] text-[#5a6d64] dark:text-emerald-100/55">
                      {bw?.pace?.wicket_pct ?? "—"}% wkt
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#d4ddd7] bg-[#f4f6f4] p-2.5 dark:border-white/10 dark:bg-[#0c1311]/70">
                    <div className="font-mono text-[9.5px] uppercase text-amber-500">Spin</div>
                    <div className="font-mono text-[14px] font-bold tabular-nums">
                      {bw?.spin?.runs_per_over ?? "—"} RPO
                    </div>
                    <div className="font-mono text-[10px] text-[#5a6d64] dark:text-emerald-100/55">
                      {bw?.spin?.wicket_pct ?? "—"}% wkt
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
