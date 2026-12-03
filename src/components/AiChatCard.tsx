"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, RotateCcw } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { loadGuestStore, saveGuestStore } from "@/lib/guest-store";
import type { ChatMessage } from "@/lib/types";

const INLINE_COLOR_CLASSES: Record<string, string> = {
  green: "text-emerald-400",
  red: "text-rose-400",
  amber: "text-amber-300",
  blue: "text-sky-400",
  purple: "text-violet-400",
};

const INLINE_TOKEN_RE =
  /:(green|red|amber|blue|purple)\[([^\]]+)\]|`([^`]+)`|\*\*\*((?:(?!\*\*\*).)+)\*\*\*|\*\*((?:(?!\*\*).)+)\*\*|\*([^*]+)\*/g;

/**
 * Recursively parses inline markdown (`:color[...]`, `***...***`, `**...**`, `*...*`, `` `...` ``)
 * while preventing nested color tags.
 */
function renderInlineMarkdown(
  text: string,
  allowColor = true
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
      codeInner,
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
    } else if (codeInner !== undefined) {
      nodes.push(
        <code
          key={key++}
          className="font-mono text-[11px] px-1 py-0.5 rounded bg-dark-surface-container-lowest text-dark-primary"
        >
          {codeInner}
        </code>
      );
    } else if (boldItalicInner !== undefined) {
      nodes.push(
        <strong
          key={key++}
          className={
            allowColor ? "font-semibold text-dark-on-surface" : "font-semibold"
          }
        >
          <em>{renderInlineMarkdown(boldItalicInner, allowColor)}</em>
        </strong>
      );
    } else if (boldInner !== undefined) {
      nodes.push(
        <strong
          key={key++}
          className={
            allowColor ? "font-semibold text-dark-on-surface" : "font-semibold"
          }
        >
          {renderInlineMarkdown(boldInner, allowColor)}
        </strong>
      );
    } else if (italicInner !== undefined) {
      nodes.push(
        <em key={key++}>{renderInlineMarkdown(italicInner, allowColor)}</em>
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

function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-dark-on-surface-variant break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="text-dark-primary mt-0.5">•</span>
              <span className="flex-1">
                {renderInlineMarkdown(trimmed.slice(2))}
              </span>
            </div>
          );
        }
        return <p key={i}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function AiChatCard() {
  const {
    authMode,
    todayDate,
    tasksForSelectedDate,
    selectedDate,
    pendingAiPrompt,
    clearPendingAiPrompt,
    refreshTasks,
    refreshFarm,
    refreshYoutube,
    triggerYoutubePlay,
    bumpNoteRefresh,
  } = useFocus();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contextEpoch, setContextEpoch] = useState(1);
  const [memoryCount, setMemoryCount] = useState(0);
  const [ownerStats, setOwnerStats] = useState({ done: 0, total: 0 });
  const [guestRemaining, setGuestRemaining] = useState(5);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToBottom = useCallback(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, []);

  const loadChatState = useCallback(async () => {
    setErrorMsg(null);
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
      setMessages(store.chatMessages ?? []);
      const res = await fetch("/api/chat");
      if (res.ok) {
        const d = await res.json();
        setGuestRemaining(d.remainingMessages ?? 5);
      }
    }
  }, [authMode]);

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

      setStreaming(true);
      setStreamingText("");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            ...(authMode === "guest"
              ? {
                  guestHistory: nextMessages.slice(-8).map((m) => ({
                    role: m.role,
                    content: m.content,
                  })),
                }
              : {}),
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(err.error || "Không thể gửi tin nhắn.");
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
        let accumulated = "";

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
              if (evt.type === "delta" && evt.content) {
                accumulated += evt.content;
                setStreamingText(accumulated);
              } else if (evt.type === "done" && evt.message) {
                setMessages((prev) => {
                  const updated = [...prev, evt.message!];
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
                if (mutated.includes("farm")) await refreshFarm();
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
                    .catch(() => {});
                }
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch {
        setErrorMsg("Mất kết nối tới Trợ lý AI.");
      } finally {
        setStreaming(false);
        setStreamingText("");
      }
    },
    [
      authMode,
      bumpNoteRefresh,
      contextEpoch,
      messages,
      refreshFarm,
      refreshTasks,
      refreshYoutube,
      streaming,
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
    if (authMode === "owner") {
      const res = await fetch("/api/chat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_context" }),
      });
      if (res.ok) {
        const d = await res.json();
        setContextEpoch(d.contextEpoch ?? contextEpoch + 1);
      }
    } else {
      const next = contextEpoch + 1;
      setContextEpoch(next);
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
    <section className="flex-1 min-h-[420px] max-h-[680px] lg:min-h-0 lg:max-h-none rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 flex flex-col gap-3">
      {/* Compact Top Info Strip */}
      <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-dark-outline-variant">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-4 h-4 text-dark-primary shrink-0" />
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-mono text-[11px] uppercase text-dark-on-surface">
                TRỢ LÝ AI
              </h2>
              <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
            </div>
            <p className="font-mono text-[10px] text-dark-outline truncate">
              {authMode === "owner"
                ? `${displayedTodayDone}/${displayedTodayTotal} việc hôm nay • ${memoryCount} ghi nhớ`
                : `Chế độ thử • còn ${guestRemaining} lượt hôm nay`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetContext}
          title="Làm mới ngữ cảnh hội thoại (vẫn giữ lịch sử cũ)"
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-dark-surface-container border border-dark-outline-variant text-[11px] text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary transition-colors shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Làm mới ngữ cảnh</span>
        </button>
      </header>

      {/* Single Continuous Chat Feed */}
      <div
        ref={feedRef}
        className="flex-1 flex flex-col gap-2.5 overflow-y-auto custom-scroll pr-1"
      >
        {messages.length === 0 && !streaming && (
          <div className="my-auto text-center px-4 py-6">
            <p className="text-sm text-dark-on-surface-variant">
              Chào bạn! Bạn cần mình giúp gì hôm nay?
            </p>
            <p className="text-xs text-dark-outline mt-1">
              Ví dụ: &ldquo;Lên lịch nhiệm vụ tuần này giúp tôi&rdquo;, &ldquo;Đọc
              ghi chú hôm nay&rdquo;, hoặc hỏi bất cứ điều gì như ChatGPT.
            </p>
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
                <div className="self-end max-w-[85%] rounded-lg bg-dark-surface-container-high border border-dark-outline-variant px-3 py-2">
                  <p className="text-[13px] text-dark-on-surface whitespace-pre-wrap break-words">
                    {msg.content}
                  </p>
                </div>
              ) : (
                <div className="self-start w-full rounded-lg bg-dark-surface-container border border-dark-outline-variant px-3 py-2.5">
                  <SimpleMarkdown content={msg.content} />
                </div>
              )}
            </React.Fragment>
          );
        })}

        {streaming && (
          <div className="self-start w-full rounded-lg bg-dark-surface-container border border-dark-outline-variant px-3 py-2.5">
            {streamingText ? (
              <SimpleMarkdown content={streamingText} />
            ) : (
              <span className="font-mono text-xs text-dark-outline animate-pulse">
                Đang suy nghĩ...
              </span>
            )}
          </div>
        )}
      </div>

      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}

      {/* Chat Input */}
      <form
        onSubmit={handleFormSubmit}
        className="flex items-end gap-2 pt-2 border-t border-dark-outline-variant"
      >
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
          placeholder="Nhắn tin cho trợ lý AI (Enter để gửi)..."
          className="flex-1 resize-none rounded bg-dark-surface-container border border-dark-outline-variant px-3 py-2 text-sm text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none custom-scroll"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          aria-label="Gửi tin nhắn"
          className="w-9 h-9 rounded bg-dark-primary text-dark-on-primary flex items-center justify-center hover:bg-dark-secondary disabled:opacity-40 transition-colors shrink-0"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </form>
    </section>
  );
}
