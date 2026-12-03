import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import type { DailyNote } from "@/lib/types";

export const dynamic = "force-dynamic";

const PutNoteSchema = z.object({
  note_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  content: z.string().max(50000),
});

export async function GET(request: Request) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date") || getTodayDateStr();

  const note = await queryOne<DailyNote>(
    "SELECT * FROM daily_notes WHERE note_date = ?",
    [date]
  );

  const recentRows = await queryAll<{ note_date: string }>(
    "SELECT note_date FROM daily_notes WHERE content != '' ORDER BY note_date DESC LIMIT 14"
  );

  return NextResponse.json({
    note: note ?? { id: "", note_date: date, content: "", updated_at: "" },
    recentDates: recentRows.map((r) => r.note_date),
  });
}

export async function PUT(request: Request) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = PutNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu ghi chú không hợp lệ." },
        { status: 400 }
      );
    }

    const { note_date, content } = parsed.data;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    await runMutation(
      `INSERT INTO daily_notes (id, note_date, content, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(note_date) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
      [id, note_date, content, now]
    );

    const updated = await queryOne<DailyNote>(
      "SELECT * FROM daily_notes WHERE note_date = ?",
      [note_date]
    );

    return NextResponse.json({ note: updated });
  } catch {
    return NextResponse.json(
      { error: "Không thể lưu ghi chú." },
      { status: 500 }
    );
  }
}
