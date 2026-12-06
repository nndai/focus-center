"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Check,
  Copy,
  ListChecks,
  RotateCcw,
  ServerOff,
  Sparkles,
  Square,
  StickyNote,
  Wrench,
  X,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { loadGuestStore, saveGuestStore } from "@/lib/guest-store";
import { useI18n } from "@/lib/i18n";
import { useScrollbarWidth } from "@/lib/use-scrollbar-width";
import type { ChatMessage } from "@/lib/types";

const INLINE_COLOR_CLASSES: Record<string, string> = {
  green: "text-emerald-600 dark:text-emerald-400",
  red: "text-rose-600 dark:text-rose-400",
  amber: "text-amber-600 dark:text-amber-300",
  blue: "text-sky-600 dark:text-sky-400",
  purple: "text-violet-600 dark:text-violet-400",
};

const INLINE_TOKEN_RE =
  /:(green|red|amber|blue|purple)\[([^\]]+)\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|~~((?:(?!~~).)+)~~|\*\*\*((?:(?!\*\*\*).)+)\*\*\*|\*\*((?:(?!\*\*).)+)\*\*|\*([^*]+)\*/g;

/**
 * Recursively parses inline markdown (`:color[...]`, `[text](url)`, `~~...~~`, `***...***`, `**...**`, `*...*`, `` `...` ``)
 * while preventing nested color tags.
 */
function renderInlineMarkdown(
  text: string,
  allowColor = true,
  inheritBoldColor = false
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(
        <React.Fragment key={key++}>
          {text.slice(lastIndex, idx)}
        </React.Fragment>
      );
    }

    const [
      full,
      colorName,
      colorInner,
      linkLabel,
      linkHref,
      codeInner,
      strikeInner,
      boldItalicInner,
      boldInner,
      italicInner,
    ] = match;

    if (colorName && colorInner !== undefined) {
      if (allowColor && INLINE_COLOR_CLASSES[colorName]) {
        nodes.push(
          <span key={key++} className={INLINE_COLOR_CLASSES[colorName]}>
            {renderInlineMarkdown(colorInner, false)}
          </span>
        );
      } else {
        // Disallow nesting a second color inside an already-colored span
        nodes.push(
          <React.Fragment key={key++}>
            {renderInlineMarkdown(colorInner, false)}
          </React.Fragment>
        );
      }
    } else if (linkLabel !== undefined && linkHref !== undefined) {
      nodes.push(
        <a
          key={key++}
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:text-sky-500 dark:hover:text-sky-300 transition-colors"
        >
          {renderInlineMarkdown(linkLabel, allowColor)}
        </a>
      );
    } else if (codeInner !== undefined) {
      nodes.push(
        <code
          key={key++}
          className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-dark-surface-container-lowest border border-dark-outline-variant/60 text-cyan-700 dark:text-cyan-300"
        >
          {codeInner}
        </code>
      );
    } else if (strikeInner !== undefined) {
      nodes.push(
        <del key={key++} className="line-through opacity-70">
          {renderInlineMarkdown(strikeInner, allowColor, inheritBoldColor)}
        </del>
      );
    } else if (boldItalicInner !== undefined) {
      nodes.push(
        <strong
          key={key++}
          className={
            allowColor && !inheritBoldColor
              ? "font-semibold text-dark-on-surface"
              : "font-semibold"
          }
        >
          <em>{renderInlineMarkdown(boldItalicInner, allowColor, inheritBoldColor)}</em>
        </strong>
      );
    } else if (boldInner !== undefined) {
      nodes.push(
        <strong
          key={key++}
          className={
            allowColor && !inheritBoldColor
              ? "font-semibold text-dark-on-surface"
              : "font-semibold"
          }
        >
          {renderInlineMarkdown(boldInner, allowColor, inheritBoldColor)}
        </strong>
      );
    } else if (italicInner !== undefined) {
      nodes.push(
        <em key={key++}>{renderInlineMarkdown(italicInner, allowColor, inheritBoldColor)}</em>
      );
    } else {
      nodes.push(<React.Fragment key={key++}>{full}</React.Fragment>);
    }

    lastIndex = idx + full.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={key++}>{text.slice(lastIndex)}</React.Fragment>
    );
  }

  return nodes;
}

const TABLE_SEP_RE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;
const HR_RE = /^(-{3,}|\*{3,}|_{3,})$/;

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function parseTableAlign(cell: string): "left" | "center" | "right" {
  const t = cell.trim();
  if (t.startsWith(":") && t.endsWith(":")) return "center";
  if (t.endsWith(":")) return "right";
  return "left";
}

function MarkdownCodeBlock({
  lang,
  code,
}: {
  lang: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="rounded-md bg-dark-surface-container-lowest border border-dark-outline-variant overflow-hidden my-0.5">
      <div className="px-2.5 py-1 border-b border-dark-outline-variant flex items-center justify-between gap-2 bg-dark-surface-container/40">
        <span className="font-mono text-[10px] uppercase text-dark-outline truncate">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          title={copied ? "Copied" : "Copy code"}
          aria-label={copied ? "Copied" : "Copy code"}
          className={`w-6 h-6 rounded flex items-center justify-center transition-all duration-200 shrink-0 active:scale-90 ${
            copied
              ? "text-success"
              : "text-dark-outline hover:text-dark-primary hover:bg-dark-surface-container/70"
          }`}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
      <pre className="p-2.5 overflow-x-auto custom-scroll font-mono text-[11px] leading-relaxed text-dark-on-surface">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      const startIdx = i;
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <MarkdownCodeBlock
          key={`code-${startIdx}`}
          lang={lang}
          code={codeLines.join("\n")}
        />
      );
      continue;
    }

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1" />);
      i++;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          className="border-0 border-t border-dark-outline-variant my-1.5"
        />
      );
      i++;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      TABLE_SEP_RE.test(lines[i + 1].trim())
    ) {
      const startIdx = i;
      const headers = splitTableRow(trimmed);
      const aligns = splitTableRow(lines[i + 1]).map(parseTableAlign);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (!rowTrimmed || !rowTrimmed.includes("|")) break;
        rows.push(splitTableRow(rowTrimmed));
        i++;
      }
      const alignClass = (idx: number) =>
        aligns[idx] === "center"
          ? "text-center"
          : aligns[idx] === "right"
            ? "text-right"
            : "text-left";
      blocks.push(
        <div
          key={`tbl-${startIdx}`}
          className="overflow-x-auto custom-scroll rounded-md border border-dark-outline-variant my-0.5"
        >
          <table className="w-full border-collapse text-[12px]">
            <thead className="bg-dark-surface-container-high text-dark-on-surface">
              <tr>
                {headers.map((h, ci) => (
                  <th
                    key={ci}
                    className={`px-2.5 py-1.5 font-semibold border-b border-dark-outline-variant ${alignClass(
                      ci
                    )}`}
                  >
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-outline-variant/60">
              {rows.map((row, ri) => (
                <tr
                  key={ri}
                  className="hover:bg-dark-surface-container-high/40"
                >
                  {headers.map((_, ci) => (
                    <td key={ci} className={`px-2.5 py-1.5 ${alignClass(ci)}`}>
                      {renderInlineMarkdown(row[ci] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote (group consecutive > lines)
    if (trimmed.startsWith(">")) {
      const startIdx = i;
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${startIdx}`}
          className="border-l-2 border-dark-primary/70 bg-dark-surface-container-lowest/60 pl-3 pr-2.5 py-1.5 rounded-r italic text-dark-on-surface-variant flex flex-col gap-1 my-0.5"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInlineMarkdown(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingCls =
        level === 1
          ? "text-[15px] font-bold text-dark-on-surface border-b border-dark-outline-variant/80 pb-1 mt-1.5"
          : level === 2
            ? "text-[14px] font-bold text-amber-600 dark:text-amber-300 mt-1.5"
            : "text-[13px] font-semibold text-amber-700 dark:text-amber-200 mt-1";
      blocks.push(
        <div key={`h-${i}`} className={headingCls}>
          {renderInlineMarkdown(headingMatch[2], true, true)}
        </div>
      );
      i++;
      continue;
    }

    // Ordered list (1. ..., 2. ...)
    const orderedMatch = rawLine.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (orderedMatch) {
      const indent = Math.min(3, Math.floor(orderedMatch[1].length / 2));
      blocks.push(
        <div
          key={`ol-${i}`}
          style={{ paddingLeft: `${indent * 14 + 2}px` }}
          className="flex items-start gap-1.5"
        >
          <span className="font-mono text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 mt-0.5 min-w-[1.1rem]">
            {orderedMatch[2]}.
          </span>
          <span className="flex-1">
            {renderInlineMarkdown(orderedMatch[3])}
          </span>
        </div>
      );
      i++;
      continue;
    }

    // Unordered list (-, *, •) with indentation support
    const bulletMatch = rawLine.match(/^(\s*)(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      const indent = Math.min(3, Math.floor(bulletMatch[1].length / 2));
      blocks.push(
        <div
          key={`li-${i}`}
          style={{ paddingLeft: `${indent * 14 + 4}px` }}
          className="flex items-start gap-1.5"
        >
          <span className="text-cyan-700 dark:text-cyan-300 mt-0.5">
            {indent > 0 ? "◦" : "•"}
          </span>
          <span className="flex-1">{renderInlineMarkdown(bulletMatch[2])}</span>
        </div>
      );
      i++;
      continue;
    }

    blocks.push(<p key={`p-${i}`}>{renderInlineMarkdown(rawLine)}</p>);
    i++;
  }

  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-dark-on-surface break-words">
      {blocks}
    </div>
  );
}

const THINKING_DOTS = [
  {
    color: "bg-dark-tertiary shadow-[0_0_8px_rgb(var(--fc-tertiary)/0.85)]",
    delay: "0ms",
  },
  {
    color: "bg-dark-primary shadow-[0_0_8px_rgb(var(--fc-primary)/0.85)]",
    delay: "150ms",
  },
  {
    color: "bg-success shadow-[0_0_8px_rgb(var(--fc-success)/0.8)]",
    delay: "300ms",
  },
];

function AiThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1.5" aria-hidden="true">
      {THINKING_DOTS.map((dot, idx) => (
        <span
          key={idx}
          style={{ animationDelay: dot.delay }}
          className={`w-[7px] h-[7px] rounded-full ai-dot-wave ${dot.color}`}
        />
      ))}
    </span>
  );
}

function parseProviderError(content: string): { isError: boolean; detail: string } {
  if (content.startsWith("Không thể kết nối AI Provider:")) {
    return {
      isError: true,
      detail: content.replace("Không thể kết nối AI Provider:", "").trim(),
    };
  }
  if (content.startsWith("Không thể kết nối tới AI Provider")) {
    return { isError: true, detail: content };
  }
  return { isError: false, detail: "" };
}

/**
 * AI Assistant chat card with SSE streaming, full Markdown rendering, and silent DB/music tool sync.
 */
export function AiChatCard() {
  const {
    ready,
    authMode,
    todayDate,
    tasksForSelectedDate,
    selectedDate,
    pendingAiPrompt,
    clearPendingAiPrompt,
    refreshTasks,
    refreshYoutube,
    triggerYoutubePlay,
    bumpNoteRefresh,
    bootstrapChat,
  } = useFocus();
  const { locale, t } = useI18n();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contextEpoch, setContextEpoch] = useState(1);
  const [memoryCount, setMemoryCount] = useState(0);
  const [ownerStats, setOwnerStats] = useState({ done: 0, total: 0 });
  const [guestRemaining, setGuestRemaining] = useState(5);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [resetStatus, setResetStatus] = useState<"idle" | "busy" | "done">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consumedBootstrapChatRef = useRef<typeof bootstrapChat>(null);
  const abortRef = useRef<AbortController | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const feedScrollbarWidth = useScrollbarWidth(feedRef);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const scrollToBottom = useCallback(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, []);

  const loadChatState = useCallback(async () => {
    if (!ready) return;
    setErrorMsg(null);
    if (
      bootstrapChat &&
      consumedBootstrapChatRef.current !== bootstrapChat
    ) {
      consumedBootstrapChatRef.current = bootstrapChat;
      if (authMode === "owner") {
        setMessages(bootstrapChat.messages ?? []);
        setContextEpoch(bootstrapChat.contextEpoch ?? 1);
        setMemoryCount(bootstrapChat.memoryCount ?? 0);
        setOwnerStats({
          done: bootstrapChat.todayDone ?? 0,
          total: bootstrapChat.todayTotal ?? 0,
        });
        return;
      } else {
        const store = loadGuestStore();
        const guestMsgs = store.chatMessages ?? [];
        setMessages(guestMsgs);
        const lastEpoch =
          guestMsgs.length > 0 ? guestMsgs[guestMsgs.length - 1].context_epoch : 1;
        setContextEpoch(lastEpoch || 1);
        setGuestRemaining(bootstrapChat.remainingMessages ?? 5);
        return;
      }
    }

    if (authMode === "owner") {
      const res = await fetch("/api/chat");
      if (res.ok) {
        const d = await res.json();
        setMessages(d.messages ?? []);
        setContextEpoch(d.contextEpoch ?? 1);
        setMemoryCount(d.memoryCount ?? 0);
        setOwnerStats({ done: d.todayDone ?? 0, total: d.todayTotal ?? 0 });
      }
    } else {
      const store = loadGuestStore();
      const guestMsgs = store.chatMessages ?? [];
      setMessages(guestMsgs);
      const lastEpoch =
        guestMsgs.length > 0 ? guestMsgs[guestMsgs.length - 1].context_epoch : 1;
      setContextEpoch(lastEpoch || 1);
      const res = await fetch("/api/chat");
      if (res.ok) {
        const d = await res.json();
        setGuestRemaining(d.remainingMessages ?? 5);
      }
    }
  }, [authMode, bootstrapChat, ready]);

  useEffect(() => {
    loadChatState();
  }, [loadChatState]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingText, scrollToBottom]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || streaming) return;

      setErrorMsg(null);
      const userMsg: ChatMessage = {
        id: `local-user-${Date.now()}`,
        role: "user",
        content: text,
        context_epoch: contextEpoch,
        created_at: new Date().toISOString(),
      };

      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      if (authMode === "guest") {
        const store = loadGuestStore();
        store.chatMessages = nextMessages;
        saveGuestStore(store);
      }

      const controller = new AbortController();
      abortRef.current = controller;
      let accumulated = "";
      let receivedDone = false;
      let hadTool = false;

      setStreaming(true);
      setStreamingText("");
      setActiveToolLabel(null);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: text,
            locale,
            ...(authMode === "guest"
              ? {
                guestHistory: nextMessages
                  .filter((m) => m.context_epoch === contextEpoch)
                  .slice(-8)
                  .map((m) => ({
                    role: m.role,
                    content: m.content,
                  })),
              }
              : {}),
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(err.error || t.chat.connectionError);
          setStreaming(false);
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setStreaming(false);
          return;
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n\n");
          buffer = lines.pop() ?? "";

          for (const block of lines) {
            const dataLine = block
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!dataLine) continue;
            try {
              const evt = JSON.parse(dataLine.slice(6)) as {
                type: string;
                content?: string;
                name?: string;
                label?: string;
                message?: ChatMessage;
                mutated?: string[];
                remainingMessages?: number;
                clientAction?: {
                  type: "play_youtube";
                  trackId?: string;
                  videoId: string;
                  title: string;
                  autoplay: boolean;
                };
              };
              if (evt.type === "tool") {
                hadTool = true;
                setActiveToolLabel(
                  evt.label || (evt.name ? evt.name : t.chat.thinking)
                );
              } else if (evt.type === "delta" && evt.content) {
                setActiveToolLabel(null);
                accumulated += evt.content;
                setStreamingText(accumulated);
              } else if (evt.type === "done" && evt.message) {
                receivedDone = true;
                const finalMsg: ChatMessage =
                  authMode === "guest"
                    ? { ...evt.message, context_epoch: contextEpoch }
                    : evt.message;
                setMessages((prev) => {
                  const updated = [...prev, finalMsg];
                  if (authMode === "guest") {
                    const store = loadGuestStore();
                    store.chatMessages = updated;
                    saveGuestStore(store);
                  }
                  return updated;
                });
                if (typeof evt.remainingMessages === "number") {
                  setGuestRemaining(evt.remainingMessages);
                }
                const mutated = evt.mutated ?? [];
                if (mutated.includes("tasks")) await refreshTasks();
                if (mutated.includes("youtube")) await refreshYoutube();
                if (mutated.includes("notes")) bumpNoteRefresh();
                if (evt.clientAction?.type === "play_youtube") {
                  triggerYoutubePlay({
                    trackId: evt.clientAction.trackId,
                    videoId: evt.clientAction.videoId,
                    title: evt.clientAction.title,
                    autoplay: evt.clientAction.autoplay,
                  });
                }
                if (mutated.includes("memories") || mutated.includes("tasks")) {
                  // Refresh top info stats quietly
                  fetch("/api/chat")
                    .then((r) => (r.ok ? r.json() : null))
                    .then((d) => {
                      if (d?.mode === "owner") {
                        setMemoryCount(d.memoryCount ?? 0);
                        setOwnerStats({
                          done: d.todayDone ?? 0,
                          total: d.todayTotal ?? 0,
                        });
                      }
                    })
                    .catch(() => { });
                }
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch {
        if (controller.signal.aborted) {
          const partial = accumulated.trim();
          if (!receivedDone && partial) {
            const partialMsg: ChatMessage = {
              id: `local-stopped-${Date.now()}`,
              role: "assistant",
              content: partial,
              context_epoch: contextEpoch,
              created_at: new Date().toISOString(),
            };
            setMessages((prev) => {
              const updated = [...prev, partialMsg];
              if (authMode === "guest") {
                const store = loadGuestStore();
                store.chatMessages = updated;
                saveGuestStore(store);
              }
              return updated;
            });
          }
          if (hadTool && authMode === "owner") {
            // Allow the in-flight tool on the server to finish its DB write, then sync UI.
            setTimeout(() => {
              refreshTasks().catch(() => {});
              refreshYoutube().catch(() => {});
              bumpNoteRefresh();
              fetch("/api/chat")
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                  if (d?.mode === "owner") {
                    setMemoryCount(d.memoryCount ?? 0);
                    setOwnerStats({
                      done: d.todayDone ?? 0,
                      total: d.todayTotal ?? 0,
                    });
                  }
                })
                .catch(() => {});
            }, 400);
          }
        } else {
          setErrorMsg(t.chat.connectionError);
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setStreaming(false);
        setStreamingText("");
        setActiveToolLabel(null);
      }
    },
    [
      authMode,
      bumpNoteRefresh,
      contextEpoch,
      locale,
      messages,
      refreshTasks,
      refreshYoutube,
      streaming,
      t.chat.connectionError,
      t.chat.thinking,
      triggerYoutubePlay,
    ]
  );

  // Consume external AI prompt (e.g. from ReviewModal)
  useEffect(() => {
    if (pendingAiPrompt && !streaming) {
      const prompt = pendingAiPrompt;
      clearPendingAiPrompt();
      sendMessage(prompt);
    }
  }, [pendingAiPrompt, streaming, clearPendingAiPrompt, sendMessage]);

  async function handleResetContext() {
    if (resetStatus === "busy" || streaming) return;
    setResetStatus("busy");
    try {
      if (authMode === "owner") {
        const res = await fetch("/api/chat", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset_context" }),
        });
        if (!res.ok) {
          setResetStatus("idle");
          setErrorMsg("Không thể làm mới ngữ cảnh.");
          return;
        }
        const d = await res.json();
        setContextEpoch(d.contextEpoch ?? contextEpoch + 1);
      } else {
        setContextEpoch((prev) => prev + 1);
      }

      setResetStatus("done");
      setTimeout(scrollToBottom, 50);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setResetStatus("idle");
      }, 2000);
    } catch {
      setResetStatus("idle");
      setErrorMsg("Mất kết nối khi làm mới ngữ cảnh.");
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || streaming) return;
    const msg = input;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    sendMessage(msg);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleFormSubmit(e);
    }
  }

  const displayedTodayDone =
    selectedDate === todayDate
      ? tasksForSelectedDate.filter((t) => t.status === "done").length
      : ownerStats.done;
  const displayedTodayTotal =
    selectedDate === todayDate
      ? tasksForSelectedDate.length
      : ownerStats.total;

  return (
    <section className="flex-1 h-[70dvh] min-h-[380px] max-h-[560px] lg:h-auto lg:min-h-0 lg:max-h-none bento-card rounded-lg border border-dark-outline-variant p-4 lg:p-5 flex flex-col gap-3">
      {/* Compact Top Info Strip */}
      <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-dark-outline-variant">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-dark-primary/25 via-dark-secondary/15 to-dark-tertiary/15 border border-dark-primary/40 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-dark-primary" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-mono text-[11px] font-medium uppercase text-dark-on-surface">
                {t.chat.title}
              </h2>
              <span
                className={`w-1.5 h-1.5 rounded-full bg-success shrink-0 ${streaming ? "animate-pulse" : ""
                  }`}
              />
            </div>
            <p className="font-mono text-[10px] text-dark-outline truncate">
              {authMode === "owner"
                ? t.chat.ownerStats(displayedTodayDone, displayedTodayTotal, memoryCount)
                : t.chat.guestStats(guestRemaining)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetContext}
          disabled={resetStatus === "busy" || streaming}
          title={t.chat.resetTitle}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] transition-colors shrink-0 disabled:opacity-60 ${
            resetStatus === "done"
              ? "bg-success/15 border border-success/45 text-success font-medium"
              : "btn-secondary"
          }`}
        >
          {resetStatus === "done" ? (
            <>
              <Check className="w-3 h-3" />
              <span>{t.chat.resetDone}</span>
            </>
          ) : (
            <>
              <RotateCcw
                className={`w-3 h-3 ${
                  resetStatus === "busy" ? "animate-spin" : ""
                }`}
              />
              <span>{t.chat.resetBtn}</span>
            </>
          )}
        </button>
      </header>

      {/* Single Continuous Chat Feed */}
      <div
        ref={feedRef}
        style={
          feedScrollbarWidth > 0
            ? {
                marginRight: `-${feedScrollbarWidth + 6}px`,
                paddingRight: "6px",
              }
            : undefined
        }
        className="flex-1 flex flex-col gap-2.5 overflow-y-auto custom-scroll pb-0.5"
      >
        {messages.length === 0 && !streaming && (
          <div className="my-auto text-center px-3 py-6 flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-dark-primary/20 via-dark-secondary/15 to-dark-tertiary/15 border border-dark-primary/35 flex items-center justify-center shadow-[0_0_20px_rgb(var(--fc-primary)/0.18)]">
              <Sparkles className="w-5 h-5 text-dark-primary" />
            </div>
            <div>
              <p className="text-sm font-medium text-dark-on-surface">
                {t.chat.welcomeTitle}
              </p>
              <p className="text-xs text-dark-on-surface-variant mt-1">
                {t.chat.welcomeSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {[
                {
                  text: t.chat.suggestions[0],
                  icon: ListChecks,
                  iconCls: "text-sky-600 dark:text-sky-400",
                },
                {
                  text: t.chat.suggestions[1],
                  icon: StickyNote,
                  iconCls: "text-amber-600 dark:text-amber-300",
                },
                {
                  text: t.chat.suggestions[2],
                  icon: Sparkles,
                  iconCls: "text-violet-600 dark:text-violet-400",
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.text}
                    type="button"
                    onClick={() => {
                      setInput(item.text);
                      textareaRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-dark-surface-container border border-dark-outline-variant text-[11px] text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-on-surface transition-colors"
                  >
                    <Icon className={`w-3 h-3 shrink-0 ${item.iconCls}`} />
                    <span>{item.text}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {messages.map((msg, idx) => {
          const prevEpoch = idx > 0 ? messages[idx - 1].context_epoch : msg.context_epoch;
          const showEpochDivider = idx > 0 && msg.context_epoch !== prevEpoch;

          return (
            <React.Fragment key={msg.id}>
              {showEpochDivider && (
                <div className="flex items-center gap-2 my-1">
                  <div className="flex-1 h-px bg-dark-outline-variant" />
                  <span className="font-mono text-[10px] text-dark-outline">
                    Ngữ cảnh mới
                  </span>
                  <div className="flex-1 h-px bg-dark-outline-variant" />
                </div>
              )}

              {msg.role === "user" ? (
                <div className="self-end max-w-[85%] rounded-lg bg-dark-surface-container-high border border-dark-primary/30 px-3 py-2">
                  <p className="text-[13px] text-dark-on-surface whitespace-pre-wrap break-words">
                    {msg.content}
                  </p>
                </div>
              ) : (() => {
                const providerErr = parseProviderError(msg.content);
                if (providerErr.isError) {
                  return (
                    <div className="self-start w-full rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-md bg-rose-500/20 border border-rose-500/35 flex items-center justify-center shrink-0">
                        <ServerOff className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      </div>
                      <div className="flex flex-col justify-center gap-0.5 min-w-0">
                        <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 leading-tight">
                          {t.chat.providerErrorTitle}
                        </span>
                        <p className="text-xs text-rose-600 dark:text-rose-200/85 leading-snug break-words">
                          {providerErr.detail || t.chat.providerErrorFallback}
                        </p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="self-start w-full rounded-lg bg-dark-surface-container border border-dark-outline-variant px-3.5 py-2.5">
                    <SimpleMarkdown content={msg.content} />
                  </div>
                );
              })()}
            </React.Fragment>
          );
        })}

        {messages.length > 0 &&
          !streaming &&
          messages[messages.length - 1].context_epoch !== contextEpoch && (
            <div className="flex items-center gap-2 my-1">
              <div className="flex-1 h-px bg-dark-primary/35" />
              <span className="font-mono text-[10px] text-dark-primary">
                {t.chat.newContextDivider}
              </span>
              <div className="flex-1 h-px bg-dark-primary/35" />
            </div>
          )}

        {streaming && (
          <div
            className={
              streamingText
                ? "self-start w-full rounded-lg bg-dark-surface-container border border-dark-outline-variant px-3.5 py-2.5"
                : "self-start w-full rounded-lg bg-dark-surface-container border border-dark-primary/40 px-3.5 py-2.5 flex items-center gap-2"
            }
          >
            {streamingText ? (
              <SimpleMarkdown content={streamingText} />
            ) : (
              <>
                {activeToolLabel ? (
                  <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 animate-pulse shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 animate-pulse shrink-0" />
                )}
                <span className="text-xs font-medium leading-none ai-shimmer-text">
                  {activeToolLabel ?? t.chat.thinking}
                </span>
                <AiThinkingDots />
              </>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="w-full rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <p className="text-xs text-rose-700 dark:text-rose-200 leading-none truncate">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label={t.chat.closeErrorAria}
            className="p-1 rounded text-rose-600 dark:text-rose-300/80 hover:text-rose-800 dark:hover:text-rose-100 hover:bg-rose-500/20 transition-colors shrink-0 flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Chat Input */}
      <form
        onSubmit={handleFormSubmit}
        className="flex items-center gap-2 pt-2.5 border-t border-dark-outline-variant"
      >
        <div className="flex-1 flex items-center gap-1.5 rounded-md bg-dark-surface-container border border-dark-outline-variant p-1.5 focus-within:border-dark-primary focus-within:ring-1 focus-within:ring-dark-primary/40 transition-colors">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(96, e.target.scrollHeight)}px`;
            }}
            onKeyDown={handleKeyDown}
            spellCheck={!/[\u00C0-\u024F\u1E00-\u1EFF]/.test(input)}
            placeholder={t.chat.inputPlaceholder}
            className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-5 text-dark-on-surface placeholder:text-dark-outline focus:outline-none custom-scroll"
          />
          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              title={t.chat.stopAria}
              aria-label={t.chat.stopAria}
              className="w-8 h-8 rounded btn-primary flex items-center justify-center transition-colors shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label={t.chat.sendAria}
              className="w-8 h-8 rounded btn-primary flex items-center justify-center disabled:opacity-40 disabled:shadow-none transition-colors shrink-0"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
