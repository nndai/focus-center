import crypto from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { focusSessions, getDb, withWrite } from "@/lib/db";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

const CreateFocusSessionSchema = z.object({
  mode: z.enum(["focus", "break"]),
  duration_sec: z.number().int().min(10).max(7200),
  started_at: z.string().min(1),
  ended_at: z.string().min(1),
  completed: z.boolean().default(true),
});

export async function GET(request: Request) {
  return withApiLog("pomodoro", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = await getAppConfig();
  const today = getTodayDateStr(new Date(), config.dayResetHour);
  const db = await getDb();
  const countRow = db
    .select({ cnt: count() })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.session_date, today),
        eq(focusSessions.mode, "focus"),
        eq(focusSessions.completed, 1)
      )
    )
    .get();

  return NextResponse.json({
    todayFocusCount: countRow?.cnt ?? 0,
    focusMinutes: config.pomodoro.focusMinutes,
    breakMinutes: config.pomodoro.breakMinutes,
  });
  });
}

export async function POST(request: Request) {
  return withApiLog("pomodoro", request, async () => {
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
    const config = await getAppConfig();
    const today = getTodayDateStr(new Date(), config.dayResetHour);
    const id = crypto.randomUUID();
    const completedInt = completed ? 1 : 0;

    const todayFocusCount = await withWrite((db) => {
      db.insert(focusSessions)
        .values({
          id,
          session_date: today,
          mode,
          duration_sec,
          completed: completedInt,
          started_at,
          ended_at,
        })
        .run();

      const row = db
        .select({ cnt: count() })
        .from(focusSessions)
        .where(
          and(
            eq(focusSessions.session_date, today),
            eq(focusSessions.mode, "focus"),
            eq(focusSessions.completed, 1)
          )
        )
        .get();
      return row?.cnt ?? 0;
    });

    return NextResponse.json(
      {
        session: {
          id,
          session_date: today,
          mode,
          duration_sec,
          completed: completedInt,
        },
        todayFocusCount,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Không thể lưu phiên tập trung." },
      { status: 500 }
    );
  }
  });
}
