import { eq } from "drizzle-orm";
import { appSettings, getDb, withWrite } from "@/lib/db";

export interface WeatherConfig {
  city: string;
  lat: number;
  lon: number;
}

export interface PomodoroConfig {
  focusMinutes: number;
  breakMinutes: number;
}

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiLimitsConfig {
  ownerMaxOutputTokens: number;
  guestMaxOutputTokens: number;
  summaryMaxTokens: number;
  maxMemories: number;
  maxToolCalls: number;
  guestDailyLimit: number;
  guestMaxInputChars: number;
  aiTimeoutMs: number;
}

export interface AppConfig {
  ownerName: string;
  weather: WeatherConfig;
  pomodoro: PomodoroConfig;
  dayResetHour: number;
  ai: AiConfig;
  guestAi: AiConfig;
  limits: AiLimitsConfig;
  chatContextEpoch: number;
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getDb();
  const row = db
    .select({ value_json: appSettings.value_json })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .get();
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  const now = new Date().toISOString();
  const valueJson = JSON.stringify(value);
  await withWrite((db) => {
    db.insert(appSettings)
      .values({ key, value_json: valueJson, updated_at: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value_json: valueJson, updated_at: now },
      })
      .run();
  });
}

/**
 * Loads app settings from SQLite and AI provider/limit configs strictly from environment variables.
 */
export async function getAppConfig(): Promise<AppConfig> {
  const ownerName = await getSetting<string>("owner_name", "Ngọc Đại");

  const defaultWeather: WeatherConfig = {
    city: process.env.WEATHER_CITY?.trim() || "TP.HCM",
    lat: Number(process.env.WEATHER_LAT) || 10.8231,
    lon: Number(process.env.WEATHER_LON) || 106.6297,
  };
  const weather = await getSetting<WeatherConfig>("weather", defaultWeather);

  const defaultPomodoro: PomodoroConfig = {
    focusMinutes: 25,
    breakMinutes: 5,
  };
  const pomodoro = await getSetting<PomodoroConfig>("pomodoro", defaultPomodoro);

  const ai: AiConfig = {
    baseUrl: process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1",
    apiKey: process.env.AI_API_KEY?.trim() || "",
    model: process.env.AI_MODEL?.trim() || "gpt-4o-mini",
  };

  // Guest uses its own API key strictly (never falls back to Owner's key)
  const guestAi: AiConfig = {
    baseUrl: process.env.GUEST_AI_BASE_URL?.trim() || ai.baseUrl,
    apiKey: process.env.GUEST_AI_API_KEY?.trim() || "",
    model: process.env.GUEST_AI_MODEL?.trim() || ai.model,
  };

  const limits: AiLimitsConfig = {
    ownerMaxOutputTokens: readPositiveInt(process.env.AI_MAX_OUTPUT_TOKENS, 2000),
    guestMaxOutputTokens: readPositiveInt(
      process.env.GUEST_AI_MAX_OUTPUT_TOKENS,
      500
    ),
    summaryMaxTokens: readPositiveInt(process.env.AI_SUMMARY_MAX_TOKENS, 400),
    maxMemories: readPositiveInt(process.env.AI_MAX_MEMORIES, 50),
    maxToolCalls: Math.min(
      50,
      readPositiveInt(process.env.AI_MAX_TOOL_CALLS, 10)
    ),
    guestDailyLimit: readPositiveInt(process.env.GUEST_AI_DAILY_LIMIT, 5),
    guestMaxInputChars: readPositiveInt(
      process.env.GUEST_AI_MAX_INPUT_CHARS,
      500
    ),
    aiTimeoutMs: readPositiveInt(process.env.AI_TIMEOUT_MS, 60000),
  };

  const chatContextEpoch = await getSetting<number>("chat_context_epoch", 1);
  const rawDayReset = await getSetting<number>("day_reset_hour", 0);
  const dayResetHour =
    Number.isFinite(rawDayReset) && rawDayReset >= 0 && rawDayReset <= 6
      ? Math.floor(rawDayReset)
      : 0;

  return {
    ownerName,
    weather,
    pomodoro,
    dayResetHour,
    ai,
    guestAi,
    limits,
    chatContextEpoch,
  };
}
