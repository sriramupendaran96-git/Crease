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
          <stop offset="0%" stopColor="#0E7490" />
          <stop offset="55%" stopColor="#1E1B4B" />
          <stop offset="100%" stopColor="#0A0F1E" />
        </linearGradient>
        <linearGradient id="crease-gold" x1="18" y1="14" x2="46" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#crease-bg)" />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="#22D3EE"
        strokeOpacity="0.58"
        strokeWidth="1.5"
      />

      {/* Three crisp stumps */}
      <rect x="21" y="21" width="3.8" height="24" rx="1.9" fill="#F0F9FF" />
      <rect x="30.1" y="18.5" width="3.8" height="26.5" rx="1.9" fill="#F0F9FF" />
      <rect x="39.2" y="21" width="3.8" height="24" rx="1.9" fill="#F0F9FF" />

      {/* Warm gold bails */}
      <rect x="19.5" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-gold)" />
      <rect x="33" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-gold)" />

      {/* Electric cyan popping crease */}
      <path d="M15 48.5H49" stroke="#22D3EE" strokeOpacity="0.88" strokeWidth="2" strokeLinecap="round" />

      {/* Flying crimson leather ball */}
      <circle cx="47.5" cy="27.5" r="6" fill="#E11D48" stroke="#0A0F1E" strokeWidth="1.5" />
    </svg>
  );
}
