export function CreaseLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Crease Pulse logo"
    >
      <defs>
        <linearGradient id="crease-accent" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF3621" />
          <stop offset="100%" stopColor="#FF6B35" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="14" fill="#16161B" />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />

      {/* Three crisp stumps */}
      <rect x="21" y="21" width="3.8" height="24" rx="1.9" fill="#F5F5F7" />
      <rect x="30.1" y="18.5" width="3.8" height="26.5" rx="1.9" fill="#F5F5F7" />
      <rect x="39.2" y="21" width="3.8" height="24" rx="1.9" fill="#F5F5F7" />

      {/* Accent bails */}
      <rect x="19.5" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-accent)" />
      <rect x="33" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-accent)" />

      {/* Baseline crease */}
      <path d="M15 48.5H49" stroke="rgba(255,255,255,0.22)" strokeWidth="2" strokeLinecap="round" />

      {/* Flying vermilion ball */}
      <circle cx="47.5" cy="27.5" r="6" fill="url(#crease-accent)" stroke="#16161B" strokeWidth="1.5" />
    </svg>
  );
}
