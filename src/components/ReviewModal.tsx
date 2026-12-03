"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import {
  buildAnalyticsFromRecords,
  type AnalyticsReport,
} from "@/lib/analytics-shared";
import { getMonthRange, getWeekRange } from "@/lib/date";

/**
 * Weekly/monthly productivity analytics modal with AI review prompt trigger.
 */
export function ReviewModal() {
  const {
    reviewOpen,
    setReviewOpen,
    authMode,
    todayDate,
    guestAllTasks,
    guestSessions,
    triggerAiPrompt,
  } = useFocus();

  const [period, setPeriod] = useState<"week" | "month">("week");
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!reviewOpen) return;
    if (authMode === "owner") {
      setLoading(true);
      fetch(`/api/analytics?period=${period}&date=${todayDate}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.report) setReport(d.report);
        })
        .finally(() => setLoading(false));
    } else {
      let from: string;
      let to: string;
      if (period === "week") {
        const w = getWeekRange(todayDate);
        from = w[0];
        to = w[6];
      } else {
        const [y, m] = todayDate.split("-").map(Number);
        const r = getMonthRange(y, m);
        from = r.from;
        to = r.to;
      }
      const tasks = guestAllTasks.filter(
        (t) => t.task_date >= from && t.task_date <= to
      );
      const sessions = guestSessions.filter(
        (s) => s.session_date >= from && s.session_date <= to
      );
      setReport(buildAnalyticsFromRecords(period, from, to, tasks, sessions));
    }
  }, [reviewOpen, period, authMode, todayDate, guestAllTasks, guestSessions]);

  useEffect(() => {
    if (!reviewOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReviewOpen(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [reviewOpen, setReviewOpen]);

  if (!reviewOpen) return null;

  function handleAskAi() {
    const label = period === "week" ? "tuần này" : "tháng này";
    const summary = report
      ? `Phân tích hiệu quả làm việc ${label} (${report.from} đến ${report.to}): tôi đã hoàn thành ${report.completedTasks}/${report.totalTasks} nhiệm vụ (${report.completionRate}%) và ${report.focusSessionsCount} phiên Pomodoro (${report.focusMinutesTotal} phút). Hãy nhận xét điểm mạnh, các việc còn tồn đọng và gợi ý cách sắp xếp lịch hiệu quả hơn.`
      : `Hãy phân tích hiệu quả làm việc ${label} của tôi và đưa ra gợi ý cải thiện.`;
    setReviewOpen(false);
    triggerAiPrompt(summary);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setReviewOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto custom-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">
              Tổng hợp &amp; Hiệu quả
            </h2>
            {report && (
              <p className="font-mono text-[11px] text-dark-outline">
                {report.from} → {report.to}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded bg-dark-surface-container border border-dark-outline-variant p-0.5">
              <button
                type="button"
                onClick={() => setPeriod("week")}
                className={`px-2.5 py-1 rounded text-xs font-mono ${
                  period === "week"
                    ? "bg-dark-primary text-dark-on-primary"
                    : "text-dark-on-surface-variant"
                }`}
              >
                Tuần này
              </button>
              <button
                type="button"
                onClick={() => setPeriod("month")}
                className={`px-2.5 py-1 rounded text-xs font-mono ${
                  period === "month"
                    ? "bg-dark-primary text-dark-on-primary"
                    : "text-dark-on-surface-variant"
                }`}
              >
                Tháng này
              </button>
            </div>
            <button
              type="button"
              onClick={() => setReviewOpen(false)}
              aria-label="Đóng báo cáo"
              className="w-8 h-8 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant hover:border-dark-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading || !report ? (
          <p className="text-xs text-dark-outline py-8 text-center">
            Đang tổng hợp dữ liệu...
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3">
                <span className="font-mono text-[10px] uppercase text-dark-outline">
                  TỔNG VIỆC
                </span>
                <p className="font-display text-2xl font-bold text-dark-on-surface tabular-nums mt-0.5">
                  {report.totalTasks}
                </p>
              </div>
              <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3">
                <span className="font-mono text-[10px] uppercase text-dark-outline">
                  HOÀN THÀNH
                </span>
                <p className="font-display text-2xl font-bold text-success tabular-nums mt-0.5">
                  {report.completedTasks}
                </p>
              </div>
              <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3">
                <span className="font-mono text-[10px] uppercase text-dark-outline">
                  HIỆU QUẢ
                </span>
                <p className="font-display text-2xl font-bold text-dark-primary tabular-nums mt-0.5">
                  {report.completionRate}%
                </p>
              </div>
              <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3">
                <span className="font-mono text-[10px] uppercase text-dark-outline">
                  POMODORO
                </span>
                <p className="font-display text-2xl font-bold text-dark-tertiary tabular-nums mt-0.5">
                  {report.focusSessionsCount}
                </p>
              </div>
            </div>

            {/* Daily Bar Breakdown */}
            <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase text-dark-outline">
                  TIẾN ĐỘ THEO NGÀY
                </span>
                {report.bestDay && (
                  <span className="font-mono text-[11px] text-success">
                    Tốt nhất: {report.bestDay.date.slice(5)} ({report.bestDay.done}/{report.bestDay.total})
                  </span>
                )}
              </div>
              <div className="flex items-end gap-1 h-20 pt-2">
                {report.dailyBreakdown.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.done}/${d.total} (${d.rate}%)`}
                    className="flex-1 flex flex-col items-center gap-1 h-full justify-end"
                  >
                    <div className="w-full bg-dark-surface-container-highest rounded-sm h-14 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-gradient-to-t from-dark-primary to-success rounded-sm transition-all"
                        style={{
                          height: `${d.total > 0 ? Math.max(12, d.rate) : 0}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[9px] text-dark-outline">
                      {d.date.slice(8)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Unfinished Items */}
            {report.unfinishedItems.length > 0 && (
              <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3 flex flex-col gap-1.5">
                <span className="font-mono text-[11px] uppercase text-dark-outline">
                  CHƯA HOÀN THÀNH ({report.unfinishedItems.length})
                </span>
                <ul className="flex flex-col gap-1 max-h-28 overflow-y-auto custom-scroll">
                  {report.unfinishedItems.map((t) => (
                    <li
                      key={t.id}
                      className="text-xs text-dark-on-surface-variant flex items-center justify-between gap-2"
                    >
                      <span className="truncate">• {t.title}</span>
                      <span className="font-mono text-[10px] text-dark-outline shrink-0">
                        {t.task_date.slice(5)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={handleAskAi}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded bg-dark-primary text-dark-on-primary text-sm font-medium hover:bg-dark-secondary transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Nhờ AI phân tích &amp; gợi ý</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
