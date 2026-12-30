import { ScoutDashboard } from "@/components/ScoutDashboard";

export const metadata = {
  title: "AI Scout — Crease Pulse",
  description:
    "Plain-English scouting reports, tactical matchups, and Q&A powered by pre-calculated Supabase views.",
};

export default function ScoutPage() {
  return <ScoutDashboard />;
}
