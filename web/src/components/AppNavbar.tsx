"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, FlaskConical, Radio, RefreshCw, Sparkles, Users } from "lucide-react";
import { CreaseLogo } from "./CreaseLogo";
import { ThemeToggle } from "./ThemeToggle";

interface AppNavbarProps {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lastUpdated?: Date | null;
}

const NAV_ITEMS = [
  { href: "/", label: "Live Center", icon: Radio },
  { href: "/analysis", label: "Pacing & Teams", icon: BarChart3 },
  { href: "/players", label: "Players", icon: Users },
  { href: "/lab", label: "Lab", icon: FlaskConical },
  { href: "/scout", label: "AI Scout", icon: Sparkles },
];

export function AppNavbar({ onRefresh, isRefreshing, lastUpdated }: AppNavbarProps) {
  const pathname = usePathname();

  return (
    <nav className="sticky top-0 z-40 h-[64px] border-b border-[var(--card-border)] bg-[var(--bg)]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="group flex items-center gap-2.5">
          <CreaseLogo className="h-8 w-8 shrink-0 transition duration-200 group-hover:scale-105" />
          <div className="flex items-baseline gap-2 leading-none">
            <span className="text-[15px] font-semibold tracking-[-0.025em] text-[var(--text)]">
              Crease{" "}
              <span className="text-[#ff6a00]">Pulse</span>
            </span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-faint)] sm:inline">
              LIVE
            </span>
          </div>
        </Link>

        {/* Clean Center Pill Navigation */}
        <div className="hidden items-center gap-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-1 md:flex">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[9px] px-3.5 text-[12px] font-medium transition ${
                  active
                    ? "bg-[var(--text)] text-[var(--bg)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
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
          {lastUpdated && (
            <span className="hidden font-mono text-[10.5px] text-[var(--text-faint)] lg:inline">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-gradient-to-r from-[#ff6a00] to-[#ff8c42] px-3.5 text-[12px] font-medium text-white transition hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {isRefreshing ? "Syncing" : "Refresh"}
              </span>
            </button>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile Compact Nav Row */}
      <div className="flex items-center justify-center gap-1 border-b border-[var(--card-border)] bg-[var(--bg)]/90 px-4 py-1.5 backdrop-blur-xl md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[8px] px-3 text-[11px] font-medium transition ${
                active
                  ? "bg-[var(--text)] text-[var(--bg)]"
                  : "text-[var(--text-muted)]"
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
