export interface PlayerBattingMetric {
  player: string;
  format: string;
  matches_played: number;
  innings: number;
  runs: number;
  balls: number;
  dismissals: number;
  fours: number;
  sixes: number;
  dots: number;
  average: number | null;
  strike_rate: number | null;
  bpd: number | null;
  bpb: number | null;
  dot_ball_pct: number | null;
  boundary_pct: number | null;
  rotation_pct: number | null;
  rotation_index: number | null;
  pp_balls: number;
  pp_sr: number | null;
  mid_balls: number;
  mid_sr: number | null;
  death_balls: number;
  death_sr: number | null;
  phase_shift_mid_vs_pp: number | null;
  phase_shift_death_vs_mid: number | null;
  phase_shift_death_vs_pp: number | null;
}

export interface TeamPhaseShiftMetric {
  team: string;
  format: string;
  innings: number;
  pp_rpo: number | null;
  pp_wkts_per_inn: number | null;
  pp_dot_pct: number | null;
  mid_rpo: number | null;
  mid_wkts_per_inn: number | null;
  mid_dot_pct: number | null;
  death_rpo: number | null;
  death_wkts_per_inn: number | null;
  death_dot_pct: number | null;
  phase_shift_mid_vs_pp: number | null;
  phase_shift_death_vs_mid: number | null;
  phase_shift_death_vs_pp: number | null;
}

export interface VenueBowlerTypeStat {
  venue: string;
  format: string;
  bowler_type: "pace" | "spin";
  matches_covered: number;
  balls: number;
  runs_conceded: number;
  wickets: number;
  runs_per_over: number | null;
  strike_rate: number | null;
  wicket_pct: number | null;
}

export interface VenueBiasIndex {
  venue: string;
  format: string;
  matches_played: number;
  avg_total_runs: number | null;
  global_format_avg_runs: number | null;
  venue_bias_index: number | null;
}

export interface PlayerScoutingReport {
  archetype: string;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  tacticalPlan: string[];
  sampleNote: string | null;
}

export interface MatchupReport {
  headline: string;
  summary: string;
  edges: { label: string; winner: string; detail: string }[];
  bowlingAdvice: string[];
  venueContext: string | null;
}

export interface MetricChip {
  label: string;
  value: string;
}

function fmt(n: number | null | undefined, digits = 1, suffix = ""): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(digits)}${suffix}`;
}

export function buildPlayerScoutingReport(m: PlayerBattingMetric): PlayerScoutingReport {
  const isT20 = m.format === "T20" || m.format === "IT20";
  const isODI = m.format === "ODI" || m.format === "ODM";

  const sr = Number(m.strike_rate ?? 0);
  const bpd = m.bpd !== null ? Number(m.bpd) : null;
  const bpb = m.bpb !== null ? Number(m.bpb) : null;
  const rotIdx = m.rotation_index !== null ? Number(m.rotation_index) : null;
  const dotPct = m.dot_ball_pct !== null ? Number(m.dot_ball_pct) : null;
  const ppSr = m.pp_sr !== null ? Number(m.pp_sr) : null;
  const midSr = m.mid_sr !== null ? Number(m.mid_sr) : null;
  const deathSr = m.death_sr !== null ? Number(m.death_sr) : null;
  const shiftMidPp = m.phase_shift_mid_vs_pp !== null ? Number(m.phase_shift_mid_vs_pp) : null;
  const shiftDeathMid =
    m.phase_shift_death_vs_mid !== null ? Number(m.phase_shift_death_vs_mid) : null;

  // Classify archetype using pre-calculated metrics
  let archetype = "Balanced Batter";
  if (isT20) {
    if (bpb !== null && bpb <= 5.0 && sr >= 145 && (deathSr ?? 0) >= 165) {
      archetype = "Explosive Finisher";
    } else if (m.pp_balls >= m.mid_balls && sr >= 138 && (ppSr ?? 0) >= 135) {
      archetype = "Powerplay Enforcer";
    } else if (rotIdx !== null && rotIdx >= 0.56 && bpd !== null && bpd >= 24) {
      archetype = "360° Strike Rotator";
    } else if (bpd !== null && bpd >= 28 && sr < 130) {
      archetype = "Innings Anchor";
    } else if (bpb !== null && bpb <= 5.5 && sr >= 135) {
      archetype = "Boundary Hitter";
    }
  } else if (isODI) {
    if (bpd !== null && bpd >= 42 && sr >= 85) {
      archetype = "All-Phase Anchor";
    } else if (sr >= 100 && bpb !== null && bpb <= 8.0) {
      archetype = "High-Tempo Aggressor";
    } else if (rotIdx !== null && rotIdx >= 0.52) {
      archetype = "Middle-Overs Rotator";
    }
  } else {
    if (bpd !== null && bpd >= 55) {
      archetype = "Red-Ball Wall";
    } else if (sr >= 65) {
      archetype = "Counter-Attacking Batter";
    }
  }

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const tacticalPlan: string[] = [];

  // Boundary pressure (BPB)
  if (bpb !== null) {
    if ((isT20 && bpb <= 5.2) || (isODI && bpb <= 8.5) || (!isT20 && !isODI && bpb <= 12)) {
      strengths.push(
        `Frequent boundary threat — clears the rope or finds the fence every ${fmt(bpb, 1)} balls (${fmt(m.boundary_pct, 1)}% boundary rate).`
      );
    } else if ((isT20 && bpb >= 8.5) || (isODI && bpb >= 14)) {
      weaknesses.push(
        `Low boundary frequency (${fmt(bpb, 1)} balls per boundary), making catch-up acceleration harder under pressure.`
      );
    }
  }

  // Wicket preservation (BPD)
  if (bpd !== null) {
    if ((isT20 && bpd >= 26) || (isODI && bpd >= 40) || (!isT20 && !isODI && bpd >= 50)) {
      strengths.push(
        `Hard to dislodge — averages ${fmt(bpd, 1)} balls per dismissal across ${m.innings} innings.`
      );
    } else if ((isT20 && bpd <= 15) || (isODI && bpd <= 22)) {
      weaknesses.push(
        `High-risk wicket profile (${fmt(bpd, 1)} balls per dismissal); susceptible to early breakthroughs.`
      );
    }
  } else if (m.balls >= 20) {
    strengths.push(`Yet to be dismissed in this sample (${m.runs} runs off ${m.balls} balls).`);
  }

  // Rotation Index
  if (rotIdx !== null) {
    if (rotIdx >= 0.56) {
      strengths.push(
        `Elite strike rotation (${fmt(rotIdx, 3)} Rotation Index — converts ${fmt(rotIdx * 100, 0)}% of non-boundary balls into runs).`
      );
    } else if (rotIdx <= 0.36 && dotPct !== null && dotPct >= 42) {
      weaknesses.push(
        `Dot-ball buildup risk: ${fmt(dotPct, 1)}% dot rate with a ${fmt(rotIdx, 3)} Rotation Index when boundaries dry up.`
      );
    }
  }

  // Phase Shift analysis
  if (shiftMidPp !== null && m.pp_balls >= 18 && m.mid_balls >= 18) {
    if (shiftMidPp >= 15) {
      strengths.push(
        `Strong gear shift after the Powerplay: strike rate jumps +${fmt(shiftMidPp, 1)} (${fmt(ppSr, 0)} → ${fmt(midSr, 0)}).`
      );
    } else if (shiftMidPp <= -15) {
      weaknesses.push(
        `Noticeable dip after the Powerplay (${fmt(shiftMidPp, 1)} SR shift from ${fmt(ppSr, 0)} to ${fmt(midSr, 0)}).`
      );
    }
  }

  if (shiftDeathMid !== null && m.mid_balls >= 18 && m.death_balls >= 12) {
    if (shiftDeathMid >= 20) {
      strengths.push(
        `Dangerous finishing kick: accelerates +${fmt(shiftDeathMid, 1)} SR from middle to death overs (${fmt(midSr, 0)} → ${fmt(deathSr, 0)}).`
      );
    }
  }

  // Build concise bowling tactical plan
  if (dotPct !== null && dotPct >= 40) {
    tacticalPlan.push(
      `Stack dot balls early to exploit the ${fmt(dotPct, 1)}% dot rate and force a low-percentage release shot.`
    );
  }
  if (shiftMidPp !== null && shiftMidPp <= -10 && m.mid_balls >= 18) {
    tacticalPlan.push(
      `Bring in defensive spin or back-of-a-length control straight after the Powerplay where SR drops to ${fmt(midSr, 0)}.`
    );
  } else if (ppSr !== null && midSr !== null && ppSr < midSr && m.pp_balls >= 18) {
    tacticalPlan.push(
      `Attack aggressively upfront — ${m.player} starts slower in the Powerplay (${fmt(ppSr, 0)} SR) before accelerating (${fmt(midSr, 0)} SR).`
    );
  }
  if (bpb !== null && bpb <= 5.5) {
    tacticalPlan.push(
      `Protect deep boundaries and bowl into the pitch/wide lines to raise BPB above ${fmt(bpb + 2.5, 1)}.`
    );
  }
  if (tacticalPlan.length === 0) {
    tacticalPlan.push(
      `Challenge the stumps early before ${m.player} crosses the ${bpd ? fmt(bpd, 0) : "20"}-ball comfort mark.`
    );
  }

  if (strengths.length === 0) {
    strengths.push(
      `Reliable sample contribution of ${m.runs} runs at ${fmt(sr, 1)} SR across ${m.matches_played} ${m.format} matches.`
    );
  }
  if (weaknesses.length === 0) {
    weaknesses.push(
      `No glaring statistical weakness in ${m.format}; monitor matchups across fresh surfaces and phases.`
    );
  }

  const summary =
    `${m.player} profiles as a ${archetype} in ${m.format}, scoring ${m.runs} runs off ${m.balls} balls ` +
    `(SR ${fmt(sr, 1)}, Avg ${fmt(m.average, 1)}). ` +
    `They find a boundary every ${fmt(bpb, 1)} balls, survive ${fmt(bpd, 1)} balls per dismissal, ` +
    `and post a ${fmt(rotIdx, 3)} Rotation Index (${fmt(dotPct, 1)}% dots).`;

  const sampleNote =
    m.balls < 60
      ? `Small sample (${m.balls} balls faced in ${m.format}). Treat phase shifts as directional.`
      : null;

  return { archetype, summary, strengths, weaknesses, tacticalPlan, sampleNote };
}

export function buildMatchupReport(
  teamA: TeamPhaseShiftMetric | null,
  teamB: TeamPhaseShiftMetric | null,
  venueStats: VenueBowlerTypeStat[],
  venueBias: VenueBiasIndex | null,
  format: string
): MatchupReport {
  const edges: { label: string; winner: string; detail: string }[] = [];
  const bowlingAdvice: string[] = [];

  let venueContext: string | null = null;
  if (venueBias && venueBias.venue_bias_index !== null) {
    const idx = Number(venueBias.venue_bias_index);
    const pct = Math.round((idx - 1) * 100);
    const label =
      idx >= 1.07
        ? "High-scoring batting deck"
        : idx <= 0.93
        ? "Bowler-friendly surface"
        : "Balanced par venue";
    venueContext = `${venueBias.venue} (${format}) carries a ${fmt(idx, 3)} Venue Bias Index — ${label} (${pct >= 0 ? "+" : ""}${pct}% vs global ${fmt(venueBias.global_format_avg_runs, 0)}-run match average across ${venueBias.matches_played} matches).`;
  }

  if (teamA && teamB) {
    const compare = (
      label: string,
      aVal: number | null,
      bVal: number | null,
      unit: string,
      higherIsBetter = true
    ) => {
      if (aVal === null || bVal === null) return;
      const diff = Number(aVal) - Number(bVal);
      if (Math.abs(diff) < 0.05) {
        edges.push({
          label,
          winner: "Even",
          detail: `${fmt(aVal, 2)} vs ${fmt(bVal, 2)} ${unit}`,
        });
        return;
      }
      const aWins = higherIsBetter ? diff > 0 : diff < 0;
      edges.push({
        label,
        winner: aWins ? teamA.team : teamB.team,
        detail: `${aWins ? teamA.team : teamB.team} leads by ${fmt(Math.abs(diff), 2)} ${unit} (${fmt(aVal, 2)} vs ${fmt(bVal, 2)})`,
      });
    };

    compare("Powerplay Tempo", teamA.pp_rpo, teamB.pp_rpo, "RPO");
    compare("Middle-Overs Control", teamA.mid_rpo, teamB.mid_rpo, "RPO");
    compare("Death-Overs Surge", teamA.death_rpo, teamB.death_rpo, "RPO");
    compare(
      "Phase Shift (Death vs PP)",
      teamA.phase_shift_death_vs_pp,
      teamB.phase_shift_death_vs_pp,
      "RPO delta"
    );
    compare("Dot-Ball Discipline (Mid)", teamA.mid_dot_pct, teamB.mid_dot_pct, "% dots", false);
  }

  const pace = venueStats.find((s) => s.bowler_type === "pace");
  const spin = venueStats.find((s) => s.bowler_type === "spin");

  if (pace && spin) {
    const pRpo = Number(pace.runs_per_over ?? 99);
    const sRpo = Number(spin.runs_per_over ?? 99);
    const pWkt = Number(pace.wicket_pct ?? 0);
    const sWkt = Number(spin.wicket_pct ?? 0);

    if (sRpo + 0.35 < pRpo || sWkt > pWkt + 0.7) {
      bowlingAdvice.push(
        `Spin holds the venue edge here: ${fmt(sRpo, 2)} RPO / ${fmt(sWkt, 2)}% wicket rate vs pace at ${fmt(pRpo, 2)} RPO / ${fmt(pWkt, 2)}%. Prioritize extra spin overs through the middle.`
      );
    } else if (pRpo + 0.35 < sRpo || pWkt > sWkt + 0.7) {
      bowlingAdvice.push(
        `Pace leads at this ground: ${fmt(pRpo, 2)} RPO / ${fmt(pWkt, 2)}% wicket rate vs spin at ${fmt(sRpo, 2)} RPO / ${fmt(sWkt, 2)}%. Back seamers hard in Powerplay and death.`
      );
    } else {
      bowlingAdvice.push(
        `Balanced surface for both disciplines (pace ${fmt(pRpo, 2)} RPO vs spin ${fmt(sRpo, 2)} RPO). Match bowling matchups to individual batters.`
      );
    }
  } else if (pace || spin) {
    const only = pace || spin!;
    bowlingAdvice.push(
      `Only ${only.bowler_type} data is tagged at this venue so far (${only.balls} balls, ${fmt(only.runs_per_over, 2)} RPO, ${fmt(only.wicket_pct, 2)}% wicket rate).`
    );
  }

  if (teamA && teamB) {
    const aShift = Number(teamA.phase_shift_death_vs_mid ?? 0);
    const bShift = Number(teamB.phase_shift_death_vs_mid ?? 0);
    if (aShift > bShift + 0.8) {
      bowlingAdvice.push(
        `${teamA.team} finishes sharply (+${fmt(aShift, 2)} RPO jump into death). Keep primary wicket-takers for overs 16–20.`
      );
    } else if (bShift > aShift + 0.8) {
      bowlingAdvice.push(
        `${teamB.team} finishes sharply (+${fmt(bShift, 2)} RPO jump into death). Keep primary wicket-takers for overs 16–20.`
      );
    }
  }

  const headline =
    teamA && teamB
      ? `${teamA.team} vs ${teamB.team} (${format})`
      : venueStats[0]
      ? `Venue Tactical Profile: ${venueStats[0].venue}`
      : "Select Teams or Venue";

  const aEdges = edges.filter((e) => teamA && e.winner === teamA.team).length;
  const bEdges = edges.filter((e) => teamB && e.winner === teamB.team).length;

  let summary = "Select two teams (and optionally a venue) to generate a pre-calculated tactical plan.";
  if (teamA && teamB) {
    const leader =
      aEdges > bEdges ? teamA.team : bEdges > aEdges ? teamB.team : "Neither side — evenly matched";
    summary = `${teamA.team} (${teamA.innings} inn) vs ${teamB.team} (${teamB.innings} inn) in ${format}. On pre-calculated phase metrics, ${leader} holds the overall edge (${aEdges}–${bEdges} key phase battles).`;
  }

  return { headline, summary, edges, bowlingAdvice, venueContext };
}

export async function synthesizeWithLLM(
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; provider: "gemini" | "openai" } | null> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    const geminiModels = [
      process.env.GEMINI_MODEL || "gemini-3.8-flash",
      "gemini-2.5-flash",
    ];
    for (const model of geminiModels) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              generationConfig: { temperature: 0.35, maxOutputTokens: 450 },
            }),
          }
        );
        if (resp.ok) {
          const json = await resp.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) return { text, provider: "gemini" };
        } else if (resp.status !== 404 && resp.status !== 503 && resp.status !== 429) {
          break;
        }
      } catch {
        // Try next model or fall through cleanly
      }
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.35,
          max_tokens: 450,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return { text, provider: "openai" };
      }
    } catch {
      // Fall through to deterministic engine
    }
  }

  return null;
}

export function activeAIProvider(): "gemini" | "openai" | "engine" {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "engine";
}
