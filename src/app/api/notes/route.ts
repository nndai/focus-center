import crypto from "node:crypto";
import { desc, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { dailyNotes, getDb, withWrite } from "@/lib/db";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

const PutNoteSchema = z.object({
  note_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  content: z.string().max(50000),
});

export async function GET(request: Request) {
  return withApiLog("notes", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const date =
    dateParam || getTodayDateStr(new Date(), (await getAppConfig()).dayResetHour);
  const db = await getDb();

  const note = db
    .select()
    .from(dailyNotes)
    .where(eq(dailyNotes.note_date, date))
    .get();

  const recentRows = db
    .select({ note_date: dailyNotes.note_date })
    .from(dailyNotes)
    .where(ne(dailyNotes.content, ""))
    .orderBy(desc(dailyNotes.note_date))
    .limit(14)
    .all();

  return NextResponse.json({
    note: note ?? { id: "", note_date: date, content: "", updated_at: "" },
    recentDates: recentRows.map((r) => r.note_date),
  });
  });
}

export async function PUT(request: Request) {
  return withApiLog("notes", request, async () => {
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

    const updated = await withWrite((db) => {
      db.insert(dailyNotes)
        .values({ id, note_date, content, updated_at: now })
        .onConflictDoUpdate({
          target: dailyNotes.note_date,
          set: { content, updated_at: now },
        })
        .run();
      return db
        .select()
        .from(dailyNotes)
        .where(eq(dailyNotes.note_date, note_date))
        .get();
    });

    return NextResponse.json({ note: updated });
  } catch {
    return NextResponse.json(
      { error: "Không thể lưu ghi chú." },
      { status: 500 }
    );
  }
  });
}
