import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, MapPin } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { MatchRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function MatchTelemetryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return (
      <div className="min-h-screen">
        <AppNavbar />
        <main className="mx-auto max-w-4xl px-4 py-12 text-center text-[#5a6d64] dark:text-emerald-100/55">
          Supabase is not configured.
        </main>
      </div>
    );
  }

  const { data } = await supabase
    .from("matches")
    .select("*")
    .eq("match_id", Number(id))
    .maybeSingle();

  if (!data) notFound();

  const match = data as MatchRecord;
  const runs = Array.isArray(match.runs) ? match.runs : [];
  const rawPayload = (match.raw_payload || {}) as Record<string, unknown>;
  const scorecards = Array.isArray(rawPayload.scorecard) ? rawPayload.scorecard : [];

  return (
    <div className="min-h-screen">
      <AppNavbar />
      <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 font-mono text-[11px] text-[#5a6d64] dark:text-emerald-100/55 transition hover:text-emerald-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Match Center
        </Link>

        <div className="rounded-2xl border border-[#d4ddd7] bg-white/88 p-6 backdrop-blur-xl dark:border-white/10 dark:bg-[#131d19]/88">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#5a6d64] dark:text-emerald-100/55">
            <span className="text-emerald-500">{match.league_name || match.match_type}</span>
            <span>{match.status}</span>
          </div>

          <h1 className="mt-2 text-[26px] font-bold tracking-[-0.03em] text-[#111d18] dark:text-emerald-50">
            {match.localteam_name} vs {match.visitorteam_name}
          </h1>

          <div className="mt-2 flex flex-wrap items-center gap-4 text-[12.5px] text-[#5a6d64] dark:text-emerald-100/55">
            {match.venue_name && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-emerald-500" />
                {match.venue_name}
                {match.venue_city ? `, ${match.venue_city}` : ""}
              </span>
            )}
            {match.starting_at && (
              <span className="inline-flex items-center gap-1 font-mono text-[11.5px]">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(match.starting_at).toLocaleString()}
              </span>
            )}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              { name: match.localteam_name, code: match.localteam_code, id: match.localteam_id, inn: 1 },
              { name: match.visitorteam_name, code: match.visitorteam_code, id: match.visitorteam_id, inn: 2 },
            ].map((t) => {
              const r = runs.find((x) => x.team_id === t.id) || runs.find((x) => x.inning === t.inn);
              return (
                <div
                  key={t.code}
                  className="flex items-center justify-between rounded-xl border border-[#d4ddd7] bg-[#f4f6f4] p-4 dark:border-white/10 dark:bg-[#0c1311]/70"
                >
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#5a6d64] dark:text-emerald-100/55">
                      {t.code}
                    </div>
                    <div className="text-[15px] font-semibold text-[#111d18] dark:text-emerald-50">
                      {t.name}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[24px] font-bold text-emerald-500">
                      {r ? `${r.score ?? "—"}${r.wickets !== undefined ? `/${r.wickets}` : ""}` : "—"}
                    </div>
                    {r?.overs !== undefined && (
                      <div className="text-[11px] text-[#5a6d64] dark:text-emerald-100/55">{r.overs} ov</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {match.note && (
            <p className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-[13px] font-medium text-emerald-700 dark:text-emerald-300">
              {match.note}
            </p>
          )}
        </div>

        {/* Full Innings Scorecards if available */}
        {scorecards.length > 0 ? (
          <div className="mt-6 space-y-5">
            {scorecards.map((sc: Record<string, unknown>, idx: number) => {
              const batting = Array.isArray(sc.batting) ? sc.batting : [];
              const bowling = Array.isArray(sc.bowling) ? sc.bowling : [];
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-2xl border border-[#d4ddd7] bg-white/88 backdrop-blur-xl dark:border-white/10 dark:bg-[#131d19]/88"
                >
                  <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
                    <span className="text-[14px] font-semibold">{String(sc.title || `Innings ${idx + 1}`)}</span>
                    <span className="font-mono text-[13px] font-bold tabular-nums text-emerald-500">
                      {String(sc.score ?? "")}/{String(sc.wickets ?? "")} ({String(sc.overs ?? "")} ov)
                    </span>
                  </div>
                  {batting.length > 0 && (
                    <div className="overflow-x-auto px-5 py-3">
                      <table className="w-full text-left text-[12.5px]">
                        <thead className="border-b border-zinc-200 font-mono text-[10px] uppercase text-[#5a6d64] dark:text-emerald-100/55 dark:border-zinc-800">
                          <tr>
                            <th className="py-2 pr-3">Batter</th>
                            <th className="px-2 py-2 text-right">R</th>
                            <th className="px-2 py-2 text-right">B</th>
                            <th className="px-2 py-2 text-right">4s</th>
                            <th className="px-2 py-2 text-right">6s</th>
                            <th className="pl-2 py-2 text-right">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
                          {batting.map((b: Record<string, unknown>, bi: number) => (
                            <tr key={bi}>
                              <td className="py-2 pr-3">
                                <div className="font-medium">{String(b.name || "")}</div>
                                <div className="text-[11px] text-[#5a6d64] dark:text-emerald-100/55">{String(b.dismissal || "")}</div>
                              </td>
                              <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">{String(b.runs ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-[#5a6d64] dark:text-emerald-100/55">{String(b.balls ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums">{String(b.fours ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums">{String(b.sixes ?? 0)}</td>
                              <td className="pl-2 py-2 text-right font-mono tabular-nums text-emerald-500">{String(b.sr ?? "—")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {bowling.length > 0 && (
                    <div className="overflow-x-auto border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
                      <table className="w-full text-left text-[12.5px]">
                        <thead className="border-b border-zinc-200 font-mono text-[10px] uppercase text-[#5a6d64] dark:text-emerald-100/55 dark:border-zinc-800">
                          <tr>
                            <th className="py-2 pr-3">Bowler</th>
                            <th className="px-2 py-2 text-right">O</th>
                            <th className="px-2 py-2 text-right">M</th>
                            <th className="px-2 py-2 text-right">R</th>
                            <th className="px-2 py-2 text-right">W</th>
                            <th className="pl-2 py-2 text-right">Econ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
                          {bowling.map((bw: Record<string, unknown>, bwi: number) => (
                            <tr key={bwi}>
                              <td className="py-2 pr-3 font-medium">{String(bw.name || "")}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums">{String(bw.overs ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-[#5a6d64] dark:text-emerald-100/55">{String(bw.maidens ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums">{String(bw.runs ?? 0)}</td>
                              <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-rose-500">{String(bw.wickets ?? 0)}</td>
                              <td className="pl-2 py-2 text-right font-mono tabular-nums">{String(bw.econ ?? bw.economy ?? "—")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-zinc-200 bg-white/80 p-8 text-center text-[13px] text-[#5a6d64] dark:text-emerald-100/55 dark:border-white/10 dark:bg-[#131d19]/88">
            Detailed batting &amp; bowling scorecards are not yet attached for this fixture.
          </div>
        )}
      </main>
    </div>
  );
}
