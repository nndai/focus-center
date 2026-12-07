import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, getTodayDateStr } from "@/lib/date";
import { chatMessages, dailyNotes, focusSessions, memories, tasks, withWrite } from "@/lib/db";
import { setSetting } from "@/lib/settings";
import { getCachedDailySloganSnapshot } from "@/lib/slogan";
import {
  getCachedWeatherSnapshot,
  setCachedWeather,
  WEATHER_CACHE_TTL_MS,
  type WeatherPayload,
} from "@/lib/weather-cache";

const mockIsOwnerSession = vi.fn<() => Promise<boolean>>();

vi.mock("@/lib/auth", () => ({
  isOwnerSession: () => mockIsOwnerSession(),
}));

import { GET as getBootstrap } from "@/app/api/bootstrap/route";

const SAMPLE_WEATHER: WeatherPayload = {
  city: "TP.HCM",
  current: { temp: 31, humidity: 70, windSpeed: 12, weatherCode: 2 },
  hourly: [{ hourLabel: "14h", temp: 32, weatherCode: 2 }],
  cachedAt: "2026-12-07T06:00:00.000Z",
};

describe("Weather SWR Cache", () => {
  beforeEach(() => {
    vi.useRealTimers();
    const g = globalThis as unknown as { __fcWeatherCache?: Map<string, unknown> };
    g.__fcWeatherCache?.clear();
  });

  it("returns miss -> fresh hit -> stale hit after TTL expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T06:00:00.000Z"));

    // 1. Miss
    expect(getCachedWeatherSnapshot("TP.HCM", 10.823, 106.63)).toEqual({
      data: null,
      stale: true,
    });

    // 2. Fresh hit
    setCachedWeather("TP.HCM", 10.823, 106.63, SAMPLE_WEATHER);
    expect(getCachedWeatherSnapshot("TP.HCM", 10.823, 106.63)).toEqual({
      data: SAMPLE_WEATHER,
      stale: false,
    });

    // Different city stays isolated
    expect(getCachedWeatherSnapshot("Hà Nội", 21.028, 105.854)).toEqual({
      data: null,
      stale: true,
    });

    // 3. Past TTL -> still returns old data, marked stale for background revalidation
    vi.advanceTimersByTime(WEATHER_CACHE_TTL_MS + 1000);
    expect(getCachedWeatherSnapshot("TP.HCM", 10.823, 106.63)).toEqual({
      data: SAMPLE_WEATHER,
      stale: true,
    });

    vi.useRealTimers();
  });
});

describe("Slogan SWR Snapshot & /api/bootstrap", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-bootstrap-test-"));
  const testDbPath = path.join(tmpDir, "bootstrap.db");

  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    globalThis.__focusCenterDbPromise = undefined;
  });

  afterAll(() => {
    globalThis.__focusCenterDbPromise = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    mockIsOwnerSession.mockReset();
    const g = globalThis as unknown as { __fcWeatherCache?: Map<string, unknown> };
    g.__fcWeatherCache?.clear();
  });

  it("returns miss, yesterday stale fallback, and today fresh snapshot for slogan", async () => {
    const today = "2026-12-10";
    const yesterday = "2026-12-09";

    // Neither cached
    expect(await getCachedDailySloganSnapshot(today)).toEqual({
      data: null,
      stale: true,
    });

    // Yesterday cached -> stale fallback
    await setSetting(`daily_slogan_${yesterday}`, {
      en: "Yesterday EN",
      vi: "Yesterday VI",
      source: "ai",
    });
    expect(await getCachedDailySloganSnapshot(today)).toEqual({
      data: {
        date: yesterday,
        en: "Yesterday EN",
        vi: "Yesterday VI",
        source: "ai",
      },
      stale: true,
    });

    // Today cached -> fresh hit
    await setSetting(`daily_slogan_${today}`, {
      en: "Today EN",
      vi: "Today VI",
      source: "ai",
    });
    expect(await getCachedDailySloganSnapshot(today)).toEqual({
      data: {
        date: today,
        en: "Today EN",
        vi: "Today VI",
        source: "ai",
      },
      stale: false,
    });
  });

  it("GET /api/bootstrap isolates guest payload and never leaks owner data", async () => {
    mockIsOwnerSession.mockResolvedValue(false);
    await setSetting("owner_name", "Secret Owner");
    await setSetting("weather", { city: "TP.HCM", lat: 10.8231, lon: 106.6297 });
    setCachedWeather("TP.HCM", 10.8231, 106.6297, SAMPLE_WEATHER);

    const req = new Request("http://127.0.0.1:3000/api/bootstrap", {
      headers: { "cf-connecting-ip": "203.0.113.42" },
    });
    const res = await getBootstrap(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.mode).toBe("guest");
    expect(body.ownerName).toBe("Khách");
    expect(body.weather).toEqual({ city: "TP.HCM", lat: 0, lon: 0 });
    expect(body.weatherData).toEqual(SAMPLE_WEATHER);
    expect(body.weatherStale).toBe(false);
    expect(body.chat?.remainingMessages).toBeTypeOf("number");

    // Must not expose owner collections
    expect(body.selectedTasks).toBeUndefined();
    expect(body.weekTasks).toBeUndefined();
    expect(body.monthTasks).toBeUndefined();
    expect(body.dailyNote).toBeUndefined();
    expect(body.youtubeTracks).toBeUndefined();
    expect(body.chat?.messages).toBeUndefined();
  });

  it("GET /api/bootstrap returns full owner payload with combined tasks, note, pomodoro, youtube, and chat", async () => {
    mockIsOwnerSession.mockResolvedValue(true);
    await setSetting("day_reset_hour", 0);
    const today = getTodayDateStr(new Date(), 0);
    const yesterday = addDays(today, -1);
    const now = new Date().toISOString();

    await setSetting(`daily_slogan_${today}`, {
      en: "Stay focused",
      vi: "Giữ tập trung",
      source: "ai",
    });

    await withWrite((db) => {
      db.insert(tasks)
        .values([
          {
            id: "boot-t1",
            title: "Today Done",
            task_date: today,
            scheduled_time: "09:00",
            status: "done",
            reward_claimed: 1,
            sort_order: 1,
            is_deleted: 0,
            created_at: now,
          },
          {
            id: "boot-t2",
            title: "Today Todo",
            task_date: today,
            scheduled_time: null,
            status: "todo",
            reward_claimed: 0,
            sort_order: 2,
            is_deleted: 0,
            created_at: now,
          },
          {
            id: "boot-y1",
            title: "Yesterday Unfinished",
            task_date: yesterday,
            scheduled_time: null,
            status: "todo",
            reward_claimed: 0,
            sort_order: 1,
            is_deleted: 0,
            created_at: now,
          },
        ])
        .run();

      db.insert(focusSessions)
        .values({
          id: "boot-p1",
          session_date: today,
          mode: "focus",
          duration_sec: 1500,
          completed: 1,
          started_at: now,
          ended_at: now,
        })
        .run();

      db.insert(dailyNotes)
        .values({
          id: "boot-n1",
          note_date: today,
          content: "Bootstrap note content",
          updated_at: now,
        })
        .run();

      db.insert(chatMessages)
        .values({
          id: "boot-c1",
          role: "user",
          content: "Hello",
          context_epoch: 1,
          created_at: now,
        })
        .run();

      db.insert(memories)
        .values({
          id: "boot-m1",
          category: "preference",
          content: "Likes synthwave",
          created_at: now,
          updated_at: now,
        })
        .run();
    });

    const req = new Request("http://127.0.0.1:3000/api/bootstrap");
    const res = await getBootstrap(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.mode).toBe("owner");
    expect(body.today).toBe(today);
    expect(body.slogan).toEqual({
      date: today,
      en: "Stay focused",
      vi: "Giữ tập trung",
      source: "ai",
    });
    expect(body.sloganStale).toBe(false);
    expect(body.selectedTasks).toHaveLength(2);
    expect(body.yesterdayUnfinished).toHaveLength(1);
    expect(body.yesterdayUnfinished[0].id).toBe("boot-y1");
    expect(body.todayFocusCount).toBe(1);
    expect(body.youtubeTracks.length).toBeGreaterThanOrEqual(1);
    expect(body.dailyNote?.content).toBe("Bootstrap note content");
    expect(body.chat?.messages).toHaveLength(1);
    expect(body.chat?.memoryCount).toBe(1);
    expect(body.chat?.todayDone).toBe(1);
    expect(body.chat?.todayTotal).toBe(2);
  });
});
