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
      className="key-pill relative inline-flex h-9 w-[4.5rem] items-center rounded-full border border-violet-200/90 bg-gradient-to-b from-violet-100 to-white p-1 dark:border-violet-400/30 dark:from-[#24183a] dark:to-[#160e26]"
    >
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full shadow-md transition-all duration-300 ease-out ${
          darkActive
            ? "translate-x-8 bg-gradient-to-br from-violet-400 to-purple-600 text-white shadow-violet-500/40"
            : "translate-x-0 bg-white text-violet-700 shadow-violet-300/70"
        }`}
      >
        {darkActive ? (
          <Moon className="h-3.5 w-3.5" />
        ) : (
          <Sun className="h-3.5 w-3.5" />
        )}
      </span>
      <span className="pointer-events-none absolute right-2 text-violet-400/70 transition-opacity dark:opacity-0">
        <Moon className="h-3 w-3" />
      </span>
      <span className="pointer-events-none absolute left-2 text-violet-300/65 opacity-0 transition-opacity dark:opacity-100">
        <Sun className="h-3 w-3" />
      </span>
    </button>
  );
}
