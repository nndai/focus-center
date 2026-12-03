"use client";

import React, { useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { getMonthCalendarGrid, getWeekRange } from "@/lib/date";

const WEEKDAY_HEADERS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/**
 * Monthly calendar card displaying task indicators per day and switching the active selected date.
 */
export function CalendarCard() {
  const {
    todayDate,
    selectedDate,
    setSelectedDate,
    calendarMonth,
    setCalendarMonth,
    weekTasksByDate,
    monthTasksByDate,
    setReviewOpen,
  } = useFocus();

  const [hoveredWeekDate, setHoveredWeekDate] = useState<string | null>(null);

  const currentWeekSet = useMemo(
    () => new Set(getWeekRange(todayDate)),
    [todayDate]
  );

  const cells = useMemo(() => {
    const grid = getMonthCalendarGrid(calendarMonth.year, calendarMonth.month);
    const lastRow = grid.slice(35);
    const hasCurrentMonthInLastRow = lastRow.some((c) => c.inCurrentMonth);
    return hasCurrentMonthInLastRow ? grid : grid.slice(0, 35);
  }, [calendarMonth.year, calendarMonth.month]);

  function changeMonth(delta: number) {
    let nextMonth = calendarMonth.month + delta;
    let nextYear = calendarMonth.year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setCalendarMonth(nextYear, nextMonth);
  }

  const hoveredTasks = hoveredWeekDate
    ? weekTasksByDate[hoveredWeekDate] ?? []
    : [];

  return (
    <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-4 flex flex-col gap-2 relative">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Tháng trước"
            className="w-6 h-6 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <h2 className="font-mono text-[11px] uppercase text-dark-on-surface px-1">
            THÁNG {String(calendarMonth.month).padStart(2, "0")} •{" "}
            {calendarMonth.year}
          </h2>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="Tháng sau"
            className="w-6 h-6 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setReviewOpen(true)}
          title="Báo cáo hiệu quả Tuần / Tháng"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant text-[11px] font-mono text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary transition-colors"
        >
          <BarChart3 className="w-3 h-3" />
          <span>Hiệu quả</span>
        </button>
      </header>

      {/* Compact Calendar Grid */}
      <div className="grid grid-cols-7 gap-0.5 text-center font-mono text-[11px] tabular-nums relative">
        {WEEKDAY_HEADERS.map((h) => (
          <span key={h} className="text-dark-outline text-[10px] py-0.5">
            {h}
          </span>
        ))}

        {cells.map((cell) => {
          const isToday = cell.dateStr === todayDate;
          const isSelected = cell.dateStr === selectedDate;
          const isInCurrentWeek = currentWeekSet.has(cell.dateStr);
          const dayTasks = isInCurrentWeek
            ? weekTasksByDate[cell.dateStr] ?? []
            : monthTasksByDate[cell.dateStr] ?? [];
          const hasTasks = dayTasks.length > 0;
          const allDone =
            hasTasks && dayTasks.every((t) => t.status === "done");

          return (
            <button
              key={cell.dateStr}
              type="button"
              onClick={() => setSelectedDate(cell.dateStr)}
              onMouseEnter={() => {
                if (isInCurrentWeek) setHoveredWeekDate(cell.dateStr);
              }}
              onMouseLeave={() => {
                if (hoveredWeekDate === cell.dateStr) setHoveredWeekDate(null);
              }}
              className={`relative h-6 rounded transition-colors flex items-center justify-center leading-none ${
                isToday
                  ? "bg-dark-primary text-dark-on-primary font-semibold"
                  : isSelected
                  ? "bg-dark-surface-container-high border border-dark-primary text-dark-primary"
                  : isInCurrentWeek
                  ? "bg-dark-surface-container/60 text-dark-on-surface hover:bg-dark-surface-container-high"
                  : cell.inCurrentMonth
                  ? "text-dark-on-surface hover:bg-dark-surface-container"
                  : "text-dark-outline/50 hover:bg-dark-surface-container/40"
              }`}
            >
              <span>{cell.day}</span>
              {hasTasks && (
                <span
                  className={`absolute top-0.5 right-0.5 w-1 h-1 rounded-full ${
                    isToday
                      ? "bg-dark-on-primary"
                      : allDone
                      ? "bg-success"
                      : "bg-dark-tertiary"
                  }`}
                />
              )}
            </button>
          );
        })}

        {/* Weekly Hover Popover */}
        {hoveredWeekDate && (
          <div className="pointer-events-none absolute left-0 right-0 -top-2 -translate-y-full z-30 rounded-md bg-dark-surface-container-lowest border border-dark-primary/60 p-2.5 shadow-xl text-left">
            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-dark-outline-variant">
              <span className="font-mono text-[10px] text-dark-primary">
                TUẦN NÀY • {hoveredWeekDate.split("-").reverse().join("/")}
              </span>
              <span className="font-mono text-[10px] text-dark-outline">
                {hoveredTasks.filter((t) => t.status === "done").length}/
                {hoveredTasks.length} xong
              </span>
            </div>
            {hoveredTasks.length === 0 ? (
              <p className="text-[11px] text-dark-outline">
                Chưa có nhiệm vụ trong ngày này.
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {hoveredTasks.slice(0, 5).map((t) => (
                  <li
                    key={t.id}
                    className={`text-[11px] truncate ${
                      t.status === "done"
                        ? "text-dark-outline line-through"
                        : "text-dark-on-surface"
                    }`}
                  >
                    {t.status === "done" ? "✓" : "○"} {t.title}
                    {t.scheduled_time ? ` (${t.scheduled_time})` : ""}
                  </li>
                ))}
                {hoveredTasks.length > 5 && (
                  <li className="text-[10px] text-dark-outline">
                    +{hoveredTasks.length - 5} việc khác...
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
