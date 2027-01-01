import { Suspense } from "react";
import { PredictionHub } from "@/components/predictions/PredictionHub";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Crease Predict — Cricket Prediction & Simulation Centre",
  description:
    "Explainable statistical match winner prediction, first-innings score projection, chase probability, player projections, and reproducible Monte Carlo simulation.",
};

export default function PredictionsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </div>
      }
    >
      <PredictionHub />
    </Suspense>
  );
}
