import crypto from "node:crypto";
import { and, eq, max } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { getDb, tasks, withWrite } from "@/lib/db";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

const PatchTaskSchema = z.object({
  action: z.enum(["carry_to_today"]).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  task_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scheduled_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  status: z.enum(["todo", "done"]).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withApiLog("tasks", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const existing = db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.is_deleted, 0)))
    .get();
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy nhiệm vụ." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const parsed = PatchTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();

    if (data.action === "carry_to_today") {
      const config = await getAppConfig();
      const today = getTodayDateStr(new Date(), config.dayResetHour);
      const newId = crypto.randomUUID();
      const carried = await withWrite((writeDb) => {
        const maxRow = writeDb
          .select({ maxOrder: max(tasks.sort_order) })
          .from(tasks)
          .where(eq(tasks.task_date, today))
          .get();
        const nextOrder = (maxRow?.maxOrder ?? 0) + 1;

        writeDb
          .insert(tasks)
          .values({
            id: newId,
            title: existing.title,
            task_date: today,
            scheduled_time: existing.scheduled_time,
            status: "todo",
            reward_claimed: 0,
            carried_from_id: existing.id,
            sort_order: nextOrder,
            is_deleted: 0,
            created_at: now,
            completed_at: null,
          })
          .run();
        return writeDb.select().from(tasks).where(eq(tasks.id, newId)).get();
      });
      return NextResponse.json({ task: carried, carried: true });
    }

    const nextTitle = data.title ?? existing.title;
    const nextDate = data.task_date ?? existing.task_date;
    const nextTime =
      data.scheduled_time !== undefined
        ? data.scheduled_time
        : existing.scheduled_time;
    const nextStatus = data.status ?? existing.status;

    let nextCompletedAt = existing.completed_at;
    if (nextStatus === "done" && existing.status !== "done") {
      nextCompletedAt = now;
    } else if (nextStatus === "todo" && existing.status === "done") {
      nextCompletedAt = null;
    }

    const updated = await withWrite((writeDb) => {
      writeDb
        .update(tasks)
        .set({
          title: nextTitle,
          task_date: nextDate,
          scheduled_time: nextTime,
          status: nextStatus,
          completed_at: nextCompletedAt,
        })
        .where(eq(tasks.id, id))
        .run();
      return writeDb.select().from(tasks).where(eq(tasks.id, id)).get();
    });

    return NextResponse.json({ task: updated });
  } catch {
    return NextResponse.json(
      { error: "Không thể cập nhật nhiệm vụ." },
      { status: 500 }
    );
  }
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withApiLog("tasks", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await withWrite((writeDb) => {
    writeDb.update(tasks).set({ is_deleted: 1 }).where(eq(tasks.id, id)).run();
  });
  return NextResponse.json({ ok: true });
  });
}
