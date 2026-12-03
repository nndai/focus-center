import { queryOne, runMutation } from "@/lib/db";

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

export interface AppConfig {
  ownerName: string;
  weather: WeatherConfig;
  pomodoro: PomodoroConfig;
  ai: AiConfig;
  chatContextEpoch: number;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await queryOne<{ value_json: string }>(
    "SELECT value_json FROM app_settings WHERE key = ?",
    [key]
  );
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  const now = new Date().toISOString();
  await runMutation(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), now]
  );
}

/**
 * Merges persisted SQLite settings with environment defaults to return the active app config.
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

  const envAi: AiConfig = {
    baseUrl: process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1",
    apiKey: process.env.AI_API_KEY?.trim() || "",
    model: process.env.AI_MODEL?.trim() || "gpt-4o-mini",
  };
  const storedAi = await getSetting<Partial<AiConfig>>("ai_config", {});
  const ai: AiConfig = {
    baseUrl: storedAi.baseUrl?.trim() || envAi.baseUrl,
    apiKey: storedAi.apiKey?.trim() || envAi.apiKey,
    model: storedAi.model?.trim() || envAi.model,
  };

  const chatContextEpoch = await getSetting<number>("chat_context_epoch", 1);

  return { ownerName, weather, pomodoro, ai, chatContextEpoch };
}
