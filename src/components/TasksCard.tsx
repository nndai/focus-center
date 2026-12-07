"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { addDays } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import type { Task } from "@/lib/types";

function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${d}/${m}`;
}

/**
 * Daily task checklist card supporting inline CRUD, date navigation, and carrying over unfinished tasks.
 */
export function TasksCard() {
  const { t } = useI18n();
  const {
    todayDate,
    selectedDate,
    setSelectedDate,
    tasksForSelectedDate,
    yesterdayUnfinished,
    createTask,
    toggleTask,
    updateTask,
    deleteTask,
    carryAllYesterday,
    carryTaskToToday,
  } = useFocus();

  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTime, setEditTime] = useState("");

  const [showYesterdayList, setShowYesterdayList] = useState(false);
  const yesterdayPopoverRef = useRef<HTMLDivElement | null>(null);
  const yesterdayTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!showYesterdayList) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        yesterdayPopoverRef.current?.contains(target) ||
        yesterdayTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setShowYesterdayList(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowYesterdayList(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showYesterdayList]);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});

  async function handleToggle(task: Task) {
    if (togglingIds[task.id]) return;
    setTogglingIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      await toggleTask(task);
    } finally {
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  const doneCount = tasksForSelectedDate.filter(
    (t) => t.status === "done"
  ).length;
  const totalCount = tasksForSelectedDate.length;
  const isToday = selectedDate === todayDate;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await createTask({
      title: newTitle.trim(),
      task_date: selectedDate,
      scheduled_time: newTime.trim() || null,
    });
    setNewTitle("");
    setNewTime("");
    setShowAdd(false);
  }

  function startEdit(task: Task) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditTime(task.scheduled_time ?? "");
  }

  async function saveEdit(id: string) {
    if (!editTitle.trim()) return;
    await updateTask(id, {
      title: editTitle.trim(),
      scheduled_time: editTime.trim() || null,
    });
    setEditingId(null);
  }

  return (
    <section className="relative bento-card rounded-lg border border-dark-outline-variant p-4 flex flex-col gap-2">
      <div className="flex-1 flex flex-col gap-2 min-h-0">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-mono text-[11px] uppercase text-dark-outline">
              {t.tasks.title}
            </h2>
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-dark-primary/10 text-dark-primary tabular-nums">
              {doneCount}/{totalCount}
            </span>
            <div className="flex items-center gap-0.5 ml-1">
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                aria-label={t.tasks.prevDayAria}
                className="w-5 h-5 rounded btn-icon flex items-center justify-center"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayDate)}
                className={`h-5 px-1.5 inline-flex items-center justify-center rounded font-mono text-[10px] leading-none border transition-colors ${
                  isToday
                    ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary"
                    : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-primary"
                }`}
              >
                {isToday ? t.common.today : formatShortDate(selectedDate)}
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                aria-label={t.tasks.nextDayAria}
                className="w-5 h-5 rounded btn-icon flex items-center justify-center"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isToday && yesterdayUnfinished.length > 0 && (
              <button
                ref={yesterdayTriggerRef}
                type="button"
                onClick={() => setShowYesterdayList((v) => !v)}
                title={t.tasks.yesterdayUnfinished(yesterdayUnfinished.length)}
                aria-expanded={showYesterdayList}
                className={`inline-flex items-center gap-1 h-[26px] px-2 rounded font-mono text-[11px] leading-none border transition-colors shrink-0 ${
                  showYesterdayList
                    ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary"
                    : "bg-amber-500/10 border-amber-500/35 text-amber-600 dark:text-amber-400 hover:border-amber-500/70"
                }`}
              >
                <History className="w-3 h-3 shrink-0" />
                <span className="tabular-nums">{yesterdayUnfinished.length}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded btn-secondary text-xs transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.tasks.add}</span>
            </button>
          </div>
        </header>

        {/* Floating carry-over popover (zero layout shift on card height) */}
        {isToday && yesterdayUnfinished.length > 0 && showYesterdayList && (
          <div
            ref={yesterdayPopoverRef}
            className="absolute left-4 right-4 top-12 z-30 rounded-md bg-dark-surface-container-low border border-dark-primary/45 p-2.5 shadow-xl flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-dark-on-surface truncate">
                {t.tasks.yesterdayUnfinished(yesterdayUnfinished.length)}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await carryAllYesterday();
                  setShowYesterdayList(false);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded btn-primary text-[11px] leading-none transition-colors shrink-0"
              >
                <span>{t.tasks.carryAll}</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </button>
            </div>
            <div className="flex flex-col gap-1 pt-1.5 border-t border-dark-outline-variant max-h-40 overflow-y-auto custom-scroll pr-0.5">
              {yesterdayUnfinished.map((yt) => (
                <div
                  key={yt.id}
                  className="flex items-center justify-between gap-2 text-xs text-dark-on-surface-variant py-0.5"
                >
                  <span className="truncate">• {yt.title}</span>
                  <button
                    type="button"
                    onClick={() => carryTaskToToday(yt.id)}
                    className="text-[11px] text-dark-primary hover:underline shrink-0"
                  >
                    {t.tasks.carryOne}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Inline Add Form */}
        {showAdd && (
          <form onSubmit={handleAdd} className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t.tasks.inputPlaceholder}
              className="flex-1 min-w-0 rounded bg-dark-surface-container border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
            />
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              title={t.tasks.timeTitle}
              className="w-20 rounded bg-dark-surface-container border border-dark-outline-variant px-1.5 py-1.5 font-mono text-[11px] text-dark-on-surface focus:border-dark-primary focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded btn-primary text-xs shrink-0"
            >
              {t.common.save}
            </button>
          </form>
        )}

        {/* Task List — fills remaining card height on md+ without stretching grid row */}
        <div className="relative flex-1 min-h-[210px]">
          <div className="flex flex-col gap-1 max-h-[260px] md:max-h-none md:absolute md:inset-0 overflow-y-auto custom-scroll pr-1">
          {tasksForSelectedDate.length === 0 ? (
            <p className="text-xs text-dark-outline py-3 text-center">
              {t.tasks.emptyForDate(formatShortDate(selectedDate))}
            </p>
          ) : (
            tasksForSelectedDate.map((task) => {
              const isDone = task.status === "done";
              if (editingId === task.id) {
                return (
                  <div
                    key={task.id}
                    className="flex items-center gap-1.5 py-0.5"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 min-w-0 rounded bg-dark-surface-container border border-dark-primary px-2 py-1 text-xs text-dark-on-surface focus:outline-none"
                    />
                    <input
                      type="time"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                      className="w-20 rounded bg-dark-surface-container border border-dark-outline-variant px-1.5 py-1 font-mono text-[11px] text-dark-on-surface"
                    />
                    <button
                      type="button"
                      onClick={() => saveEdit(task.id)}
                      className="p-1 text-success hover:bg-dark-surface-container rounded"
                      aria-label={t.tasks.saveEditAria}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1 text-dark-outline hover:text-dark-on-surface rounded"
                      aria-label={t.tasks.cancelEditAria}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              }

              const isToggling = Boolean(togglingIds[task.id]);

              return (
                <div
                  key={task.id}
                  className="flex items-center group px-2 py-1 -mx-1 rounded-md hover:bg-dark-surface-container/80 transition-colors"
                >
                  <label
                    className={`inline-flex items-center gap-2.5 min-w-0 flex-1 ${
                      isToggling ? "cursor-wait" : "cursor-pointer"
                    }`}
                  >
                    {isToggling ? (
                      <Loader2 className="w-4 h-4 text-dark-primary animate-spin shrink-0" />
                    ) : (
                      <span className="relative inline-flex items-center justify-center shrink-0">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => handleToggle(task)}
                          className="sr-only peer"
                        />
                        <span
                          className={`w-4 h-4 rounded-[5px] border flex items-center justify-center transition-all duration-200 ease-out peer-focus-visible:ring-2 peer-focus-visible:ring-dark-primary/60 ${
                            isDone
                              ? "bg-success border-success text-white shadow-[0_0_8px_rgb(var(--fc-success)/0.45)] scale-100"
                              : "bg-dark-surface-container border-dark-outline/60 group-hover:border-success/75 group-hover:bg-success/10"
                          }`}
                        >
                          <Check
                            className={`w-3 h-3 stroke-[3] transition-all duration-200 ease-out ${
                              isDone
                                ? "opacity-100 scale-100"
                                : "opacity-0 scale-50"
                            }`}
                          />
                        </span>
                      </span>
                    )}
                    <span
                      className={`text-sm truncate transition-all duration-200 ${
                        isDone
                          ? "line-through text-dark-outline opacity-65"
                          : "text-dark-on-surface group-hover:text-dark-primary"
                      }`}
                    >
                      {task.title}
                    </span>
                    {task.carried_from_id && (
                      <span className="font-mono text-[10px] text-dark-outline shrink-0">
                        {t.tasks.carriedTag}
                      </span>
                    )}
                    {task.scheduled_time && (
                      <span className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant text-dark-tertiary shrink-0 transition-transform duration-200 ease-out">
                        {task.scheduled_time}
                      </span>
                    )}
                  </label>

                  <div className="flex items-center gap-0.5 max-w-0 opacity-0 ml-0 overflow-hidden group-hover:max-w-[52px] group-hover:opacity-100 group-hover:ml-1.5 transition-all duration-200 ease-out shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(task)}
                      aria-label={t.tasks.editAria}
                      className="p-1 rounded text-dark-outline hover:text-dark-primary shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={t.tasks.deleteAria}
                      className="p-1 rounded text-dark-outline hover:text-red-500 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          </div>
        </div>
      </div>
    </section>
  );
}
