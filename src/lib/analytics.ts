import { addDays, getMonthRange, getTodayDateStr, getWeekRange } from "@/lib/date";
import { queryAll } from "@/lib/db";
import type { FocusSession, Task } from "@/lib/types";

export interface DailyBreakdownItem {
  date: string;
  total: number;
  done: number;
  rate: number;
}

export interface AnalyticsReport {
  period: "week" | "month";
  from: string;
  to: string;
  totalTasks: number;
  completedTasks: number;
  unfinishedTasks: number;
  completionRate: number;
  focusSessionsCount: number;
  focusMinutesTotal: number;
  dailyBreakdown: DailyBreakdownItem[];
  bestDay: DailyBreakdownItem | null;
  unfinishedItems: Task[];
}

export function buildAnalyticsFromRecords(
  period: "week" | "month",
  from: string,
  to: string,
  tasks: Task[],
  sessions: FocusSession[]
): AnalyticsReport {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }

  const byDate = new Map<string, { total: number; done: number }>();
  for (const d of days) {
    byDate.set(d, { total: 0, done: 0 });
  }

  for (const t of tasks) {
    const entry = byDate.get(t.task_date) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (t.status === "done") entry.done += 1;
    byDate.set(t.task_date, entry);
  }

  const dailyBreakdown: DailyBreakdownItem[] = days.map((date) => {
    const entry = byDate.get(date) ?? { total: 0, done: 0 };
    const rate =
      entry.total > 0 ? Math.round((entry.done / entry.total) * 100) : 0;
    return { date, total: entry.total, done: entry.done, rate };
  });

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "done").length;
  const unfinishedItems = tasks.filter((t) => t.status !== "done");
  const unfinishedTasks = unfinishedItems.length;
  const completionRate =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const focusOnly = sessions.filter(
    (s) => s.mode === "focus" && s.completed === 1
  );
  const focusSessionsCount = focusOnly.length;
  const focusMinutesTotal = Math.round(
    focusOnly.reduce((sum, s) => sum + s.duration_sec, 0) / 60
  );

  const activeDays = dailyBreakdown.filter((d) => d.done > 0);
  const bestDay =
    activeDays.length > 0
      ? activeDays.reduce((best, cur) =>
          cur.done > best.done ||
          (cur.done === best.done && cur.rate > best.rate)
            ? cur
            : best
        )
      : null;

  return {
    period,
    from,
    to,
    totalTasks,
    completedTasks,
    unfinishedTasks,
    completionRate,
    focusSessionsCount,
    focusMinutesTotal,
    dailyBreakdown,
    bestDay,
    unfinishedItems,
  };
}

export async function computeAnalytics(
  period: "week" | "month",
  anchorDate?: string
): Promise<AnalyticsReport> {
  const anchor = anchorDate || getTodayDateStr();
  let from: string;
  let to: string;

  if (period === "week") {
    const weekDays = getWeekRange(anchor);
    from = weekDays[0];
    to = weekDays[6];
  } else {
    const [year, month] = anchor.split("-").map(Number);
    const range = getMonthRange(year, month);
    from = range.from;
    to = range.to;
  }

  const tasks = await queryAll<Task>(
    `SELECT * FROM tasks
     WHERE is_deleted = 0 AND task_date >= ? AND task_date <= ?
     ORDER BY task_date ASC, sort_order ASC`,
    [from, to]
  );

  const sessions = await queryAll<FocusSession>(
    `SELECT * FROM focus_sessions
     WHERE session_date >= ? AND session_date <= ?
     ORDER BY started_at ASC`,
    [from, to]
  );

  return buildAnalyticsFromRecords(period, from, to, tasks, sessions);
}
