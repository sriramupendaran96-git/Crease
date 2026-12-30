import { LabDashboard } from "@/components/LabDashboard";

export const metadata = {
  title: "Analytics Lab — Crease Pulse",
  description:
    "BPD vs BPB scatter, Venue & Toss Bias Index, Context-Adjusted Impact Score, Dismissal Breakdown, Rolling Form, and Similarity Scouting.",
};

export default function LabPage() {
  return <LabDashboard />;
}
