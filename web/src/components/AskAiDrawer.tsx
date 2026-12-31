"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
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
import {
  buildSuggestedQuestions,
  CreaseAiResponse,
  CreaseConversationContext,
  CreaseEvidenceItem,
  CreaseFormat,
  CreaseModuleLink,
  DEFAULT_CREASE_CONTEXT,
} from "@/lib/creaseAiEngine";

type DrawerMode = "crease-ai" | "scout" | "sql";

interface DrawerMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  mode?: DrawerMode;
  metrics?: MetricChip[];
  rows?: Record<string, unknown>[];
  facts?: string[];
  interpretation?: string | null;
  limitations?: string[];
  evidence?: CreaseEvidenceItem[];
  links?: CreaseModuleLink[];
  clarification?: { message: string; options: string[] } | null;
  aiStatus?: "live" | "fallback" | "deterministic";
  durationMs?: number;
  failedQuestion?: string;
  isError?: boolean;
}

const INITIAL_MESSAGE: DrawerMessage = {
  id: "welcome",
  role: "assistant",
  mode: "crease-ai",
  text: "Ask natural-language questions across players, matchups, venues, teams, or specific matches. I pull verified figures from your analytics modules and remember follow-up context until you start a new chat.",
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

  const [format, setFormat] = useState<CreaseFormat>("T20");
  const [chatMode, setChatMode] = useState<DrawerMode>("crease-ai");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [messages, setMessages] = useState<DrawerMessage[]>([INITIAL_MESSAGE]);
  const [convContext, setConvContext] = useState<CreaseConversationContext>({
    ...DEFAULT_CREASE_CONTEXT,
  });
  const [suggestions, setSuggestions] = useState<string[]>(() =>
    buildSuggestedQuestions(DEFAULT_CREASE_CONTEXT)
  );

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

  const startNewChat = useCallback(() => {
    const fresh: CreaseConversationContext = {
      ...DEFAULT_CREASE_CONTEXT,
      format,
    };
    setMessages([INITIAL_MESSAGE]);
    setConvContext(fresh);
    setSuggestions(buildSuggestedQuestions(fresh));
    setInput("");
  }, [format]);

  const runQuery = useCallback(
    async (question: string, modeOverride?: DrawerMode, skipUserBubble = false) => {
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
        if (activeMode === "crease-ai") {
          const resp = await fetchWithAutoRetry(
            "/api/crease-ai",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                question: trimmed,
                format,
                context: { ...convContext, format },
              }),
            },
            () => setRetrying(true)
          );

          const json = (await resp.json().catch(() => null)) as
            | (CreaseAiResponse & { error?: undefined })
            | { error?: string }
            | null;

          if (!resp.ok || !json || "error" in json) {
            setMessages((prev) => [
              ...prev,
              {
                id: makeId(),
                role: "assistant",
                mode: "crease-ai",
                text:
                  (json && "error" in json && json.error) ||
                  "We hit a temporary hiccup reaching Crease AI. Click retry to run your question again.",
                isError: true,
                failedQuestion: trimmed,
              },
            ]);
            return;
          }

          const payload = json as CreaseAiResponse;
          if (payload.nextContext) {
            setConvContext(payload.nextContext);
            setFormat(payload.nextContext.format);
          }
          if (Array.isArray(payload.suggestedFollowUps) && payload.suggestedFollowUps.length > 0) {
            setSuggestions(payload.suggestedFollowUps);
          }

          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              role: "assistant",
              mode: "crease-ai",
              text: payload.answer,
              facts: payload.facts,
              interpretation: payload.interpretation,
              limitations: payload.limitations,
              evidence: payload.evidence,
              links: payload.links,
              clarification: payload.clarification,
              aiStatus: payload.aiStatus,
              durationMs: payload.durationMs,
            },
          ]);
          return;
        }

        // Legacy Quick Scout & Deep Query modes preserved untouched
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
    [chatMode, convContext, format, loading]
  );

  // Trigger query automatically if opened via openAiWithPrompt(...)
  useEffect(() => {
    if (aiDrawerOpen && pendingAiPrompt) {
      const q = pendingAiPrompt;
      clearPendingAiPrompt();
      setChatMode("crease-ai");
      void runQuery(q, "crease-ai");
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

  const activeContextTags = [
    ...convContext.players,
    ...convContext.teams,
    ...(convContext.venue ? [convContext.venue] : []),
    ...(convContext.matchId ? [convContext.matchId] : []),
  ];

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

      {/* 2) Subtle Backdrop */}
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
        className={`fixed inset-y-0 right-0 z-[70] flex w-full max-w-[560px] flex-col border-l border-[var(--card-border)] bg-[var(--bg-soft)]/96 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out ${
          aiDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-[var(--card-border)] px-6 py-4 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Conversational Intelligence</span>
              </div>
              <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                Crease AI
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              {(messages.length > 1 || activeContextTags.length > 0) && (
                <button
                  type="button"
                  onClick={startNewChat}
                  title="New conversation"
                  aria-label="Start new conversation"
                  className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">New Chat</span>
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

          {/* Controls: Mode + Format */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] p-1">
              {(
                [
                  ["crease-ai", "Crease AI"],
                  ["scout", "Quick Scout"],
                  ["sql", "Deep Query"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChatMode(m)}
                  className={`rounded-[7px] px-2.5 py-1 text-[11px] font-medium transition ${
                    chatMode === m
                      ? "bg-[#0E7490]/16 text-[#0E7490] dark:text-[#22D3EE]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {(["T20", "ODI", "TEST"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFormat(f);
                    setConvContext((prev) => ({ ...prev, format: f }));
                  }}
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

          {/* Retained Context Strip */}
          {chatMode === "crease-ai" && activeContextTags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span className="uppercase tracking-wider text-[var(--text-faint)]">Context:</span>
              {activeContextTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md border border-[#0E7490]/30 bg-[#0E7490]/10 px-2 py-0.5 text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]"
                >
                  {tag}
                </span>
              ))}
              <span className="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[var(--text-muted)]">
                {convContext.format}
              </span>
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap gap-2">
            <Link
              href="/scout"
              onClick={() => setAiDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <UserCheck className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
              Scouting Report
            </Link>
            <Link
              href="/scout?tab=matchup"
              onClick={() => setAiDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <Swords className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
              Tactical Matchup
            </Link>
          </div>
        </div>

        {/* Scrollable Conversation Area */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 sm:px-7">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.role === "user"
                  ? "ml-auto max-w-[86%] rounded-2xl border border-[#0E7490]/35 bg-[#0E7490]/12 px-4 py-3 text-[13.5px] leading-[1.55] text-[var(--text)] dark:border-[#22D3EE]/35 dark:bg-[#22D3EE]/12"
                  : msg.isError
                  ? "rounded-2xl border border-[#E11D48]/35 bg-[#E11D48]/8 px-4 py-3.5 text-[13.5px] leading-[1.6] text-[var(--text)]"
                  : "rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5 text-[13.5px] leading-[1.62] text-[var(--text)]/95 shadow-xs"
              }
            >
              {msg.isError && (
                <div className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#E11D48] dark:text-[#F87171]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Temporary Issue</span>
                </div>
              )}

              <p>{msg.text}</p>

              {/* Verified Facts */}
              {msg.facts && msg.facts.length > 0 && (
                <div className="mt-3 border-t border-[var(--card-border)]/70 pt-2.5">
                  <div className="mb-1.5 inline-flex items-center gap-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified Facts
                  </div>
                  <ul className="space-y-1 text-[12.5px] text-[var(--text)]/90">
                    {msg.facts.map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* AI Tactical Interpretation */}
              {msg.interpretation && (
                <div className="mt-3 rounded-xl border border-[#0E7490]/25 bg-[#0E7490]/8 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--text)] dark:border-cyan-400/25 dark:bg-cyan-400/10">
                  <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                    <span>AI Tactical Interpretation</span>
                    {msg.aiStatus === "live" && <span>Live AI</span>}
                  </div>
                  <p>{msg.interpretation}</p>
                </div>
              )}

              {!msg.interpretation && msg.aiStatus === "fallback" && (
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#B45309] dark:border-amber-400/35 dark:text-[#FBBF24]">
                  Structured Fallback · Verified Facts Only
                </div>
              )}

              {/* Data Limitations */}
              {msg.limitations && msg.limitations.length > 0 && (
                <div className="mt-3 rounded-xl border border-[#D97706]/30 bg-[#FFFBEB]/80 px-3 py-2 text-[11.5px] text-[#78350F] dark:border-amber-400/30 dark:bg-amber-400/8 dark:text-amber-100/85">
                  <div className="mb-0.5 inline-flex items-center gap-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
                    <Info className="h-3 w-3" />
                    Data Notes &amp; Limitations
                  </div>
                  {msg.limitations.map((lim, i) => (
                    <p key={i} className="leading-snug">
                      {lim}
                    </p>
                  ))}
                </div>
              )}

              {/* Ambiguity Clarification Options */}
              {msg.clarification && msg.clarification.options.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {msg.clarification.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => void runQuery(`${opt} in ${format}`, "crease-ai")}
                      className="rounded-full border border-[#0E7490]/35 bg-[#0E7490]/10 px-3 py-1 text-[11.5px] font-semibold text-[#0E7490] transition hover:bg-[#0E7490] hover:text-white dark:border-cyan-400/35 dark:text-[#22D3EE] dark:hover:bg-cyan-400 dark:hover:text-[#0A0F1E]"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {/* Supporting Evidence Table */}
              {msg.evidence && msg.evidence.length > 0 && (
                <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 px-3 py-2">
                  <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-[0.08em] text-[#0E7490] dark:text-[#22D3EE]">
                    Supporting Evidence ({msg.evidence.length})
                  </summary>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-[var(--card-border)] bg-[var(--card)]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-[var(--card-border)] font-mono text-[9px] uppercase text-[var(--text-faint)]">
                        <tr>
                          <th className="px-2.5 py-1.5">Metric</th>
                          <th className="px-2 py-1.5">Value</th>
                          <th className="px-2 py-1.5">Fmt</th>
                          <th className="px-2 py-1.5">Sample</th>
                          <th className="px-2 py-1.5">Module</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--card-border)]/50">
                        {msg.evidence.map((ev, i) => (
                          <tr key={i}>
                            <td className="px-2.5 py-1.5 font-medium">{ev.metric}</td>
                            <td className="px-2 py-1.5 font-mono font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                              {ev.value}
                            </td>
                            <td className="px-2 py-1.5 font-mono">{ev.format}</td>
                            <td className="px-2 py-1.5 font-mono text-[var(--text-muted)]">{ev.sample}</td>
                            <td className="px-2 py-1.5 text-[var(--text-muted)]">{ev.module}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}

              {/* Contextual Navigation Links */}
              {msg.links && msg.links.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {msg.links.map((lnk) => (
                    <Link
                      key={lnk.href}
                      href={lnk.href}
                      onClick={() => setAiDrawerOpen(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#0E7490]/30 bg-[#0E7490]/8 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#0E7490] transition hover:bg-[#0E7490] hover:text-white dark:border-cyan-400/35 dark:text-[#22D3EE] dark:hover:bg-cyan-400 dark:hover:text-[#0A0F1E]"
                    >
                      <span>{lnk.label}</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  ))}
                </div>
              )}

              {/* Manual Retry Override */}
              {msg.isError && msg.failedQuestion && (
                <button
                  type="button"
                  onClick={() => handleRetry(msg)}
                  disabled={loading}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#E11D48]/40 bg-[#E11D48]/12 px-3.5 py-2 text-[12px] font-semibold text-[#E11D48] transition hover:bg-[#E11D48]/20 disabled:opacity-50 dark:text-[#F87171]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Click to Retry</span>
                </button>
              )}

              {/* Legacy Metric Chips */}
              {msg.metrics && msg.metrics.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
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

              {/* Legacy Data Table */}
              {msg.rows && msg.rows.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/70">
                  <table className="w-full text-left text-[11.5px]">
                    <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                      <tr>
                        {Object.keys(msg.rows[0]).map((col) => (
                          <th key={col} className="whitespace-nowrap px-2.5 py-1.5">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--card-border)]/50">
                      {msg.rows.slice(0, 15).map((row, rIdx) => (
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
              )}

              {msg.durationMs ? (
                <div className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                  Answered in {(msg.durationMs / 1000).toFixed(1)}s
                </div>
              ) : null}
            </div>
          ))}

          {/* Context-Aware Suggested Questions */}
          {!loading && suggestions.length > 0 && chatMode === "crease-ai" && (
            <div className="space-y-2 pt-1">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                {messages.length <= 1 ? "Try Asking" : "Suggested Follow-Ups"}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.slice(0, messages.length <= 1 ? 6 : 3).map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => void runQuery(sq, "crease-ai")}
                    className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-left text-[11.5px] text-[var(--text-muted)] transition hover:border-[#0E7490]/50 hover:text-[var(--text)]"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Shimmering Skeleton Loader */}
          {loading && (
            <div
              className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-4"
              aria-busy="true"
              aria-live="polite"
            >
              <div className="mb-3 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                <span>{retrying ? "Retrying automatically..." : "Querying verified analytics..."}</span>
              </div>
              <div className="space-y-2.5">
                <div className="skeleton-shimmer h-3.5 w-11/12 rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-full rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-4/5 rounded-md" />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Sticky Composer Footer */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-t border-[var(--card-border)] bg-[var(--card)]/90 px-6 py-4 sm:px-7"
        >
          <div className="flex items-center gap-2.5">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask Crease AI (${format})...`}
              className="flex-1 rounded-xl border border-[var(--card-border)] bg-[var(--bg)] px-4 py-2.5 text-[13.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)] focus:border-[#0E7490] dark:focus:border-[#22D3EE]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-4 text-[13px] font-semibold text-white transition hover:opacity-95 disabled:opacity-45 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
            >
              <Send className="h-4 w-4" />
              <span>Ask</span>
            </button>
          </div>
          <p className="mt-1.5 font-mono text-[9.5px] text-[var(--text-faint)]">
            Grounded strictly in verified Crease Analytics data · <kbd className="rounded border border-[var(--card-border)] px-1">⌘J</kbd> / <kbd className="rounded border border-[var(--card-border)] px-1">Ctrl+J</kbd>
          </p>
        </form>
      </aside>
    </>
  );
}
