export function PitchlineBackdrop() {
  return (
    <div
      className="stadium-backdrop-root pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
      aria-hidden="true"
    >
      <div className="stadium-photo-layer" />
      <div className="stadium-veil-layer" />
      <div className="cricket-pitch-grain absolute inset-0 opacity-35" />
    </div>
  );
}
