"use client";

import { useEffect, useState } from "react";
import { CreaseLogo } from "./CreaseLogo";

interface CreaseBrandLoaderProps {
  /**
   * "splash": plays landing + loop on full page load, then fades out cleanly.
   * "route": stays visible in continuous loop during route transitions (app/loading.tsx).
   */
  variant?: "splash" | "route";
}

export function CreaseBrandLoader({ variant = "route" }: CreaseBrandLoaderProps) {
  const [phase, setPhase] = useState<"visible" | "fading" | "hidden">("visible");

  useEffect(() => {
    if (variant !== "splash") return;
    const fadeTimer = setTimeout(() => setPhase("fading"), 950);
    const hideTimer = setTimeout(() => setPhase("hidden"), 1320);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [variant]);

  if (variant === "splash" && phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-label="Crease Analytics"
      className={`fixed inset-0 z-[90] flex items-center justify-center bg-[#F4F7FB]/92 backdrop-blur-xl transition-opacity duration-300 dark:bg-[#070B16]/94 ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* Strictly ONLY the logo and CREASE Analytics wordmark */}
      <div className="flex items-center gap-4 select-none">
        <div className="crease-brand-logo-hero">
          <CreaseLogo className="h-16 w-16 sm:h-[72px] sm:w-[72px]" animated />
        </div>
        <div className="crease-wordmark-enter flex flex-col leading-none">
          <span className="font-display text-[30px] font-bold tracking-[0.04em] sm:text-[36px]">
            <span className="crease-wordmark-shimmer">CREASE</span>
            <span className="crease-dot-loop text-[#0E7490] dark:text-[#22D3EE]">.</span>
          </span>
          <span className="mt-1 font-mono text-[11px] font-semibold uppercase tracking-[0.32em] text-[#0E7490] sm:text-[12px] dark:text-[#22D3EE]/90">
            Analytics
          </span>
        </div>
      </div>
    </div>
  );
}
