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
          <stop offset="0%" stopColor="#1B3C7F" />
          <stop offset="52%" stopColor="#0C1D42" />
          <stop offset="100%" stopColor="#050B18" />
        </linearGradient>
        <linearGradient id="crease-gold" x1="18" y1="16" x2="46" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E8BC" />
          <stop offset="55%" stopColor="#E6BF5E" />
          <stop offset="100%" stopColor="#B8861E" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#crease-bg)" />
      <rect
        x="5"
        y="5"
        width="54"
        height="54"
        rx="15"
        stroke="url(#crease-gold)"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />

      <path
        d="M14 48C21 44.5 43 44.5 50 48"
        stroke="#F0D589"
        strokeOpacity="0.58"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      <rect x="21" y="21" width="4" height="24" rx="2" fill="#FEFAEE" />
      <rect x="30" y="19" width="4" height="26" rx="2" fill="#FEFAEE" />
      <rect x="39" y="21" width="4" height="24" rx="2" fill="#FEFAEE" />

      <rect x="20" y="16.5" width="11" height="3.2" rx="1.6" fill="url(#crease-gold)" />
      <rect x="33" y="16.5" width="11" height="3.2" rx="1.6" fill="url(#crease-gold)" />

      <path
        d="M13 38C21 34 32 30 45 28"
        stroke="#F0D589"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.78"
        strokeDasharray="3 3"
      />
      <circle cx="47" cy="27.5" r="6.5" fill="url(#crease-gold)" stroke="#FEFAEE" strokeWidth="1.5" />
      <path
        d="M43 24.5C45 27 47.5 28.5 51 29.5"
        stroke="#071128"
        strokeOpacity="0.45"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
