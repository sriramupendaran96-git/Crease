export function CreaseLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Crease Analytics logo"
    >
      <defs>
        <linearGradient id="crease-bg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B5E3F" />
          <stop offset="100%" stopColor="#0C1311" />
        </linearGradient>
        <linearGradient id="crease-gold" x1="18" y1="14" x2="46" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D49A3A" />
          <stop offset="100%" stopColor="#B7791F" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#crease-bg)" />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="#34D399"
        strokeOpacity="0.4"
        strokeWidth="1.5"
      />

      {/* Three white stumps */}
      <rect x="21" y="21" width="3.8" height="24" rx="1.9" fill="#ECFDF5" />
      <rect x="30.1" y="18.5" width="3.8" height="26.5" rx="1.9" fill="#ECFDF5" />
      <rect x="39.2" y="21" width="3.8" height="24" rx="1.9" fill="#ECFDF5" />

      {/* Championship gold bails */}
      <rect x="19.5" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-gold)" />
      <rect x="33" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-gold)" />

      {/* Popping crease */}
      <path d="M15 48.5H49" stroke="#34D399" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />

      {/* Flying crimson leather ball */}
      <circle cx="47.5" cy="27.5" r="6" fill="#B83232" stroke="#0C1311" strokeWidth="1.5" />
    </svg>
  );
}
