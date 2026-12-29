export function CreaseLogo({ className = "h-12 w-12" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Crease Pulse logo"
    >
      <defs>
        <linearGradient id="crease-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="52%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#091530" />
        </linearGradient>
        <linearGradient id="crease-gold" x1="18" y1="16" x2="46" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      {/* Rounded stadium crest */}
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#crease-bg)" />
      <rect
        x="5"
        y="5"
        width="54"
        height="54"
        rx="15"
        stroke="rgba(253,230,138,0.38)"
        strokeWidth="1.5"
      />

      {/* Crease baseline arc */}
      <path
        d="M14 48C21 44.5 43 44.5 50 48"
        stroke="rgba(253,230,138,0.5)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Three stumps */}
      <rect x="21" y="21" width="4" height="24" rx="2" fill="#FFFFFF" />
      <rect x="30" y="19" width="4" height="26" rx="2" fill="#FFFFFF" />
      <rect x="39" y="21" width="4" height="24" rx="2" fill="#FFFFFF" />

      {/* Bails */}
      <rect x="20" y="16.5" width="11" height="3.2" rx="1.6" fill="url(#crease-gold)" />
      <rect x="33" y="16.5" width="11" height="3.2" rx="1.6" fill="url(#crease-gold)" />

      {/* Dynamic flying cricket ball & gold motion arc */}
      <path
        d="M13 38C21 34 32 30 45 28"
        stroke="#FCD34D"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.8"
        strokeDasharray="3 3"
      />
      <circle cx="47" cy="27.5" r="6.5" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.6" />
      <path
        d="M43 24.5C45 27 47.5 28.5 51 29.5"
        stroke="#FEF3C7"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
