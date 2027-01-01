import { Suspense } from "react";
import { AdvancedAnalyticsHub } from "@/components/AdvancedAnalyticsHub";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Advanced Performance & Tactical Intelligence — Crease Analytics",
  description:
    "Player consistency and volatility, opposition-specific splits, team phase tactics, player contribution analysis, and evidence-based tactical insights.",
};

export default function AdvancedAnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </div>
      }
    >
      <AdvancedAnalyticsHub />
    </Suspense>
  );
}
