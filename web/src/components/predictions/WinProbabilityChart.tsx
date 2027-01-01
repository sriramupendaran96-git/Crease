"use client";

import type { ChaseCurvePoint } from "@/lib/cricketPrediction/types";

export function WinProbabilityChart({
  points,
  battingTeam,
  bowlingTeam,
}: {
  points: ChaseCurvePoint[];
  battingTeam: string;
  bowlingTeam: string;
}) {
  if (points.length < 2) return null;
  const w = 560;
  const h = 210;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 28;

  const maxOv = Math.max(points[points.length - 1].over, 1);
  const sx = (ov: number) => padL + (ov / maxOv) * (w - padL - padR);
  const sy = (p: number) => h - padB - (p / 100) * (h - padT - padB);

  const linePts = points.map((pt) => `${sx(pt.over).toFixed(1)},${sy(pt.chaseProb).toFixed(1)}`).join(" ");
  const areaPts = `${sx(points[0].over).toFixed(1)},${sy(0)} ${linePts} ${sx(points[points.length - 1].over).toFixed(1)},${sy(0)}`;

  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono uppercase tracking-wider text-[var(--text-muted)]">
          Chase Win Probability Progression (%)
        </span>
        <span className="text-[var(--text-faint)]">
          Above 50% favours <strong className="text-[#0E7490] dark:text-[#22D3EE]">{battingTeam}</strong> · Below favours <strong className="text-[#B45309] dark:text-[#FBBF24]">{bowlingTeam}</strong>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={padL}
              y1={sy(v)}
              x2={w - padR}
              y2={sy(v)}
              stroke="currentColor"
              strokeOpacity={v === 50 ? 0.35 : 0.1}
              strokeDasharray={v === 50 ? "5 4" : "2 3"}
            />
            <text x={padL - 8} y={sy(v) + 3} textAnchor="end" fontSize="9.5" fill="currentColor" opacity="0.6">
              {v}%
            </text>
          </g>
        ))}
        <polygon points={areaPts} fill="#22D3EE" fillOpacity="0.14" />
        <polyline fill="none" stroke="#22D3EE" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={linePts} />
        {points.map((pt, idx) => (
          <circle
            key={idx}
            cx={sx(pt.over)}
            cy={sy(pt.chaseProb)}
            r={idx === points.length - 1 ? 4.2 : 2.6}
            fill={pt.chaseProb >= 50 ? "#22D3EE" : "#FBBF24"}
          >
            <title>{`Ov ${pt.over}: ${pt.score}/${pt.wickets} — ${pt.chaseProb}% chase`}</title>
          </circle>
        ))}
        <text x={padL} y={h - 6} fontSize="9" fill="currentColor" opacity="0.55">Ov 0</text>
        <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.55">Ov {maxOv}</text>
      </svg>
    </div>
  );
}
