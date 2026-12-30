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
  { href: "/", label: "Match Center", icon: Radio },
  { href: "/lab", label: "Analytics Lab", icon: FlaskConical },
  { href: "/players", label: "Player Index", icon: Users },
  { href: "/venues", label: "Pitch Reports", icon: MapPin },
  { href: "/analysis", label: "Pacing", icon: BarChart3 },
  { href: "/scout", label: "AI Scout", icon: Sparkles },
];

export function AppNavbar({ onRefresh, isRefreshing, lastUpdated }: AppNavbarProps) {
  const pathname = usePathname();
  const { setPaletteOpen, activeMatchId } = useTelemetry();

  const dashboardHref = activeMatchId ? `/match/${activeMatchId}` : "/lab";

  return (
    <nav className="sticky top-[38px] z-40 h-[60px] border-b border-zinc-200/80 bg-white/80 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/80">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="group flex shrink-0 items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-500">
            C
          </span>
          <span className="text-[16px] font-bold tracking-[-0.04em] text-zinc-900 dark:text-zinc-100">
            CREASE<span className="text-emerald-500">.</span>
          </span>
        </Link>

        {/* Center Nav */}
        <div className="hidden items-center gap-0.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 lg:flex dark:border-zinc-800 dark:bg-zinc-900/70">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[12px] font-medium transition ${
                  active
                    ? "bg-emerald-500 text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12px] text-zinc-500 transition hover:border-emerald-500/50 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-400 dark:hover:text-zinc-100"
            aria-label="Open command palette"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-zinc-300 bg-zinc-100 px-1 py-0.2 font-mono text-[9.5px] text-zinc-500 sm:inline dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
              ⌘K
            </kbd>
          </button>

          {lastUpdated && (
            <span className="hidden font-mono text-[10.5px] text-zinc-500 xl:inline">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[12px] font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
            </button>
          ) : (
            <Link
              href={dashboardHref}
              className="hidden h-8 items-center rounded-lg bg-emerald-500 px-3 text-[12px] font-semibold text-zinc-950 transition hover:bg-emerald-400 sm:inline-flex"
            >
              Open Dashboard
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile Compact Nav */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200 bg-zinc-50/95 px-3 py-1.5 backdrop-blur-xl lg:hidden dark:border-zinc-800 dark:bg-zinc-950/95 [scrollbar-width:none]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition ${
                active
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
