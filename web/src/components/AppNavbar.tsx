"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Compass,
  FlaskConical,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { useTelemetry } from "./TelemetryProvider";
import { CreaseLogo } from "./CreaseLogo";

interface AppNavbarProps {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lastUpdated?: Date | null;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: Radio },
  { href: "/matches", label: "Matches", icon: Trophy },
  { href: "/lab", label: "Lab", icon: FlaskConical },
  { href: "/analytics", label: "Analytics", icon: Target },
  { href: "/players", label: "Players", icon: Users },
  { href: "/matchups", label: "Matchups", icon: Swords },
  { href: "/venues", label: "Venues", icon: MapPin },
  { href: "/predictions", label: "Predict", icon: TrendingUp },
  { href: "/strategy", label: "Strategy", icon: Compass },
  { href: "/analysis", label: "Pacing", icon: BarChart3 },
  { href: "/scout", label: "Scout", icon: Sparkles },
];

export function AppNavbar({ onRefresh, isRefreshing, lastUpdated }: AppNavbarProps) {
  const pathname = usePathname();
  const { setPaletteOpen, activeMatchId } = useTelemetry();
  const dashboardHref = activeMatchId ? `/match/${activeMatchId}` : "/lab";

  return (
    <header className="sticky top-[38px] z-40 h-[62px] border-b border-[#D3DCE8] bg-white/82 backdrop-blur-md dark:border-white/10 dark:bg-[#0A0F1E]/82">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Lockup (Landing + Continuous Loop Animation) */}
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <div className="crease-brand-logo-nav shrink-0 transition-transform duration-200 group-hover:scale-105">
            <CreaseLogo className="h-9 w-9 shrink-0" animated />
          </div>
          <div className="crease-wordmark-enter flex flex-col leading-none">
            <span className="font-display text-[17px] font-bold tracking-[0.04em]">
              <span className="crease-wordmark-shimmer">CREASE</span>
              <span className="crease-dot-loop text-[#0E7490] dark:text-[#22D3EE]">.</span>
            </span>
            <span className="mt-0.5 font-mono text-[8.5px] font-semibold uppercase tracking-[0.22em] text-[#0E7490] dark:text-[#22D3EE]/90">
              Analytics
            </span>
          </div>
        </Link>

        {/* Zone 2: Clean Segmented Tabs */}
        <nav className="hidden items-center gap-1 rounded-lg bg-[#EBF0F7] p-1 lg:flex dark:bg-white/[0.06]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition xl:gap-1.5 xl:px-3 xl:text-[12px] ${
                  active
                    ? "glow-active bg-white text-[#0E7490] dark:bg-[#1E293B] dark:text-[#22D3EE]"
                    : "text-[#475569] hover:text-[#11182C] dark:text-slate-200/60 dark:hover:text-cyan-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#D3DCE8] bg-white px-2.5 text-[12px] text-[#475569] transition hover:border-[#0E7490] hover:text-[#11182C] dark:border-white/12 dark:bg-[#18223D] dark:text-slate-200/70 dark:hover:border-cyan-400/50 dark:hover:text-cyan-50"
            aria-label="Search players, matches, venues"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-[#D3DCE8] bg-[#F4F7FB] px-1 font-mono text-[9.5px] text-[#64748B] sm:inline dark:border-white/12 dark:bg-[#0A0F1E] dark:text-slate-200/55">
              ⌘K
            </kbd>
          </button>

          {lastUpdated && (
            <span className="hidden font-mono text-[10.5px] text-[#64748B] xl:inline dark:text-slate-200/50">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0E7490] px-3 text-[12px] font-semibold text-white transition hover:bg-[#155E75] disabled:opacity-60 dark:bg-cyan-500 dark:text-[#0A0F1E] dark:hover:bg-cyan-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
            </button>
          ) : (
            <Link
              href={dashboardHref}
              className="hidden h-8 items-center rounded-lg bg-[#0E7490] px-3 text-[12px] font-semibold text-white transition hover:bg-[#155E75] sm:inline-flex dark:bg-cyan-500 dark:text-[#0A0F1E]"
            >
              Live Match
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile Compact Nav */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#D3DCE8] bg-[#F4F7FB]/95 px-3 py-1.5 backdrop-blur-md lg:hidden dark:border-white/10 dark:bg-[#0A0F1E]/95 [scrollbar-width:none]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition ${
                active
                  ? "bg-[#0E7490] text-white dark:bg-cyan-500 dark:text-[#0A0F1E]"
                  : "text-[#475569] dark:text-slate-200/60"
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </header>
  );
}
