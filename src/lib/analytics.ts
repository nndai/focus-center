import { getMonthRange, getTodayDateStr, getWeekRange } from "@/lib/date";
import { queryAll } from "@/lib/db";
import {
  buildAnalyticsFromRecords,
  type AnalyticsReport,
} from "@/lib/analytics-shared";
import type { FocusSession, Task } from "@/lib/types";

export type { AnalyticsReport, DailyBreakdownItem } from "@/lib/analytics-shared";
export { buildAnalyticsFromRecords };

/**
 * Queries SQLite tasks and focus sessions for a week or month range and computes the analytics report.
 */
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
