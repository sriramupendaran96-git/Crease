export function CricketBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Subtle geometric cricket oval, 30-yard circle, pitch strip & crease lines */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full opacity-[0.07] dark:opacity-[0.085]"
      >
        <defs>
          <radialGradient id="crease-field-glow" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.24" />
            <stop offset="60%" stopColor="#10b981" stopOpacity="0.04" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="crease-seam" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </linearGradient>
        </defs>

        <ellipse cx="720" cy="430" rx="640" ry="380" fill="url(#crease-field-glow)" />

        {/* Boundary rope oval */}
        <ellipse
          cx="720"
          cy="430"
          rx="590"
          ry="345"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          className="text-emerald-500"
        />

        {/* 30-yard fielding circle */}
        <ellipse
          cx="720"
          cy="430"
          rx="320"
          ry="190"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="6 10"
          className="text-emerald-400"
        />

        {/* Center 22-yard pitch rectangle */}
        <rect
          x="700"
          y="335"
          width="40"
          height="190"
          rx="4"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeWidth="1"
          className="text-emerald-300"
        />
        {/* Popping creases */}
        <line
          x1="686"
          y1="355"
          x2="754"
          y2="355"
          stroke="currentColor"
          strokeWidth="1"
          className="text-emerald-300"
        />
        <line
          x1="686"
          y1="505"
          x2="754"
          y2="505"
          stroke="currentColor"
          strokeWidth="1"
          className="text-emerald-300"
        />

        {/* Stumps (top & bottom sets of 3) */}
        {[714, 720, 726].map((x) => (
          <g key={x}>
            <circle cx={x} cy="347" r="1.4" fill="#10b981" />
            <circle cx={x} cy="513" r="1.4" fill="#10b981" />
          </g>
        ))}

        {/* Subtle sweeping ball trajectory / seam arcs */}
        <path
          d="M 160 660 Q 560 120 1280 280"
          fill="none"
          stroke="url(#crease-seam)"
          strokeWidth="1.4"
          strokeDasharray="4 9"
          className="animate-seam-drift"
        />
        <path
          d="M 240 240 Q 740 720 1260 590"
          fill="none"
          stroke="url(#crease-seam)"
          strokeWidth="1"
          strokeDasharray="2 10"
          className="animate-seam-drift-slow"
        />
      </svg>
    </div>
  );
}
