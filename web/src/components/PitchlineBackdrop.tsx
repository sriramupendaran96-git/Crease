export function PitchlineBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Daylight aerial cricket oval (light mode) */}
      <img
        src="/pitchline/aerial-day.jpg"
        alt=""
        className="h-full w-full scale-105 object-cover opacity-[0.18] transition-opacity duration-500 dark:opacity-0"
      />
      {/* Floodlit night cricket stadium pitch (dark mode) */}
      <img
        src="/pitchline/stadium-night.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 dark:opacity-[0.22]"
      />

      {/* Atmospheric contrast veil matching Pitchline */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#F4F6F4]/78 via-[#F4F6F4]/86 to-[#EEF2EE]/94 dark:from-[#0C1311]/78 dark:via-[#0C1311]/88 dark:to-[#0A100E]/96" />

      {/* Subtle dotted pitch grain overlay */}
      <div className="cricket-pitch-grain absolute inset-0 opacity-75" />

      {/* Low-opacity cricket oval geometry, stitched seam & grandstand silhouette */}
      <svg
        viewBox="0 0 1440 900"
        className="absolute inset-0 h-full w-full opacity-[0.05] dark:opacity-[0.065]"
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
        <rect
          x="704"
          y="378"
          width="32"
          height="104"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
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
        {/* Minimalist grandstand silhouette & floodlight towers */}
        <g className="fill-[#1B5E3F] dark:fill-emerald-200">
          <path
            d="M0 900 L0 845 Q240 818 460 830 L520 808 L920 808 L980 830 Q1200 818 1440 845 L1440 900 Z"
            opacity="0.55"
          />
          <rect x="196" y="715" width="4" height="115" opacity="0.7" />
          <rect x="180" y="704" width="36" height="12" rx="2" opacity="0.7" />
          <rect x="1240" y="715" width="4" height="115" opacity="0.7" />
          <rect x="1224" y="704" width="36" height="12" rx="2" opacity="0.7" />
        </g>
      </svg>
    </div>
  );
}
