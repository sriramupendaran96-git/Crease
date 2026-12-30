"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Radio, RefreshCw, Users } from "lucide-react";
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
];

export function AppNavbar({ onRefresh, isRefreshing, lastUpdated }: AppNavbarProps) {
  const pathname = usePathname();

  return (
    <nav className="sticky top-0 z-40 border-b border-white/60 bg-white/76 shadow-[0_6px_28px_-18px_rgba(15,23,42,0.3)] backdrop-blur-2xl dark:border-blue-300/15 dark:bg-[#071127]/78">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="group flex items-center gap-2.5">
          <CreaseLogo className="h-9 w-9 shrink-0 drop-shadow-[0_4px_12px_rgba(30,58,138,0.35)] transition duration-200 group-hover:scale-105" />
          <div className="leading-none">
            <span className="block text-base font-extrabold tracking-tight text-blue-950 dark:text-white">
              Crease{" "}
              <span className="bg-gradient-to-r from-blue-700 via-blue-500 to-amber-500 bg-clip-text text-transparent dark:from-blue-300 dark:to-amber-300">
                Pulse
              </span>
            </span>
            <span className="hidden text-[10px] font-medium tracking-wide text-slate-500 sm:block dark:text-blue-200/65">
              Every ball. Every innings. Live.
            </span>
          </div>
        </Link>

        {/* Segmented Center Navigation */}
        <div className="order-3 flex w-full items-center justify-center sm:order-2 sm:w-auto">
          <div className="inline-flex items-center gap-1 rounded-full border border-blue-200/70 bg-blue-50/75 p-1 backdrop-blur-md dark:border-blue-300/15 dark:bg-[#0b1834]/90">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-b from-blue-600 to-blue-900 text-white shadow-[0_4px_12px_-4px_rgba(29,78,216,0.65)] dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                      : "text-blue-950/80 hover:bg-white/80 hover:text-blue-950 dark:text-blue-100/80 dark:hover:bg-blue-500/15 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          {lastUpdated && (
            <span className="hidden text-[10.5px] font-medium text-slate-500 lg:inline dark:text-blue-200/60">
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="key-pill key-pill-active inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-blue-600 to-blue-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:from-blue-500 hover:to-blue-800 disabled:opacity-60 dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {isRefreshing ? "Syncing..." : "Refresh"}
              </span>
            </button>
          )}
          <ThemeToggle />
        </div>
      </div>
    </nav>
  );
}
