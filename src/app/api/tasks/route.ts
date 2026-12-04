import crypto from "node:crypto";
import {
  and,
  asc,
  eq,
  gte,
  isNotNull,
  lte,
  max,
  notInArray,
} from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { addDays, getTodayDateStr } from "@/lib/date";
import { getDb, tasks, withWrite } from "@/lib/db";
import { getAppConfig } from "@/lib/settings";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";

const DateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TimeStrSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .nullable()
  .optional();

const SingleTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  task_date: DateStrSchema.optional(),
  scheduled_time: TimeStrSchema,
});

const BatchTaskSchema = z.object({
  tasks: z.array(SingleTaskSchema).min(1).max(50),
});

export async function GET(request: Request) {
  return withApiLog("tasks", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const config = await getAppConfig();
  const today = getTodayDateStr(new Date(), config.dayResetHour);
  const db = await getDb();

  if (fromParam && toParam) {
    const taskList = db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.is_deleted, 0),
          gte(tasks.task_date, fromParam),
          lte(tasks.task_date, toParam)
        )
      )
      .orderBy(asc(tasks.task_date), asc(tasks.sort_order), asc(tasks.created_at))
      .all();
    return NextResponse.json({ tasks: taskList });
  }

  const targetDate = dateParam || today;
  const taskList = db
    .select()
    .from(tasks)
    .where(and(eq(tasks.is_deleted, 0), eq(tasks.task_date, targetDate)))
    .orderBy(asc(tasks.sort_order), asc(tasks.created_at))
    .all();

  let yesterdayUnfinished: Task[] = [];
  if (targetDate === today) {
    const yesterday = addDays(today, -1);
    const carriedIds = db
      .select({ carriedFromId: tasks.carried_from_id })
      .from(tasks)
      .where(and(isNotNull(tasks.carried_from_id), eq(tasks.is_deleted, 0)))
      .all()
      .map((r) => r.carriedFromId)
      .filter((v): v is string => Boolean(v));

    const conditions = [
      eq(tasks.is_deleted, 0),
      eq(tasks.task_date, yesterday),
      eq(tasks.status, "todo"),
    ];
    if (carriedIds.length > 0) {
      conditions.push(notInArray(tasks.id, carriedIds));
    }

    yesterdayUnfinished = db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(asc(tasks.sort_order), asc(tasks.created_at))
      .all();
  }

  return NextResponse.json({ tasks: taskList, yesterdayUnfinished });
  });
}

export async function POST(request: Request) {
  return withApiLog("tasks", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const config = await getAppConfig();
    const today = getTodayDateStr(new Date(), config.dayResetHour);

    const batchParsed = BatchTaskSchema.safeParse(body);
    const items = batchParsed.success
      ? batchParsed.data.tasks
      : [SingleTaskSchema.parse(body)];

    const now = new Date().toISOString();
    const created = await withWrite((db) => {
      const rows: Task[] = [];
      for (const item of items) {
        const taskDate = item.task_date || today;
        const maxRow = db
          .select({ maxOrder: max(tasks.sort_order) })
          .from(tasks)
          .where(eq(tasks.task_date, taskDate))
          .get();
        const nextOrder = (maxRow?.maxOrder ?? 0) + 1;
        const id = crypto.randomUUID();
        const scheduledTime = item.scheduled_time ?? null;

        db.insert(tasks)
          .values({
            id,
            title: item.title,
            task_date: taskDate,
            scheduled_time: scheduledTime,
            status: "todo",
            reward_claimed: 0,
            carried_from_id: null,
            sort_order: nextOrder,
            is_deleted: 0,
            created_at: now,
            completed_at: null,
          })
          .run();

        const row = db.select().from(tasks).where(eq(tasks.id, id)).get();
        if (row) rows.push(row);
      }
      return rows;
    });

    return NextResponse.json(
      { tasks: created, task: created[0] },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu nhiệm vụ không hợp lệ." },
      { status: 400 }
    );
  }
  });
}
