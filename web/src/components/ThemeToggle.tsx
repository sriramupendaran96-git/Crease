"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("crease-theme", nextDark ? "dark" : "light");
    } catch {
      // ignore storage restrictions
    }
  };

  const darkActive = mounted && isDark;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={darkActive}
      aria-label={darkActive ? "Switch to light mode" : "Switch to dark mode"}
      title={darkActive ? "Switch to Day Match (Light)" : "Switch to Night Match (Dark)"}
      className="key-pill relative inline-flex h-9 w-[4.5rem] items-center rounded-full border border-slate-200/90 bg-gradient-to-b from-slate-100 to-white p-1 dark:border-white/15 dark:from-[#0f1d2e] dark:to-[#0a1420]"
    >
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full shadow-md transition-all duration-300 ease-out ${
          darkActive
            ? "translate-x-8 bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-emerald-500/40"
            : "translate-x-0 bg-white text-amber-500 shadow-slate-300/80"
        }`}
      >
        {darkActive ? (
          <Moon className="h-3.5 w-3.5" />
        ) : (
          <Sun className="h-3.5 w-3.5" />
        )}
      </span>
      <span className="pointer-events-none absolute right-2 text-slate-400/75 transition-opacity dark:opacity-0">
        <Moon className="h-3 w-3" />
      </span>
      <span className="pointer-events-none absolute left-2 text-amber-300/70 opacity-0 transition-opacity dark:opacity-100">
        <Sun className="h-3 w-3" />
      </span>
    </button>
  );
}
