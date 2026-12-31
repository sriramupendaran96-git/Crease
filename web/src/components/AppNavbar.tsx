"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FlaskConical,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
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
  { href: "/lab", label: "Run Rates & Lab", icon: FlaskConical },
  { href: "/players", label: "Players", icon: Users },
  { href: "/venues", label: "Pitch Reports", icon: MapPin },
  { href: "/analysis", label: "Pacing", icon: BarChart3 },
  { href: "/scout", label: "AI Scout", icon: Sparkles },
];

export function AppNavbar({ onRefresh, isRefreshing, lastUpdated }: AppNavbarProps) {
  const pathname = usePathname();
  const { setPaletteOpen, activeMatchId } = useTelemetry();
  const dashboardHref = activeMatchId ? `/match/${activeMatchId}` : "/lab";

  return (
    <header className="sticky top-[38px] z-40 h-[62px] border-b border-[#DFD6C7] bg-white/82 backdrop-blur-md dark:border-white/10 dark:bg-[#0F1115]/82">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand */}
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <CreaseLogo className="h-8 w-8 shrink-0 transition duration-200 group-hover:scale-105" />
          <div className="leading-none">
            <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-[#161920] dark:text-amber-50">
              Crease{" "}
              <span className="text-[#B45309] dark:text-amber-400">Analytics</span>
            </span>
          </div>
        </Link>

        {/* Zone 2: Clean Segmented Tabs */}
        <nav className="hidden items-center gap-1 rounded-lg bg-[#F3EFE7] p-1 lg:flex dark:bg-white/[0.06]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-medium transition ${
                  active
                    ? "glow-active bg-white text-[#B45309] dark:bg-[#222732] dark:text-[#F59E0B]"
                    : "text-[#57534E] hover:text-[#161920] dark:text-stone-200/60 dark:hover:text-amber-50"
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
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#DFD6C7] bg-white px-2.5 text-[12px] text-[#57534E] transition hover:border-[#B45309] hover:text-[#161920] dark:border-white/12 dark:bg-[#1C2029] dark:text-stone-200/70 dark:hover:border-amber-400/50 dark:hover:text-amber-50"
            aria-label="Search players, matches, venues"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-[#DFD6C7] bg-[#FAF8F4] px-1 font-mono text-[9.5px] text-[#78716C] sm:inline dark:border-white/12 dark:bg-[#0F1115] dark:text-stone-200/55">
              ⌘K
            </kbd>
          </button>

          {lastUpdated && (
            <span className="hidden font-mono text-[10.5px] text-[#78716C] xl:inline dark:text-stone-200/50">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#B45309] px-3 text-[12px] font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-60 dark:bg-amber-500 dark:text-[#0F1115] dark:hover:bg-amber-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
            </button>
          ) : (
            <Link
              href={dashboardHref}
              className="hidden h-8 items-center rounded-lg bg-[#B45309] px-3 text-[12px] font-semibold text-white transition hover:bg-[#92400E] sm:inline-flex dark:bg-amber-500 dark:text-[#0F1115]"
            >
              Live Match
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile Compact Nav */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DFD6C7] bg-[#FAF8F4]/95 px-3 py-1.5 backdrop-blur-md lg:hidden dark:border-white/10 dark:bg-[#0F1115]/95 [scrollbar-width:none]">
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
                  ? "bg-[#B45309] text-white dark:bg-amber-500 dark:text-[#0F1115]"
                  : "text-[#57534E] dark:text-stone-200/60"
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
