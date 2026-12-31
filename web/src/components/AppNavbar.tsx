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
    <header className="sticky top-[38px] z-40 h-[62px] border-b border-[#D4DDD7] bg-white/82 backdrop-blur-md dark:border-white/10 dark:bg-[#0C1311]/82">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand */}
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1B5E3F] font-mono text-xs font-bold text-white shadow-sm dark:bg-emerald-500 dark:text-[#0C1311]">
            PL
          </span>
          <div className="leading-none">
            <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-[#111D18] dark:text-emerald-50">
              Pitchline
            </span>
            <span className="ml-1.5 hidden font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#4F6159] sm:inline dark:text-emerald-100/50">
              by CREASE
            </span>
          </div>
        </Link>

        {/* Zone 2: Clean Segmented Tabs */}
        <nav className="hidden items-center gap-1 rounded-lg bg-[#EAEFEA] p-1 lg:flex dark:bg-white/[0.06]">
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
                    ? "bg-white text-[#111D18] shadow-xs dark:bg-[#1E2B26] dark:text-emerald-50"
                    : "text-[#4F6159] hover:text-[#111D18] dark:text-emerald-100/60 dark:hover:text-emerald-50"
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
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#D4DDD7] bg-white px-2.5 text-[12px] text-[#4F6159] transition hover:border-[#1B5E3F] hover:text-[#111D18] dark:border-white/12 dark:bg-[#18231F] dark:text-emerald-100/70 dark:hover:border-emerald-400/50 dark:hover:text-emerald-50"
            aria-label="Search players, matches, venues"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-[#D4DDD7] bg-[#F4F6F4] px-1 font-mono text-[9.5px] text-[#5A6D64] sm:inline dark:border-white/12 dark:bg-[#0C1311] dark:text-emerald-100/55">
              ⌘K
            </kbd>
          </button>

          {lastUpdated && (
            <span className="hidden font-mono text-[10.5px] text-[#5A6D64] xl:inline dark:text-emerald-100/50">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1B5E3F] px-3 text-[12px] font-semibold text-white transition hover:bg-[#154A31] disabled:opacity-60 dark:bg-emerald-500 dark:text-[#0C1311] dark:hover:bg-emerald-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
            </button>
          ) : (
            <Link
              href={dashboardHref}
              className="hidden h-8 items-center rounded-lg bg-[#1B5E3F] px-3 text-[12px] font-semibold text-white transition hover:bg-[#154A31] sm:inline-flex dark:bg-emerald-500 dark:text-[#0C1311]"
            >
              Live Match
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile Compact Nav */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#D4DDD7] bg-[#F4F6F4]/95 px-3 py-1.5 backdrop-blur-md lg:hidden dark:border-white/10 dark:bg-[#0C1311]/95 [scrollbar-width:none]">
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
                  ? "bg-[#1B5E3F] text-white dark:bg-emerald-500 dark:text-[#0C1311]"
                  : "text-[#4F6159] dark:text-emerald-100/60"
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
