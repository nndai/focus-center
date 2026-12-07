"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ClockFading,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { useI18n } from "@/lib/i18n";

function playGentleChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    const repeats = 4;
    const cycleGap = 1.25; // ~5 seconds total duration

    for (let r = 0; r < repeats; r++) {
      const cycleStart = now + r * cycleGap;
      notes.forEach((freq, i) => {
        const start = cycleStart + i * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    }
  } catch {
    // ignore audio errors
  }
}

/**
 * Focus/break Pomodoro timer card with live countdown and session recording.
 */
export function PomodoroCard() {
  const { locale, t } = useI18n();
  const {
    ready,
    todayDate,
    pomodoroConfig,
    todayFocusCount,
    bootstrapSlogan,
    updatePomodoroDurations,
    recordFocusCompletion,
  } = useFocus();

  const [slogan, setSlogan] = useState<{ en: string; vi: string } | null>(null);
  const [isSloganMultiline, setIsSloganMultiline] = useState(false);
  const sloganRef = useRef<HTMLParagraphElement | null>(null);
  const consumedBootstrapSloganRef = useRef<typeof bootstrapSlogan>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;

    if (
      bootstrapSlogan &&
      consumedBootstrapSloganRef.current !== bootstrapSlogan
    ) {
      consumedBootstrapSloganRef.current = bootstrapSlogan;
      if (bootstrapSlogan.data?.en && bootstrapSlogan.data?.vi) {
        setSlogan({ en: bootstrapSlogan.data.en, vi: bootstrapSlogan.data.vi });
      }
      if (
        !bootstrapSlogan.stale &&
        bootstrapSlogan.data?.date === todayDate &&
        bootstrapSlogan.data.en &&
        bootstrapSlogan.data.vi
      ) {
        return;
      }
    }

    fetch(`/api/slogan?date=${encodeURIComponent(todayDate)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.en && d?.vi) {
          setSlogan({ en: d.en, vi: d.vi });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ready, todayDate, bootstrapSlogan]);

  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [running, setRunning] = useState(false);
  const [remainingSec, setRemainingSec] = useState(
    pomodoroConfig.focusMinutes * 60
  );

  useEffect(() => {
    const el = sloganRef.current;
    if (!el) return;
    const checkWrap = () => {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 18;
      setIsSloganMultiline(el.offsetHeight > lineHeight * 1.5);
    };
    checkWrap();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(checkWrap);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slogan, locale]);

  const targetEndAtRef = useRef<number | null>(null);
  const startedAtRef = useRef<string>(new Date().toISOString());

  const totalSec =
    (mode === "focus"
      ? pomodoroConfig.focusMinutes
      : pomodoroConfig.breakMinutes) * 60;

  // Sync remainingSec when idle and config/mode changes
  useEffect(() => {
    if (!running) {
      setRemainingSec(
        (mode === "focus"
          ? pomodoroConfig.focusMinutes
          : pomodoroConfig.breakMinutes) * 60
      );
    }
  }, [mode, pomodoroConfig.focusMinutes, pomodoroConfig.breakMinutes, running]);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      if (!targetEndAtRef.current) return;
      const diffMs = targetEndAtRef.current - Date.now();
      const nextSec = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSec(nextSec);

      if (nextSec <= 0) {
        clearInterval(interval);
        targetEndAtRef.current = null;
        setRunning(false);
        playGentleChime();
        recordFocusCompletion(mode, totalSec, startedAtRef.current);

        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        ) {
          new Notification(
            mode === "focus"
              ? "Hoàn thành phiên tập trung!"
              : "Hết giờ nghỉ, quay lại tập trung nào!",
            {
              body:
                mode === "focus"
                  ? "Tuyệt vời! Nghỉ ngơi vài phút trước phiên tiếp theo nhé."
                  : "Bấm Bắt đầu cho phiên tiếp theo.",
            }
          );
        }
        setMode((prev) => (prev === "focus" ? "break" : "focus"));
      }
    }, 250);

    return () => clearInterval(interval);
  }, [running, mode, totalSec, recordFocusCompletion]);

  function handleToggle() {
    if (running) {
      if (targetEndAtRef.current) {
        const left = Math.max(
          0,
          Math.ceil((targetEndAtRef.current - Date.now()) / 1000)
        );
        setRemainingSec(left);
      }
      targetEndAtRef.current = null;
      setRunning(false);
    } else {
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "default"
      ) {
        Notification.requestPermission().catch(() => { });
      }
      startedAtRef.current = new Date().toISOString();
      targetEndAtRef.current = Date.now() + remainingSec * 1000;
      setRunning(true);
    }
  }

  function handleReset() {
    targetEndAtRef.current = null;
    setRunning(false);
    setRemainingSec(totalSec);
  }

  function switchMode(next: "focus" | "break") {
    targetEndAtRef.current = null;
    setRunning(false);
    setMode(next);
  }

  function adjustActiveMinutes(delta: number) {
    if (running) return;
    if (mode === "focus") {
      const cur = pomodoroConfig.focusMinutes;
      const next =
        delta > 0 && cur < 5 ? 5 : Math.max(1, Math.min(120, cur + delta));
      updatePomodoroDurations(next, pomodoroConfig.breakMinutes);
    } else {
      const next = Math.max(1, Math.min(60, pomodoroConfig.breakMinutes + delta));
      updatePomodoroDurations(pomodoroConfig.focusMinutes, next);
    }
  }

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");
  const pct =
    totalSec > 0
      ? Math.min(100, Math.max(0, Math.round(((totalSec - remainingSec) / totalSec) * 100)))
      : 0;

  return (
    <section className="bento-card rounded-lg border border-dark-outline-variant p-4 lg:p-5 flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ClockFading className="w-3.5 h-3.5 text-dark-primary shrink-0" />
          <h2 className="inline-flex items-center font-mono text-[11px] leading-none uppercase text-dark-outline">
            {t.pomodoro.title}
          </h2>
          <span
            title={t.pomodoro.sessionsBadgeTitle(todayFocusCount)}
            className="inline-flex items-center font-mono text-[10px] leading-none px-1.5 py-1 rounded bg-success/15 text-success tabular-nums"
          >
            {t.pomodoro.sessionsBadge(todayFocusCount)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Focus duration pill with inline - / + when selected & idle */}
          <div
            className={`inline-flex items-center gap-0.5 rounded font-mono text-[11px] border transition-colors ${mode === "focus"
              ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary px-1 py-0.5"
              : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-outline px-2 py-0.5"
              }`}
          >
            {mode === "focus" && !running && (
              <button
                type="button"
                onClick={() => adjustActiveMinutes(-5)}
                title={t.pomodoro.decreaseFocusTitle}
                aria-label={t.pomodoro.decreaseFocusAria}
                className="text-dark-primary/75 hover:text-dark-primary hover:bg-dark-primary/15 active:scale-90 rounded p-0.5 transition-all"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => switchMode("focus")}
              title={
                locale === "vi"
                  ? "Thời gian tập trung (Focus)"
                  : "Focus session duration"
              }
              className="px-0.5"
            >
              {pomodoroConfig.focusMinutes}m
            </button>
            {mode === "focus" && !running && (
              <button
                type="button"
                onClick={() => adjustActiveMinutes(5)}
                title={t.pomodoro.increaseFocusTitle}
                aria-label={t.pomodoro.increaseFocusAria}
                className="text-dark-primary/75 hover:text-dark-primary hover:bg-dark-primary/15 active:scale-90 rounded p-0.5 transition-all"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            )}
          </div>

          {/* Break duration pill with inline - / + when selected & idle */}
          <div
            className={`inline-flex items-center gap-0.5 rounded font-mono text-[11px] border transition-colors ${mode === "break"
              ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary px-1 py-0.5"
              : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-outline px-2 py-0.5"
              }`}
          >
            {mode === "break" && !running && (
              <button
                type="button"
                onClick={() => adjustActiveMinutes(-1)}
                title={t.pomodoro.decreaseBreakTitle}
                aria-label={t.pomodoro.decreaseBreakAria}
                className="text-dark-primary/75 hover:text-dark-primary hover:bg-dark-primary/15 active:scale-90 rounded p-0.5 transition-all"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => switchMode("break")}
              title={
                locale === "vi"
                  ? "Thời gian nghỉ ngơi (Break)"
                  : "Short break duration"
              }
              className="px-0.5"
            >
              {pomodoroConfig.breakMinutes}m
            </button>
            {mode === "break" && !running && (
              <button
                type="button"
                onClick={() => adjustActiveMinutes(1)}
                title={t.pomodoro.increaseBreakTitle}
                aria-label={t.pomodoro.increaseBreakAria}
                className="text-dark-primary/75 hover:text-dark-primary hover:bg-dark-primary/15 active:scale-90 rounded p-0.5 transition-all"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex items-center justify-between gap-3 py-0.5">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-4xl sm:text-5xl leading-none tracking-tight font-bold text-dark-on-surface tabular-nums">
            {mm}:{ss}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${running ? "text-dark-tertiary" : "text-success"
              }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${running ? "bg-dark-tertiary animate-pulse" : "bg-success"
                }`}
            />
            <span>
              {running
                ? mode === "focus"
                  ? t.pomodoro.statusFocus
                  : t.pomodoro.statusBreak
                : t.pomodoro.statusReady}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggle}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded btn-primary text-xs transition-colors"
          >
            {running ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>
              {running
                ? t.pomodoro.pause
                : mode === "break"
                  ? t.pomodoro.startBreak
                  : t.pomodoro.start}
            </span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label={t.pomodoro.resetAria}
            className="w-8 h-8 rounded btn-icon flex items-center justify-center transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="relative w-full h-2 rounded-full bg-dark-surface-container-highest p-0.5">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-dark-primary to-dark-tertiary relative flex items-center justify-end transition-[width] duration-500 ease-out ${
              running || pct > 0 ? "min-w-[6px]" : ""
            }`}
            style={{ width: `${pct}%` }}
          >
            {(running || pct > 0) && (
              <span className="w-1.5 h-1.5 rounded-full bg-sky-700 dark:bg-white shadow-[0_0_6px_rgba(2,132,199,0.65)] dark:shadow-[0_0_6px_rgba(125,207,255,0.9)] shrink-0" />
            )}
          </div>
        </div>
        <div
          className={`flex items-center justify-center text-center ${
            isSloganMultiline ? "-mb-2" : "pt-1 mt-2"
          }`}
        >
          <p
            ref={sloganRef}
            className="text-[13px] italic font-normal text-dark-on-surface leading-[1.4]"
          >
            <span className="font-bold not-italic text-dark-primary mr-0.5">&ldquo;</span>
            {slogan ? slogan[locale] : t.pomodoro.sloganLoading}
            <span className="font-bold not-italic text-dark-primary ml-0.5">&rdquo;</span>
          </p>
        </div>
      </div>
    </section>
  );
}
