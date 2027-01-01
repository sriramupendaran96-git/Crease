"use client";

import { useCallback, useEffect, useState } from "react";
import { CreaseLogo } from "./CreaseLogo";

interface CreaseBrandLoaderProps {
  /**
   * "splash": Netflix/YouTube-style cinematic launch intro on full page load,
   *           zooms forward and dissolves cleanly into the app (~2.45s). Click/key skips.
   * "route": plays entrance and loops continuously during route transitions (app/loading.tsx).
   */
  variant?: "splash" | "route";
}

export function CreaseBrandLoader({ variant = "route" }: CreaseBrandLoaderProps) {
  const [phase, setPhase] = useState<"visible" | "exiting" | "hidden">("visible");

  const dismiss = useCallback(() => {
    if (variant !== "splash") return;
    setPhase((cur) => (cur === "visible" ? "exiting" : cur));
  }, [variant]);

  useEffect(() => {
    if (variant !== "splash") return;
    const exitTimer = setTimeout(() => setPhase("exiting"), 1980);
    const hideTimer = setTimeout(() => setPhase("hidden"), 2460);

    const onKey = () => dismiss();
    window.addEventListener("keydown", onKey, { once: true });

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(hideTimer);
      window.removeEventListener("keydown", onKey);
    };
  }, [variant, dismiss]);

  // Ensure unmount after manual click skip
  useEffect(() => {
    if (variant !== "splash" || phase !== "exiting") return;
    const t = setTimeout(() => setPhase("hidden"), 480);
    return () => clearTimeout(t);
  }, [variant, phase]);

  if (variant === "splash" && phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-label="Crease Analytics"
      onClick={variant === "splash" ? dismiss : undefined}
      className={`fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[#F4F7FB] transition-opacity duration-500 dark:bg-[#050812] ${
        phase === "exiting" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* Ambient cinematic floodlights (subtle Midnight Indigo / Electric Cyan / Warm Gold wash) */}
      <div
        aria-hidden="true"
        className="cinema-floodlight pointer-events-none absolute -top-32 left-1/2 h-[520px] w-[780px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(14,116,144,0.22),transparent_68%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(34,211,238,0.26),rgba(79,70,229,0.12)_45%,transparent_72%)]"
      />
      <div
        aria-hidden="true"
        className="cinema-floodlight pointer-events-none absolute -bottom-40 left-1/2 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(217,119,6,0.14),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(251,191,36,0.14),transparent_70%)]"
      />

      {/* Horizontal laser energy streak (Netflix-style ribbon reveal) */}
      <div
        aria-hidden="true"
        className="cinema-beam pointer-events-none absolute left-1/2 top-1/2 h-[2px] w-[68vw] max-w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-[#0E7490] to-transparent shadow-[0_0_24px_rgba(34,211,238,0.9)] dark:via-[#22D3EE]"
      />
      <div
        aria-hidden="true"
        className="cinema-beam pointer-events-none absolute left-1/2 top-1/2 h-[1px] w-[42vw] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-[#FBBF24] to-transparent opacity-80"
        style={{ animationDelay: "120ms" }}
      />

      {/* Expanding shockwave rings centered behind the lockup */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute h-36 w-36 rounded-full border border-[#0E7490]/40 dark:border-[#22D3EE]/50 ${
          variant === "route" ? "cinema-shockwave" : "cinema-shockwave-once"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute h-36 w-36 rounded-full border border-[#D97706]/30 dark:border-[#FBBF24]/35 ${
          variant === "route" ? "cinema-shockwave" : "cinema-shockwave-once"
        }`}
        style={{ animationDelay: "520ms" }}
      />

      {/* Strictly ONLY the Logo and CREASE. Analytics name — zooms forward on exit */}
      <div
        className={`relative z-10 flex select-none flex-col items-center gap-5 sm:flex-row sm:gap-6 ${
          phase === "exiting" ? "cinema-zoom-exit" : ""
        }`}
      >
        <div className="cinema-logo-hero">
          <CreaseLogo
            className="h-24 w-24 sm:h-28 sm:w-28"
            animated
            hero
          />
        </div>

        <div className="flex flex-col items-center leading-none sm:items-start">
          <span className="cinema-word-unfold font-display text-[42px] font-bold sm:text-[58px]">
            <span className="crease-wordmark-shimmer">CREASE</span>
            <span className="crease-dot-loop text-[#0E7490] dark:text-[#22D3EE]">.</span>
          </span>
          <span className="cinema-sub-reveal mt-1.5 font-mono text-[12px] font-semibold uppercase text-[#0E7490] sm:text-[14px] dark:text-[#22D3EE]">
            Analytics
          </span>
        </div>
      </div>
    </div>
  );
}
