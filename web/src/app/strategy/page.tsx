import { StrategyHub } from "@/components/strategy/StrategyHub";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Crease Strategy — Team Tactical Intelligence | Crease Analytics",
  description:
    "Explainable cricket team composition, batting order optimization, rule-compliant bowling allocations, matchup intelligence, and tactical scenario simulation.",
};

export default function StrategyPage() {
  return <StrategyHub />;
}
