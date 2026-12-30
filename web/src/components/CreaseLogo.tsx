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
        <linearGradient id="crease-spark" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF6A00" />
          <stop offset="100%" stopColor="#FF8C42" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="14" fill="#181A23" />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="#2A2E3F"
        strokeWidth="1.5"
      />

      <rect x="21" y="21" width="3.8" height="24" rx="1.9" fill="#F1F5F9" />
      <rect x="30.1" y="18.5" width="3.8" height="26.5" rx="1.9" fill="#F1F5F9" />
      <rect x="39.2" y="21" width="3.8" height="24" rx="1.9" fill="#F1F5F9" />

      <rect x="19.5" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-spark)" />
      <rect x="33" y="16" width="11.5" height="3" rx="1.5" fill="url(#crease-spark)" />

      <path d="M15 48.5H49" stroke="#2A2E3F" strokeWidth="2" strokeLinecap="round" />

      <circle cx="47.5" cy="27.5" r="6" fill="url(#crease-spark)" stroke="#181A23" strokeWidth="1.5" />
    </svg>
  );
}
