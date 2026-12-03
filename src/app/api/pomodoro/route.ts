import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { queryOne, runMutation } from "@/lib/db";
import { awardPomodoroCompletion } from "@/lib/farm";
import { getAppConfig } from "@/lib/settings";
import type { FarmRewardResult } from "@/lib/types";

export const dynamic = "force-dynamic";

const CreateFocusSessionSchema = z.object({
  mode: z.enum(["focus", "break"]),
  duration_sec: z.number().int().min(10).max(7200),
  started_at: z.string().min(1),
  ended_at: z.string().min(1),
  completed: z.boolean().default(true),
});

export async function GET() {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = getTodayDateStr();
  const countRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM focus_sessions
     WHERE session_date = ? AND mode = 'focus' AND completed = 1`,
    [today]
  );
  const config = await getAppConfig();

  return NextResponse.json({
    todayFocusCount: countRow?.cnt ?? 0,
    focusMinutes: config.pomodoro.focusMinutes,
    breakMinutes: config.pomodoro.breakMinutes,
  });
}

export async function POST(request: Request) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = CreateFocusSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu phiên tập trung không hợp lệ." },
        { status: 400 }
      );
    }

    const { mode, duration_sec, started_at, ended_at, completed } = parsed.data;
    const today = getTodayDateStr();
    const id = crypto.randomUUID();

    await runMutation(
      `INSERT INTO focus_sessions (id, session_date, mode, duration_sec, completed, started_at, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, today, mode, duration_sec, completed ? 1 : 0, started_at, ended_at]
    );

    let farmReward: FarmRewardResult | null = null;
    let farm = null;
    if (mode === "focus" && completed) {
      const awarded = await awardPomodoroCompletion();
      farmReward = awarded.reward;
      farm = awarded.farm;
    }

    const countRow = await queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM focus_sessions
       WHERE session_date = ? AND mode = 'focus' AND completed = 1`,
      [today]
    );

    return NextResponse.json(
      {
        session: { id, session_date: today, mode, duration_sec, completed: completed ? 1 : 0 },
        farmReward,
        farm,
        todayFocusCount: countRow?.cnt ?? 0,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Không thể lưu phiên tập trung." },
      { status: 500 }
    );
  }
}
