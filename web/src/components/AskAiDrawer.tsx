"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";
import type { MetricChip } from "@/lib/tacticalEngine";

interface DrawerMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  metrics?: MetricChip[];
  rows?: Record<string, unknown>[];
  durationMs?: number;
  failedQuestion?: string;
  mode?: "scout" | "sql";
  isError?: boolean;
}

const STARTER_QUESTIONS = [
  "Which team had the best death bowling in IPL 2026?",
  "Who rotates strike best in T20?",
  "Fastest boundary hitters by BPB in ODI",
  "Hardest batters to dismiss by BPD",
  "Pace vs spin at Adelaide Oval",
];

const INITIAL_MESSAGE: DrawerMessage = {
  id: "welcome",
  role: "assistant",
  text: "Ask anything about players, teams, venues, phase pacing, matchups, or match results while you explore your charts underneath.",
};

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function fetchWithAutoRetry(
  url: string,
  init: RequestInit,
  onRetrying: () => void
): Promise<Response> {
  const transient = (status: number) =>
    status === 429 || status === 500 || status === 502 || status === 503 || status === 504;

  try {
    const resp = await fetch(url, init);
    if (!transient(resp.status)) return resp;
    onRetrying();
    await new Promise((r) => setTimeout(r, 900));
    return await fetch(url, init);
  } catch {
    onRetrying();
    await new Promise((r) => setTimeout(r, 900));
    return await fetch(url, init);
  }
}

export function AskAiDrawer() {
  const {
    aiDrawerOpen,
    setAiDrawerOpen,
    pendingAiPrompt,
    clearPendingAiPrompt,
  } = useTelemetry();

  const [format, setFormat] = useState<"T20" | "ODI" | "TEST">("T20");
  const [chatMode, setChatMode] = useState<"scout" | "sql">("scout");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [messages, setMessages] = useState<DrawerMessage[]>([INITIAL_MESSAGE]);

  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (aiDrawerOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 220);
      return () => clearTimeout(t);
    }
  }, [aiDrawerOpen]);

  const runQuery = useCallback(
    async (question: string, modeOverride?: "scout" | "sql", skipUserBubble = false) => {
      const trimmed = question.trim();
      const activeMode = modeOverride ?? chatMode;
      if (!trimmed || loading) return;

      setInput("");
      if (!skipUserBubble) {
        setMessages((prev) => [
          ...prev,
          { id: makeId(), role: "user", text: trimmed, mode: activeMode },
        ]);
      }

      setLoading(true);
      setRetrying(false);

      try {
        const endpoint = activeMode === "sql" ? "/api/ask-crease" : "/api/scout";
        const body =
          activeMode === "sql"
            ? JSON.stringify({ question: trimmed })
            : JSON.stringify({ question: trimmed, format });

        const resp = await fetchWithAutoRetry(
          endpoint,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
          },
          () => setRetrying(true)
        );

        const json = await resp.json().catch(() => ({}));

        if (!resp.ok) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              role: "assistant",
              text:
                json?.error ||
                "We hit a temporary hiccup reaching Crease AI. Click retry to run your question again.",
              isError: true,
              failedQuestion: trimmed,
              mode: activeMode,
            },
          ]);
          return;
        }

        if (activeMode === "sql") {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              role: "assistant",
              text: `Returned ${json.rowCount ?? 0} matching result(s).`,
              rows: Array.isArray(json.rows) ? json.rows : [],
              mode: activeMode,
            },
          ]);
          return;
        }

        const isBusyFallback =
          typeof json.answer === "string" &&
          json.answer.toLowerCase().includes("temporarily busy");

        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: "assistant",
            text: json.answer || "Unable to generate a response right now.",
            metrics: Array.isArray(json.metrics) ? json.metrics : undefined,
            rows: Array.isArray(json.rows) ? json.rows : undefined,
            durationMs: typeof json.durationMs === "number" ? json.durationMs : undefined,
            isError: isBusyFallback,
            failedQuestion: isBusyFallback ? trimmed : undefined,
            mode: activeMode,
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: "assistant",
            text: "Connection interrupted after an automatic retry. Check your network and try again.",
            isError: true,
            failedQuestion: trimmed,
            mode: activeMode,
          },
        ]);
      } finally {
        setLoading(false);
        setRetrying(false);
      }
    },
    [chatMode, format, loading]
  );

  // Trigger query automatically if opened via openAiWithPrompt(...)
  useEffect(() => {
    if (aiDrawerOpen && pendingAiPrompt) {
      const q = pendingAiPrompt;
      clearPendingAiPrompt();
      void runQuery(q);
    }
  }, [aiDrawerOpen, pendingAiPrompt, clearPendingAiPrompt, runQuery]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runQuery(input);
  };

  const handleRetry = (msg: DrawerMessage) => {
    if (!msg.failedQuestion || loading) return;
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    void runQuery(msg.failedQuestion, msg.mode, true);
  };

  return (
    <>
      {/* 1) Fixed Floating Action Button (FAB) */}
      {!aiDrawerOpen && (
        <button
          type="button"
          onClick={() => setAiDrawerOpen(true)}
          aria-label="Open Ask AI tactical drawer"
          className="glow-active group fixed bottom-6 right-6 z-50 inline-flex items-center gap-2.5 rounded-full border border-[#0E7490]/60 bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 py-3.5 text-[14px] font-semibold text-white shadow-[0_10px_30px_-8px_rgba(14,116,144,0.65)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(34,211,238,0.75)] dark:border-[#22D3EE]/60 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Sparkles className="h-4.5 w-4.5 transition-transform duration-200 group-hover:rotate-12" />
          <span>Ask AI</span>
        </button>
      )}

      {/* 2) Subtle Backdrop (preserves charts/tables underneath) */}
      <div
        onClick={() => setAiDrawerOpen(false)}
        aria-hidden="true"
        className={`fixed inset-0 z-[65] bg-black/25 backdrop-blur-[2px] transition-opacity duration-300 dark:bg-black/45 ${
          aiDrawerOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* 3) Slide-Over Tactical Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Ask Crease AI Tactical Drawer"
        className={`fixed inset-y-0 right-0 z-[70] flex w-full max-w-[540px] flex-col border-l border-[var(--card-border)] bg-[var(--bg-soft)]/96 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out ${
          aiDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header with generous padding */}
        <div className="shrink-0 border-b border-[var(--card-border)] px-6 py-5 sm:px-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Crease AI</span>
              </div>
              <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                Ask Crease
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                Explore instant answers while your dashboard stays live beside you.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMessages([INITIAL_MESSAGE])}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] p-2 text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setAiDrawerOpen(false)}
                aria-label="Close Ask AI drawer"
                className="rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] p-2 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Controls: Mode + Format + Quick Tactical Shortcuts */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] p-1">
              <button
                type="button"
                onClick={() => setChatMode("scout")}
                className={`rounded-[7px] px-3 py-1 text-[11.5px] font-medium transition ${
                  chatMode === "scout"
                    ? "bg-[#0E7490]/15 text-[#0E7490] dark:text-[#22D3EE]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                Quick Scout
              </button>
              <button
                type="button"
                onClick={() => setChatMode("sql")}
                className={`rounded-[7px] px-3 py-1 text-[11.5px] font-medium transition ${
                  chatMode === "sql"
                    ? "bg-gradient-to-r from-[#0E7490] to-[#0891B2] text-white"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                Deep Query
              </button>
            </div>

            <div className="flex items-center gap-1">
              {(["T20", "ODI", "TEST"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-[8px] border px-2.5 py-1 font-mono text-[10.5px] font-medium transition ${
                    format === f
                      ? "border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                      : "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/scout"
              onClick={() => setAiDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <UserCheck className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
              Scouting Report
            </Link>
            <Link
              href="/scout?tab=matchup"
              onClick={() => setAiDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <Swords className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
              Tactical Matchup
            </Link>
          </div>
        </div>

        {/* Scrollable Conversation Area (generous padding & readable typography) */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6 sm:px-8">
          {/* Starter Prompts */}
          {messages.length <= 1 && !loading && (
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                Try Asking
              </div>
              <div className="flex flex-wrap gap-2">
                {STARTER_QUESTIONS.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => void runQuery(sq)}
                    className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3.5 py-1.5 text-left text-[12px] text-[var(--text-muted)] transition hover:border-[#0E7490]/50 hover:text-[var(--text)]"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.role === "user"
                  ? "ml-auto max-w-[85%] rounded-2xl border border-[#0E7490]/35 bg-[#0E7490]/12 px-5 py-3.5 text-[14.5px] leading-[1.6] text-[var(--text)] dark:border-[#22D3EE]/35 dark:bg-[#22D3EE]/12"
                  : msg.isError
                  ? "rounded-2xl border border-[#E11D48]/35 bg-[#E11D48]/8 px-5 py-4 text-[14px] leading-[1.6] text-[var(--text)]"
                  : "rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-4 text-[14.5px] leading-[1.68] text-[var(--text)]/95 shadow-xs"
              }
            >
              {msg.isError && (
                <div className="mb-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#E11D48] dark:text-[#F87171]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Temporary Issue</span>
                </div>
              )}

              <p>{msg.text}</p>

              {/* Manual Retry Override */}
              {msg.isError && msg.failedQuestion && (
                <button
                  type="button"
                  onClick={() => handleRetry(msg)}
                  disabled={loading}
                  className="mt-3.5 inline-flex items-center gap-2 rounded-xl border border-[#E11D48]/40 bg-[#E11D48]/12 px-3.5 py-2 text-[12.5px] font-semibold text-[#E11D48] transition hover:bg-[#E11D48]/20 disabled:opacity-50 dark:text-[#F87171]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Click to Retry</span>
                </button>
              )}

              {/* Highlighted Metric Chips */}
              {msg.metrics && msg.metrics.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {msg.metrics.map((chip) => (
                    <span
                      key={`${chip.label}-${chip.value}`}
                      className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[11px]"
                    >
                      <span className="text-[var(--text-faint)]">{chip.label}: </span>
                      <span className="font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                        {chip.value}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {/* Data Table Preview */}
              {msg.rows && msg.rows.length > 0 && (
                msg.mode === "sql" ? (
                  <div className="mt-3.5 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/70">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                        <tr>
                          {Object.keys(msg.rows[0]).map((col) => (
                            <th key={col} className="whitespace-nowrap px-3 py-2">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--card-border)]/50">
                        {msg.rows.slice(0, 20).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {Object.keys(msg.rows![0]).map((col) => (
                              <td key={col} className="whitespace-nowrap px-3 py-2 tabular-nums">
                                {row[col] === null || row[col] === undefined ? "—" : String(row[col])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <details className="mt-3.5 rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 px-3.5 py-2">
                    <summary className="cursor-pointer select-none font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#0E7490] hover:opacity-85 dark:text-[#22D3EE]">
                      View Breakdown ({msg.rows.length} rows)
                    </summary>
                    <div className="mt-2.5 overflow-x-auto rounded-lg border border-[var(--card-border)] bg-[var(--card)]">
                      <table className="w-full text-left text-[11.5px]">
                        <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                          <tr>
                            {Object.keys(msg.rows[0]).map((col) => (
                              <th key={col} className="whitespace-nowrap px-2.5 py-1.5">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--card-border)]/50">
                          {msg.rows.slice(0, 10).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {Object.keys(msg.rows![0]).map((col) => (
                                <td key={col} className="whitespace-nowrap px-2.5 py-1.5 tabular-nums">
                                  {row[col] === null || row[col] === undefined ? "—" : String(row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )
              )}

              {msg.durationMs ? (
                <div className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                  Answered in {(msg.durationMs / 1000).toFixed(1)}s
                </div>
              ) : null}
            </div>
          ))}

          {/* Shimmering Skeleton Loader (prevents layout jump the instant query is sent) */}
          {loading && (
            <div
              className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-5"
              aria-busy="true"
              aria-live="polite"
            >
              <div className="mb-3 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                <span>{retrying ? "Retrying automatically..." : "Analyzing match data..."}</span>
              </div>
              <div className="space-y-3">
                <div className="skeleton-shimmer h-3.5 w-11/12 rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-full rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-4/5 rounded-md" />
                <div className="flex gap-2 pt-2">
                  <div className="skeleton-shimmer h-7 w-24 rounded-lg" />
                  <div className="skeleton-shimmer h-7 w-28 rounded-lg" />
                  <div className="skeleton-shimmer h-7 w-20 rounded-lg" />
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Sticky Composer Footer */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-t border-[var(--card-border)] bg-[var(--card)]/90 px-6 py-5 sm:px-8"
        >
          <div className="flex items-center gap-2.5">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask a ${format} cricket question...`}
              className="flex-1 rounded-xl border border-[var(--card-border)] bg-[var(--bg)] px-4 py-3 text-[13.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)] focus:border-[#0E7490] dark:focus:border-[#22D3EE]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-[46px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[13px] font-semibold text-white transition hover:opacity-95 disabled:opacity-45 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
            >
              <Send className="h-4 w-4" />
              <span>Ask</span>
            </button>
          </div>
          <p className="mt-2 font-mono text-[10px] text-[var(--text-faint)]">
            Tip: Press <kbd className="rounded border border-[var(--card-border)] px-1">⌘J</kbd> /{" "}
            <kbd className="rounded border border-[var(--card-border)] px-1">Ctrl+J</kbd> anywhere to toggle Ask AI.
          </p>
        </form>
      </aside>
    </>
  );
}
