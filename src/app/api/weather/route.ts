import { NextResponse } from "next/server";
import { withApiLog } from "@/lib/api-log";
import { getVnTimeParts } from "@/lib/date";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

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

const CACHE_TTL_MS = 20 * 60 * 1000;
const weatherCache = new Map<
  string,
  { expiresAt: number; payload: WeatherPayload }
>();

function buildFallbackWeather(city: string): WeatherPayload {
  const { hour } = getVnTimeParts();
  const hourly = Array.from({ length: 6 }, (_, i) => {
    const h = (hour + (i + 1) * 2) % 24;
    return {
      hourLabel: `${String(h).padStart(2, "0")}h`,
      temp: 25 - Math.abs(i - 2),
      weatherCode: i === 2 ? 61 : 2,
    };
  });
  return {
    city,
    current: {
      temp: 27,
      humidity: 68,
      windSpeed: 11,
      weatherCode: 2,
    },
    hourly,
    cachedAt: new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  return withApiLog("weather", request, async () => {
  const config = await getAppConfig();
  const { city, lat, lon } = config.weather;
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${city}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code` +
      `&hourly=temperature_2m,weather_code&timezone=Asia%2FHo_Chi_Minh&forecast_days=2`;

    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        weather_code?: number[];
      };
    };

    const nowParts = getVnTimeParts();
    const nowHourKey = `${nowParts.year}-${String(nowParts.month).padStart(2, "0")}-${String(nowParts.day).padStart(2, "0")}T${String(nowParts.hour).padStart(2, "0")}:00`;

    const times = data.hourly?.time ?? [];
    const temps = data.hourly?.temperature_2m ?? [];
    const codes = data.hourly?.weather_code ?? [];

    let startIndex = times.findIndex((t) => t >= nowHourKey);
    if (startIndex < 0) startIndex = 0;

    const hourly: WeatherPayload["hourly"] = [];
    for (let offset = 2; hourly.length < 6 && startIndex + offset < times.length; offset += 2) {
      const idx = startIndex + offset;
      const timeStr = times[idx];
      const hh = timeStr.slice(11, 13);
      hourly.push({
        hourLabel: `${hh}h`,
        temp: Math.round(temps[idx] ?? 26),
        weatherCode: codes[idx] ?? 2,
      });
    }

    const payload: WeatherPayload = {
      city,
      current: {
        temp: Math.round(data.current?.temperature_2m ?? 27),
        humidity: Math.round(data.current?.relative_humidity_2m ?? 68),
        windSpeed: Math.round(data.current?.wind_speed_10m ?? 10),
        weatherCode: data.current?.weather_code ?? 2,
      },
      hourly: hourly.length > 0 ? hourly : buildFallbackWeather(city).hourly,
      cachedAt: new Date().toISOString(),
    };

    weatherCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    return NextResponse.json(payload);
  } catch {
    return NextResponse.json(buildFallbackWeather(city));
  }
  });
}
