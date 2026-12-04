import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getMonthRange, getTodayDateStr, getWeekRange } from "@/lib/date";
import { focusSessions, getDb, tasks } from "@/lib/db";
import {
  buildAnalyticsFromRecords,
  type AnalyticsReport,
} from "@/lib/analytics-shared";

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

  const db = await getDb();

  const taskRows = db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.is_deleted, 0),
        gte(tasks.task_date, from),
        lte(tasks.task_date, to)
      )
    )
    .orderBy(asc(tasks.task_date), asc(tasks.sort_order))
    .all();

  const sessionRows = db
    .select()
    .from(focusSessions)
    .where(
      and(
        gte(focusSessions.session_date, from),
        lte(focusSessions.session_date, to)
      )
    )
    .orderBy(asc(focusSessions.started_at))
    .all();

  return buildAnalyticsFromRecords(period, from, to, taskRows, sessionRows);
}
