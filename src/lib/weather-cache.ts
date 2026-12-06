export interface WeatherPayload {
  city: string;
  current: {
    temp: number;
    humidity: number;
    windSpeed: number;
    weatherCode: number;
  };
  hourly: Array<{
    hourLabel: string;
    temp: number;
    weatherCode: number;
  }>;
  cachedAt: string;
}

export const WEATHER_CACHE_TTL_MS = 20 * 60 * 1000;

interface WeatherCacheEntry {
  expiresAt: number;
  payload: WeatherPayload;
}

// Keep cache on globalThis so route bundles share the same in-memory Map in dev & prod.
const globalForWeather = globalThis as unknown as {
  __fcWeatherCache?: Map<string, WeatherCacheEntry>;
};

const weatherCache =
  globalForWeather.__fcWeatherCache ??
  (globalForWeather.__fcWeatherCache = new Map<string, WeatherCacheEntry>());

export function buildWeatherCacheKey(
  city: string,
  lat: number,
  lon: number
): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)},${city}`;
}

/**
 * Returns cached weather immediately without hitting external APIs.
 * `stale` is true when missing or past TTL so the client can revalidate in the background.
 */
export function getCachedWeatherSnapshot(
  city: string,
  lat: number,
  lon: number
): { data: WeatherPayload | null; stale: boolean } {
  const key = buildWeatherCacheKey(city, lat, lon);
  const entry = weatherCache.get(key);
  if (!entry) {
    return { data: null, stale: true };
  }
  return {
    data: entry.payload,
    stale: entry.expiresAt <= Date.now(),
  };
}

export function setCachedWeather(
  city: string,
  lat: number,
  lon: number,
  payload: WeatherPayload
): void {
  const key = buildWeatherCacheKey(city, lat, lon);
  weatherCache.set(key, {
    expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
    payload,
  });
}
