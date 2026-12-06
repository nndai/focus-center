import crypto from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  lte,
  notInArray,
} from "drizzle-orm";
import { NextResponse } from "next/server";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import type { BootstrapPayload } from "@/lib/bootstrap";
import {
  addDays,
  getMonthRange,
  getTodayDateStr,
  getWeekRange,
} from "@/lib/date";
import {
  chatMessages,
  dailyNotes,
  focusSessions,
  getDb,
  memories,
  tasks,
  withWrite,
  youtubeTracks,
} from "@/lib/db";
import { getClientIp, getGuestRemaining } from "@/lib/rate-limit";
import { getAppConfig } from "@/lib/settings";
import { getCachedDailySloganSnapshot } from "@/lib/slogan";
import { getCachedWeatherSnapshot } from "@/lib/weather-cache";

export const dynamic = "force-dynamic";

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
  return withApiLog("bootstrap", request, async () => {
    const isOwner = await isOwnerSession();
    const config = await getAppConfig();
    const today = getTodayDateStr(new Date(), config.dayResetHour);
    const weatherSnap = getCachedWeatherSnapshot(
      config.weather.city,
      config.weather.lat,
      config.weather.lon
    );
    const sloganSnap = await getCachedDailySloganSnapshot(today);

    const base: BootstrapPayload = {
      mode: isOwner ? "owner" : "guest",
      today,
      ownerName: isOwner ? config.ownerName : "Khách",
      weather: isOwner
        ? config.weather
        : { city: config.weather.city, lat: 0, lon: 0 },
      pomodoro: config.pomodoro,
      dayResetHour: config.dayResetHour,
      aiConfigured: isOwner
        ? Boolean(config.ai.apiKey)
        : Boolean(config.guestAi.apiKey),
      appRelease: process.env.APP_RELEASE?.trim() || "dev",
      weatherData: weatherSnap.data,
      weatherStale: weatherSnap.stale,
      slogan: sloganSnap.data,
      sloganStale: sloganSnap.stale,
    };

    if (!isOwner) {
      const ip = getClientIp(request);
      base.chat = {
        remainingMessages: getGuestRemaining(ip),
      };
      return NextResponse.json(base);
    }

    await ensureDefaultTracks();
    const db = await getDb();

    // 1. Combined tasks query covering today, current week, and current month
    const weekDays = getWeekRange(today);
    const weekFrom = weekDays[0];
    const weekTo = weekDays[6];
    const [todayY, todayM] = today.split("-").map(Number);
    const { from: monthFrom, to: monthTo } = getMonthRange(todayY, todayM);
    const rangeFrom = weekFrom < monthFrom ? weekFrom : monthFrom;
    const rangeTo = weekTo > monthTo ? weekTo : monthTo;

    const rangeTasks = db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.is_deleted, 0),
          gte(tasks.task_date, rangeFrom),
          lte(tasks.task_date, rangeTo)
        )
      )
      .orderBy(asc(tasks.task_date), asc(tasks.sort_order), asc(tasks.created_at))
      .all();

    const selectedTasks = rangeTasks.filter((t) => t.task_date === today);
    const weekTasks = rangeTasks.filter(
      (t) => t.task_date >= weekFrom && t.task_date <= weekTo
    );
    const monthTasks = rangeTasks.filter(
      (t) => t.task_date >= monthFrom && t.task_date <= monthTo
    );

    // Yesterday unfinished tasks (not yet carried over)
    const yesterday = addDays(today, -1);
    const carriedIds = db
      .select({ carriedFromId: tasks.carried_from_id })
      .from(tasks)
      .where(and(isNotNull(tasks.carried_from_id), eq(tasks.is_deleted, 0)))
      .all()
      .map((r) => r.carriedFromId)
      .filter((v): v is string => Boolean(v));

    const yesterdayConditions = [
      eq(tasks.is_deleted, 0),
      eq(tasks.task_date, yesterday),
      eq(tasks.status, "todo"),
    ];
    if (carriedIds.length > 0) {
      yesterdayConditions.push(notInArray(tasks.id, carriedIds));
    }
    const yesterdayUnfinished = db
      .select()
      .from(tasks)
      .where(and(...yesterdayConditions))
      .orderBy(asc(tasks.sort_order), asc(tasks.created_at))
      .all();

    // 2. Pomodoro completed focus count today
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

    // 3. YouTube tracks
    const tracks = db
      .select()
      .from(youtubeTracks)
      .orderBy(asc(youtubeTracks.sort_order), asc(youtubeTracks.created_at))
      .all();

    // 4. Today's daily note
    const noteRow = db
      .select()
      .from(dailyNotes)
      .where(eq(dailyNotes.note_date, today))
      .get();

    // 5. Chat history & memory count
    const messages = db
      .select()
      .from(chatMessages)
      .orderBy(desc(chatMessages.created_at))
      .limit(100)
      .all()
      .reverse();
    const memRow = db.select({ cnt: count() }).from(memories).get();

    base.selectedTasks = selectedTasks;
    base.weekTasks = weekTasks;
    base.monthTasks = monthTasks;
    base.yesterdayUnfinished = yesterdayUnfinished;
    base.todayFocusCount = countRow?.cnt ?? 0;
    base.youtubeTracks = tracks;
    base.dailyNote = noteRow ?? {
      id: "",
      note_date: today,
      content: "",
      updated_at: "",
    };
    base.chat = {
      messages,
      contextEpoch: config.chatContextEpoch,
      memoryCount: memRow?.cnt ?? 0,
      todayDone: selectedTasks.filter((t) => t.status === "done").length,
      todayTotal: selectedTasks.length,
    };

    return NextResponse.json(base);
  });
}
