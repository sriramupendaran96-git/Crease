"use client";

import { useId } from "react";

interface CreaseLogoProps {
  className?: string;
  animated?: boolean;
  /** Enables theatrical intro keyframes (stump spring-up, gold arc draw, ball drop) */
  hero?: boolean;
}

export function CreaseLogo({
  className = "h-8 w-8",
  animated = true,
  hero = false,
}: CreaseLogoProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  const badgeBg = `${id}-badge-bg`;
  const sheen = `${id}-sheen`;
  const ambient = `${id}-ambient`;
  const stump = `${id}-stump`;
  const stumpLead = `${id}-stump-lead`;
  const line = `${id}-line`;
  const goldArc = `${id}-gold-arc`;
  const nodeBall = `${id}-node-ball`;
  const nodeClip = `${id}-node-clip`;

  const stumpClass = !animated
    ? undefined
    : hero
    ? "cinema-stump-rise"
    : "crease-stump-loop";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Crease Analytics logo"
    >
      <defs>
        <linearGradient id={badgeBg} x1="4" y1="3" x2="60" y2="61" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162244" />
          <stop offset="52%" stopColor="#0D152C" />
          <stop offset="100%" stopColor="#060913" />
        </linearGradient>
        <linearGradient id={sheen} x1="8" y1="3" x2="40" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={ambient} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(46 18) scale(26)">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={stump} x1="0" y1="18" x2="0" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F0F9FF" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
        <linearGradient id={stumpLead} x1="0" y1="18" x2="0" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#0E7490" />
        </linearGradient>
        <linearGradient id={line} x1="12" y1="49" x2="52" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284C7" stopOpacity="0.2" />
          <stop offset="50%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={goldArc} x1="15" y1="33" x2="48" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="55%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <radialGradient id={nodeBall} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(45.5 14) rotate(45) scale(11.5)">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="55%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#881337" />
        </radialGradient>
        <clipPath id={nodeClip}>
          <circle cx="48" cy="17" r="6.4" />
        </clipPath>
      </defs>

      {/* Elevated Midnight Indigo squircle badge */}
      <rect x="3" y="3" width="58" height="58" rx="15" fill={`url(#${badgeBg})`} />
      <rect x="3" y="3" width="58" height="58" rx="15" fill={`url(#${ambient})`} />
      <rect x="3" y="3" width="58" height="58" rx="15" fill={`url(#${sheen})`} />
      <rect
        x="3.75"
        y="3.75"
        width="56.5"
        height="56.5"
        rx="14.25"
        stroke="#22D3EE"
        strokeOpacity="0.54"
        strokeWidth="1.4"
      />

      {/* Precision grid ticks */}
      <line x1="12" y1="37" x2="52" y2="37" stroke="#94A3B8" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="2 3" />
      <line x1="12" y1="27" x2="40" y2="27" stroke="#94A3B8" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="2 3" />

      {/* Three ascending bars shaped as cricket stumps */}
      <rect
        x="15.5"
        y="33.5"
        width="5.4"
        height="13.5"
        rx="2.7"
        fill={`url(#${stump})`}
        className={stumpClass}
        style={animated ? { animationDelay: hero ? "240ms" : "0ms" } : undefined}
      />
      <rect
        x="25.3"
        y="27"
        width="5.4"
        height="20"
        rx="2.7"
        fill={`url(#${stump})`}
        className={stumpClass}
        style={animated ? { animationDelay: hero ? "360ms" : "240ms" } : undefined}
      />
      <rect
        x="35.1"
        y="21"
        width="5.4"
        height="26"
        rx="2.7"
        fill={`url(#${stumpLead})`}
        className={stumpClass}
        style={animated ? { animationDelay: hero ? "480ms" : "480ms" } : undefined}
      />

      {/* Warm Gold rising telemetry trendline / bails vector */}
      <path
        d="M15.2 29.8L28 22.8L37.8 17.5L46.2 17"
        stroke={`url(#${goldArc})`}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated && hero ? "cinema-arc-draw" : undefined}
      />
      <circle cx="15.2" cy="29.8" r="1.9" fill="#FDE68A" className={animated && hero ? "cinema-ball-drop" : undefined} />
      <circle cx="28" cy="22.8" r="2.1" fill="#FBBF24" className={animated && hero ? "cinema-ball-drop" : undefined} />
      <circle cx="37.8" cy="17.5" r="2.1" fill="#FBBF24" className={animated && hero ? "cinema-ball-drop" : undefined} />

      {/* Laser Electric Cyan popping crease */}
      <line
        x1="11.5"
        y1="50.5"
        x2="52.5"
        y2="50.5"
        stroke={`url(#${line})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Crimson cricket ball as the peak live data node */}
      <circle
        cx="48"
        cy="17"
        r="9"
        stroke="#22D3EE"
        strokeOpacity="0.45"
        strokeWidth="1.2"
        className={animated ? "animate-ripple-ring" : undefined}
      />
      <g className={animated && hero ? "cinema-ball-drop" : undefined}>
        <circle cx="48" cy="17" r="6.4" fill={`url(#${nodeBall})`} />
        <g clipPath={`url(#${nodeClip})`}>
          <path
            d="M41.5 20.8C45.2 17.4 49 15.6 54.8 14.2"
            stroke="#FFFFFF"
            strokeOpacity="0.9"
            strokeWidth="1.15"
            strokeDasharray="1.8 1.6"
            strokeLinecap="round"
            className={animated ? "animate-seam-drift" : undefined}
          />
        </g>
      </g>
    </svg>
  );
}
