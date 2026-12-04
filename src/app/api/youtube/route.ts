import crypto from "node:crypto";
import { asc, count, eq, max } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getDb, withWrite, youtubeTracks } from "@/lib/db";
import { parseYoutubeUrl } from "@/lib/youtube";

export const dynamic = "force-dynamic";

const CreateTrackSchema = z.object({
  url: z.string().trim().min(1),
  title: z.string().trim().max(120).optional(),
});

const DEFAULT_TRACKS = [
  {
    title: "Synthwave Radio — Chill Synth / Focus",
    youtube_url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
    video_id: "4xDzrJKXOOY",
  },
];

async function ensureDefaultTracks(): Promise<void> {
  const db = await getDb();
  const countRow = db.select({ cnt: count() }).from(youtubeTracks).get();
  if ((countRow?.cnt ?? 0) === 0) {
    const now = new Date().toISOString();
    await withWrite((writeDb) => {
      for (let i = 0; i < DEFAULT_TRACKS.length; i++) {
        const t = DEFAULT_TRACKS[i];
        writeDb
          .insert(youtubeTracks)
          .values({
            id: crypto.randomUUID(),
            title: t.title,
            youtube_url: t.youtube_url,
            video_id: t.video_id,
            sort_order: i + 1,
            created_at: now,
          })
          .run();
      }
    });
  }
}

export async function GET(request: Request) {
  return withApiLog("youtube", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureDefaultTracks();
  const db = await getDb();
  const tracks = db
    .select()
    .from(youtubeTracks)
    .orderBy(asc(youtubeTracks.sort_order), asc(youtubeTracks.created_at))
    .all();
  return NextResponse.json({ tracks });
  });
}

export async function POST(request: Request) {
  return withApiLog("youtube", request, async () => {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = CreateTrackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Vui lòng nhập link YouTube hợp lệ." },
        { status: 400 }
      );
    }

    const yt = parseYoutubeUrl(parsed.data.url);
    if (!yt) {
      return NextResponse.json(
        { error: "Link YouTube không đúng định dạng." },
        { status: 400 }
      );
    }

    const id = crypto.randomUUID();
    const title = parsed.data.title?.trim() || `YouTube • ${yt.videoId}`;
    const now = new Date().toISOString();

    const track = await withWrite((db) => {
      const maxRow = db
        .select({ maxOrder: max(youtubeTracks.sort_order) })
        .from(youtubeTracks)
        .get();
      db.insert(youtubeTracks)
        .values({
          id,
          title,
          youtube_url: yt.normalizedUrl,
          video_id: yt.videoId,
          sort_order: (maxRow?.maxOrder ?? 0) + 1,
          created_at: now,
        })
        .run();
      return db
        .select()
        .from(youtubeTracks)
        .where(eq(youtubeTracks.id, id))
        .get();
    });

    return NextResponse.json({ track }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Không thể thêm bài nhạc." },
      { status: 500 }
    );
  }
  });
}
