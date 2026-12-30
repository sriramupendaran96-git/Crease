"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(true);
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
      title={darkActive ? "Light mode" : "Dark mode"}
      className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)] transition hover:border-[var(--card-border-hover)] hover:text-[var(--text)]"
    >
      {darkActive ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
    </button>
  );
}
