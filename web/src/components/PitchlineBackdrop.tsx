export function PitchlineBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Day Stadium background (light mode) — D:\Crease\web\public\stadium-day.jpg */}
      <img
        src="/stadium-day.jpg"
        alt=""
        className="h-full w-full scale-105 object-cover object-center opacity-[0.55] transition-opacity duration-500 dark:opacity-0"
      />
      {/* Night Stadium background (dark mode) — D:\Crease\web\public\stadium-night.jpg */}
      <img
        src="/stadium-night.jpg"
        alt=""
        className="absolute inset-0 h-full w-full scale-105 object-cover object-center opacity-0 transition-opacity duration-500 dark:opacity-[0.65]"
      />

      {/* Light atmospheric veil so stadiums shine clearly while cards remain crisp */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#F4F6F4]/38 via-[#F4F6F4]/50 to-[#EEF2EE]/68 dark:from-[#0C1311]/35 dark:via-[#0C1311]/48 dark:to-[#0A100E]/65" />

      {/* Subtle dotted pitch grain */}
      <div className="cricket-pitch-grain absolute inset-0 opacity-45" />
    </div>
  );
}
