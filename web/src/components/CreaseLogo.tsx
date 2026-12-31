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
          <stop offset="0%" stopColor="#92400E" />
          <stop offset="55%" stopColor="#1C2029" />
          <stop offset="100%" stopColor="#0F1115" />
        </linearGradient>
        <linearGradient id="crease-copper" x1="18" y1="14" x2="46" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#crease-bg)" />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="#F59E0B"
        strokeOpacity="0.52"
        strokeWidth="1.5"
      />

      {/* Three warm ivory stumps */}
      <rect x="21" y="21" width="3.8" height="24" rx="1.9" fill="#FAF8F4" />
      <rect x="30.1" y="18.5" width="3.8" height="26.5" rx="1.9" fill="#FAF8F4" />
      <rect x="39.2" y="21" width="3.8" height="24" rx="1.9" fill="#FAF8F4" />

      {/* Burnt copper bails */}
      <rect x="19.5" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-copper)" />
      <rect x="33" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-copper)" />

      {/* Popping crease in warm amber */}
      <path d="M15 48.5H49" stroke="#F59E0B" strokeOpacity="0.82" strokeWidth="2" strokeLinecap="round" />

      {/* Flying crimson leather ball */}
      <circle cx="47.5" cy="27.5" r="6" fill="#DC2626" stroke="#0F1115" strokeWidth="1.5" />
    </svg>
  );
}
