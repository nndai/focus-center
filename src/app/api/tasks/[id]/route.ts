import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { queryOne, runMutation } from "@/lib/db";
import { awardTaskCompletion } from "@/lib/farm";
import type { FarmRewardResult, Task } from "@/lib/types";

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
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await queryOne<Task>(
    "SELECT * FROM tasks WHERE id = ? AND is_deleted = 0",
    [id]
  );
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
      const today = getTodayDateStr();
      const newId = crypto.randomUUID();
      const maxRow = await queryOne<{ max_order: number | null }>(
        "SELECT MAX(sort_order) AS max_order FROM tasks WHERE task_date = ?",
        [today]
      );
      const nextOrder = (maxRow?.max_order ?? 0) + 1;

      await runMutation(
        `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
         VALUES (?, ?, ?, ?, 'todo', 0, ?, ?, 0, ?, NULL)`,
        [
          newId,
          existing.title,
          today,
          existing.scheduled_time,
          existing.id,
          nextOrder,
          now,
        ]
      );
      const carried = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
        newId,
      ]);
      return NextResponse.json({ task: carried, carried: true });
    }

    const nextTitle = data.title ?? existing.title;
    const nextDate = data.task_date ?? existing.task_date;
    const nextTime =
      data.scheduled_time !== undefined
        ? data.scheduled_time
        : existing.scheduled_time;
    const nextStatus = data.status ?? existing.status;

    let nextRewardClaimed = existing.reward_claimed;
    let nextCompletedAt = existing.completed_at;
    let farmReward: FarmRewardResult | null = null;
    let farm = null;

    if (nextStatus === "done" && existing.status !== "done") {
      nextCompletedAt = now;
      if (existing.reward_claimed === 0) {
        nextRewardClaimed = 1;
        const awarded = await awardTaskCompletion();
        farmReward = awarded.reward;
        farm = awarded.farm;
      }
    } else if (nextStatus === "todo" && existing.status === "done") {
      nextCompletedAt = null;
    }

    await runMutation(
      `UPDATE tasks
       SET title = ?, task_date = ?, scheduled_time = ?, status = ?, reward_claimed = ?, completed_at = ?
       WHERE id = ?`,
      [
        nextTitle,
        nextDate,
        nextTime,
        nextStatus,
        nextRewardClaimed,
        nextCompletedAt,
        id,
      ]
    );

    const updated = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
      id,
    ]);
    return NextResponse.json({ task: updated, farmReward, farm });
  } catch {
    return NextResponse.json(
      { error: "Không thể cập nhật nhiệm vụ." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await runMutation("UPDATE tasks SET is_deleted = 1 WHERE id = ?", [id]);
  return NextResponse.json({ ok: true });
}
