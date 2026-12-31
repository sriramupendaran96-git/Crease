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
          <stop offset="0%" stopColor="#16213E" />
          <stop offset="55%" stopColor="#0E1730" />
          <stop offset="100%" stopColor="#060A14" />
        </linearGradient>
        <linearGradient id="crease-swoosh" x1="12" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="48%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        <radialGradient id="crease-ball" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32.5 25) rotate(48) scale(19)">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="55%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#881337" />
        </radialGradient>
        <linearGradient id="crease-seam" x1="25" y1="36" x2="46" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <clipPath id="crease-ball-clip">
          <circle cx="36" cy="30" r="12" />
        </clipPath>
      </defs>

      {/* Midnight Indigo rounded badge */}
      <rect x="3" y="3" width="58" height="58" rx="15" fill="url(#crease-bg)" />
      <rect
        x="3.75"
        y="3.75"
        width="56.5"
        height="56.5"
        rx="14.25"
        stroke="#22D3EE"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />

      {/* Dynamic "C" kinetic motion swoosh wrapping the ball */}
      <path
        d="M39 11.5C28.8 9.2 17.8 14.3 13.6 24.4C9.5 34.2 13.6 45.8 23.1 51.1C33.1 56.7 46 53.3 52 43.7C53.2 41.8 54 39.7 54.4 37.6C51.6 43.5 45.2 47.4 38.1 47C29 46.5 21.8 39 21.8 29.8C21.8 20.8 28.9 13.4 38 13.1C38.4 13.1 38.7 13.1 39 13.1C39.9 13.1 40.3 11.8 39 11.5Z"
        fill="url(#crease-swoosh)"
      />
      {/* Upper-left flame speed accent */}
      <path
        d="M17.5 19.5C15.2 22.8 14.1 26.8 14.5 30.8C15.3 25.8 18.1 21.3 22.4 18.3C20.5 18.4 18.8 18.8 17.5 19.5Z"
        fill="#67E8F9"
        fillOpacity="0.9"
      />

      {/* Tilted cricket ball */}
      <circle cx="36" cy="30" r="12" fill="url(#crease-ball)" />
      <g clipPath="url(#crease-ball-clip)">
        {/* Subtle specular highlight */}
        <ellipse cx="31.5" cy="23.5" rx="6" ry="3.5" transform="rotate(-24 31.5 23.5)" fill="#FFFFFF" fillOpacity="0.22" />
        {/* Crisp tilted Warm Gold double seam */}
        <path
          d="M23 36.2C29.5 30.2 37.5 26.4 49 23.8"
          stroke="url(#crease-seam)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M23.5 39.2C30.2 33.4 38.2 29.7 49.4 27.1"
          stroke="#FFFFFF"
          strokeOpacity="0.88"
          strokeWidth="1.2"
          strokeDasharray="2.2 2"
          strokeLinecap="round"
        />
        <path
          d="M22.2 33.4C28.8 27.2 36.8 23.3 48.2 20.6"
          stroke="#FFFFFF"
          strokeOpacity="0.88"
          strokeWidth="1.2"
          strokeDasharray="2.2 2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="36" cy="30" r="12" stroke="#22D3EE" strokeOpacity="0.32" strokeWidth="0.9" />
    </svg>
  );
}
