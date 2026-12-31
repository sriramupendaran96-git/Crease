export function PitchlineBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Original Day Stadium background (light mode) */}
      <img
        src="/stadium-day.jpg"
        alt=""
        className="h-full w-full scale-105 object-cover object-center opacity-[0.26] transition-opacity duration-500 dark:opacity-0"
      />
      {/* Original Night Stadium background (dark mode) */}
      <img
        src="/stadium-night.jpg"
        alt=""
        className="absolute inset-0 h-full w-full scale-105 object-cover object-center opacity-0 transition-opacity duration-500 dark:opacity-[0.34]"
      />

      {/* Balanced veil keeping stadium visible while ensuring crisp card contrast */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#F4F6F4]/68 via-[#F4F6F4]/78 to-[#EEF2EE]/88 dark:from-[#0C1311]/64 dark:via-[#0C1311]/74 dark:to-[#0A100E]/86" />

      {/* Subtle dotted pitch grain */}
      <div className="cricket-pitch-grain absolute inset-0 opacity-60" />

      {/* Faint oval boundary & seam arc */}
      <svg
        viewBox="0 0 1440 900"
        className="absolute inset-0 h-full w-full opacity-[0.045] dark:opacity-[0.06]"
        preserveAspectRatio="xMidYMid slice"
      >
        <ellipse
          cx="720"
          cy="430"
          rx="560"
          ry="340"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-[#1B5E3F] dark:text-emerald-300"
        />
        <ellipse
          cx="720"
          cy="430"
          rx="250"
          ry="160"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="8 8"
          className="text-[#1B5E3F] dark:text-emerald-300"
        />
        <path
          d="M 180 760 Q 720 650 1260 760"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeDasharray="5 7"
          className="animate-seam-drift text-[#B83232] dark:text-emerald-200"
        />
      </svg>
    </div>
  );
}
