"use client";

import React, { useEffect, useState } from "react";
import {
  Cloud,
  CloudRain,
  CloudSun,
  Moon,
  Settings,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import {
  formatVietnameseDate,
  getDayProgress,
  getGreetingByHour,
  getIsoWeekNumber,
  getVnTimeParts,
  getYearProgress,
} from "@/lib/date";

interface WeatherData {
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
}

function WeatherIcon({
  code,
  className = "w-4 h-4",
}: {
  code: number;
  className?: string;
}) {
  if (code >= 51) return <CloudRain className={`${className} text-dark-tertiary`} />;
  if (code === 0 || code === 1) return <Sun className={`${className} text-dark-primary`} />;
  if (code === 2) return <CloudSun className={`${className} text-dark-tertiary`} />;
  return <Cloud className={`${className} text-dark-secondary`} />;
}

/**
 * Top status card showing live Vietnam clock, greeting, weather forecast, and year/day progress.
 */
export function TelemetryHero() {
  const { authMode, ownerName, weatherConfig, setSettingsOpen } = useFocus();

  const [now, setNow] = useState<Date | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setWeather(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [weatherConfig.city, weatherConfig.lat, weatherConfig.lon]);

  const parts = now ? getVnTimeParts(now) : null;
  const hh = parts ? String(parts.hour).padStart(2, "0") : "--";
  const mm = parts ? String(parts.minute).padStart(2, "0") : "--";
  const ss = parts ? String(parts.second).padStart(2, "0") : "--";
  const greeting = parts
    ? getGreetingByHour(parts.hour)
    : { text: "Xin chào", icon: "sun" as const };
  const weekNum = now ? getIsoWeekNumber(now) : "--";
  const dateText = now ? formatVietnameseDate(now) : "Đang tải ngày...";
  const yearPct = now ? getYearProgress(now) : 0;
  const dayPct = now ? getDayProgress(now) : 0;
  const displayYear = parts ? parts.year : 2026;

  const GreetingIcon =
    greeting.icon === "sunrise"
      ? Sunrise
      : greeting.icon === "sun"
      ? Sun
      : greeting.icon === "sunset"
      ? Sunset
      : Moon;

  return (
    <section className="md:col-span-2 bento-card rounded-lg border border-dark-outline-variant p-4 flex flex-col gap-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <GreetingIcon className="w-3.5 h-3.5 text-dark-primary shrink-0" />
            <span className="text-xs text-dark-on-surface-variant">
              {greeting.text}, {ownerName}
            </span>
            <span className="font-mono text-[11px] text-dark-outline">
              • Tuần {weekNum}
            </span>
          </div>
          <h1 className="font-headline text-xl font-semibold text-dark-on-surface tracking-tight leading-snug">
            {dateText}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
          <div className="flex items-baseline gap-1">
            <span className="font-display text-4xl sm:text-5xl leading-none tracking-tight font-bold text-dark-on-surface tabular-nums">
              {hh}:{mm}
            </span>
            <span className="font-mono text-xl sm:text-2xl text-dark-primary tabular-nums">
              :{ss}
            </span>
            <span className="font-mono text-[11px] uppercase text-dark-outline ml-1">
              UTC+7
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={
              authMode === "owner"
                ? "Cài đặt — Chế độ Chủ sở hữu (Ctrl + ,)"
                : "Cài đặt — Chế độ Thử (Ctrl + ,)"
            }
            aria-label="Mở cài đặt"
            className="group relative w-8 h-8 rounded btn-icon flex items-center justify-center"
          >
            <Settings className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" />
            {authMode === "owner" && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-success" />
            )}
          </button>
        </div>
      </div>

      {/* Dual Progress Bars */}
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-dark-outline">
              NĂM {displayYear}
            </span>
            <span className="font-mono text-[11px] text-success tabular-nums">
              {yearPct}%
            </span>
          </div>
          <div className="relative w-full h-1.5 rounded-full bg-dark-surface-container-highest p-px">
            <div
              className="h-full rounded-full bg-gradient-to-r from-dark-primary to-success relative flex items-center justify-end"
              style={{ width: `${yearPct}%` }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-dark-on-surface shadow-[0_0_6px_rgba(34,197,94,0.9)]" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-dark-outline">
              NGÀY
            </span>
            <span className="font-mono text-[11px] text-dark-tertiary tabular-nums">
              {dayPct}% NGÀY
            </span>
          </div>
          <div className="relative w-full h-1.5 rounded-full bg-dark-surface-container-highest p-px">
            <div
              className="h-full rounded-full bg-gradient-to-r from-dark-primary to-dark-tertiary relative flex items-center justify-end"
              style={{ width: `${dayPct}%` }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-dark-on-surface shadow-[0_0_6px_rgba(56,189,248,0.9)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Compact Hourly Weather Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-md bg-dark-surface-container border border-dark-outline-variant px-3 py-2">
        <div className="flex items-center gap-2 shrink-0">
          <WeatherIcon
            code={weather?.current.weatherCode ?? 2}
            className="w-4 h-4 shrink-0"
          />
          <div className="flex flex-col leading-none gap-0.5">
            <span className="font-mono text-xs font-medium text-dark-on-surface tabular-nums">
              {weather ? `${weather.current.temp}°C` : "--°C"} •{" "}
              {weather?.city ?? weatherConfig.city}
            </span>
            <span className="text-[10px] text-dark-outline">
              {weather
                ? `Ẩm ${weather.current.humidity}% • Gió ${weather.current.windSpeed} km/h`
                : "Đang tải thời tiết..."}
            </span>
          </div>
        </div>

        <div className="hidden sm:block w-px h-6 bg-dark-outline-variant shrink-0" />

        <div className="flex-1 grid grid-cols-6 gap-1 font-mono text-[10px] tabular-nums text-center leading-none">
          {(weather?.hourly ?? []).map((slot) => (
            <div
              key={slot.hourLabel}
              className="flex flex-col items-center gap-0.5"
            >
              <span className="text-dark-outline">{slot.hourLabel}</span>
              <WeatherIcon code={slot.weatherCode} className="w-3 h-3" />
              <span
                className={
                  slot.weatherCode >= 51
                    ? "text-dark-tertiary font-medium"
                    : "text-dark-on-surface"
                }
              >
                {slot.temp}°
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
