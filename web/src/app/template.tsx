"use client";

import { usePathname } from "next/navigation";

interface TransitionProfile {
  className: string;
  beamGradient: string;
}

function getTransitionProfile(pathname: string | null): TransitionProfile {
  const path = pathname || "/";

  if (path.startsWith("/matches") || path.startsWith("/match/")) {
    return {
      className: "mod-enter-matches",
      beamGradient: "linear-gradient(90deg, #D97706, #FBBF24, #22D3EE)",
    };
  }
  if (path.startsWith("/lab")) {
    return {
      className: "mod-enter-lab",
      beamGradient: "linear-gradient(90deg, #0E7490, #22D3EE, #38BDF8)",
    };
  }
  if (path.startsWith("/analytics")) {
    return {
      className: "mod-enter-analytics",
      beamGradient: "linear-gradient(90deg, #4F46E5, #22D3EE, #0E7490)",
    };
  }
  if (path.startsWith("/players")) {
    return {
      className: "mod-enter-players",
      beamGradient: "linear-gradient(90deg, #22D3EE, #06B6D4, #FBBF24)",
    };
  }
  if (path.startsWith("/matchups")) {
    return {
      className: "mod-enter-matchups",
      beamGradient: "linear-gradient(90deg, #E11D48, #FB7185, #22D3EE)",
    };
  }
  if (path.startsWith("/venues")) {
    return {
      className: "mod-enter-venues",
      beamGradient: "linear-gradient(90deg, #B45309, #FBBF24, #0E7490)",
    };
  }
  if (path.startsWith("/predictions")) {
    return {
      className: "mod-enter-predict",
      beamGradient: "linear-gradient(90deg, #0E7490, #22D3EE, #FBBF24)",
    };
  }
  if (path.startsWith("/analysis")) {
    return {
      className: "mod-enter-pacing",
      beamGradient: "linear-gradient(90deg, #0891B2, #22D3EE, #818CF8)",
    };
  }
  if (path.startsWith("/scout")) {
    return {
      className: "mod-enter-scout",
      beamGradient: "linear-gradient(90deg, #22D3EE, #FBBF24, #22D3EE)",
    };
  }
  return {
    className: "mod-enter-overview",
    beamGradient: "linear-gradient(90deg, #0E7490, #22D3EE, #FBBF24)",
  };
}

/**
 * Re-mounts on every route navigation (Next.js App Router convention) while
 * keeping persistent layout chrome (LiveTelemetryBar, CommandPalette, AskAiDrawer)
 * mounted in layout.tsx.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const profile = getTransitionProfile(pathname);

  return (
    <>
      <div
        key={`beam-${pathname}`}
        className="mod-transition-beam"
        style={{ backgroundImage: profile.beamGradient }}
        aria-hidden="true"
      />
      <div key={`mod-${pathname}`} className={`mod-transition ${profile.className}`}>
        {children}
      </div>
    </>
  );
}
