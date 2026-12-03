import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import type { YoutubeTrack } from "@/lib/types";
import { parseYoutubeUrl } from "@/lib/youtube";

export const dynamic = "force-dynamic";

const CreateTrackSchema = z.object({
  url: z.string().trim().min(1),
  title: z.string().trim().max(120).optional(),
});

const DEFAULT_TRACKS = [
  {
    title: "Lofi Hip Hop Radio — Beats to Relax/Study",
    youtube_url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    video_id: "jfKfPfyJRdk",
  },
  {
    title: "Synthwave Radio — Chill Synth / Focus",
    youtube_url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
    video_id: "4xDzrJKXOOY",
  },
];

async function ensureDefaultTracks(): Promise<void> {
  const countRow = await queryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM youtube_tracks"
  );
  if ((countRow?.cnt ?? 0) === 0) {
    const now = new Date().toISOString();
    for (let i = 0; i < DEFAULT_TRACKS.length; i++) {
      const t = DEFAULT_TRACKS[i];
      await runMutation(
        `INSERT INTO youtube_tracks (id, title, youtube_url, video_id, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), t.title, t.youtube_url, t.video_id, i + 1, now]
      );
    }
  }
}

export async function GET() {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureDefaultTracks();
  const tracks = await queryAll<YoutubeTrack>(
    "SELECT * FROM youtube_tracks ORDER BY sort_order ASC, created_at ASC"
  );
  return NextResponse.json({ tracks });
}

export async function POST(request: Request) {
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

    const maxRow = await queryOne<{ max_order: number | null }>(
      "SELECT MAX(sort_order) AS max_order FROM youtube_tracks"
    );
    const id = crypto.randomUUID();
    const title = parsed.data.title?.trim() || `YouTube • ${yt.videoId}`;
    const now = new Date().toISOString();

    await runMutation(
      `INSERT INTO youtube_tracks (id, title, youtube_url, video_id, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, title, yt.normalizedUrl, yt.videoId, (maxRow?.max_order ?? 0) + 1, now]
    );

    const track = await queryOne<YoutubeTrack>(
      "SELECT * FROM youtube_tracks WHERE id = ?",
      [id]
    );
    return NextResponse.json({ track }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Không thể thêm bài nhạc." },
      { status: 500 }
    );
  }
}
