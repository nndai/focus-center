import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { addDays, getTodayDateStr } from "@/lib/date";
import { queryAll, queryOne, runMutation } from "@/lib/db";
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
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const today = getTodayDateStr();

  if (fromParam && toParam) {
    const tasks = await queryAll<Task>(
      `SELECT * FROM tasks
       WHERE is_deleted = 0 AND task_date >= ? AND task_date <= ?
       ORDER BY task_date ASC, sort_order ASC, created_at ASC`,
      [fromParam, toParam]
    );
    return NextResponse.json({ tasks });
  }

  const targetDate = dateParam || today;
  const tasks = await queryAll<Task>(
    `SELECT * FROM tasks
     WHERE is_deleted = 0 AND task_date = ?
     ORDER BY sort_order ASC, created_at ASC`,
    [targetDate]
  );

  let yesterdayUnfinished: Task[] = [];
  if (targetDate === today) {
    const yesterday = addDays(today, -1);
    yesterdayUnfinished = await queryAll<Task>(
      `SELECT y.* FROM tasks y
       WHERE y.is_deleted = 0
         AND y.task_date = ?
         AND y.status = 'todo'
         AND NOT EXISTS (
           SELECT 1 FROM tasks c
           WHERE c.carried_from_id = y.id AND c.is_deleted = 0
         )
       ORDER BY y.sort_order ASC, y.created_at ASC`,
      [yesterday]
    );
  }

  return NextResponse.json({ tasks, yesterdayUnfinished });
}

export async function POST(request: Request) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const today = getTodayDateStr();

    const batchParsed = BatchTaskSchema.safeParse(body);
    const items = batchParsed.success
      ? batchParsed.data.tasks
      : [SingleTaskSchema.parse(body)];

    const now = new Date().toISOString();
    const created: Task[] = [];

    for (const item of items) {
      const taskDate = item.task_date || today;
      const maxRow = await queryOne<{ max_order: number | null }>(
        "SELECT MAX(sort_order) AS max_order FROM tasks WHERE task_date = ?",
        [taskDate]
      );
      const nextOrder = (maxRow?.max_order ?? 0) + 1;
      const id = crypto.randomUUID();
      const scheduledTime = item.scheduled_time ?? null;

      await runMutation(
        `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
         VALUES (?, ?, ?, ?, 'todo', 0, NULL, ?, 0, ?, NULL)`,
        [id, item.title, taskDate, scheduledTime, nextOrder, now]
      );

      const row = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [id]);
      if (row) created.push(row);
    }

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
}
