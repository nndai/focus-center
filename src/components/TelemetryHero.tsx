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

export function TelemetryHero() {
  const { authMode, ownerName, weatherConfig, setSettingsOpen } = useFocus();

  const [now, setNow] = useState<Date>(() => new Date());
  const [weather, setWeather] = useState<WeatherData | null>(null);

  useEffect(() => {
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

  const parts = getVnTimeParts(now);
  const hh = String(parts.hour).padStart(2, "0");
  const mm = String(parts.minute).padStart(2, "0");
  const ss = String(parts.second).padStart(2, "0");
  const greeting = getGreetingByHour(parts.hour);
  const weekNum = getIsoWeekNumber(now);
  const dateText = formatVietnameseDate(now);
  const yearPct = getYearProgress(now);
  const dayPct = getDayProgress(now);

  const GreetingIcon =
    greeting.icon === "sunrise"
      ? Sunrise
      : greeting.icon === "sun"
      ? Sun
      : greeting.icon === "sunset"
      ? Sunset
      : Moon;

  return (
    <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
          <h1 className="font-headline text-2xl font-semibold text-dark-on-surface tracking-tight">
            {dateText}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
          <div className="flex items-baseline gap-1">
            <span className="font-display text-3xl sm:text-4xl font-bold text-dark-on-surface tabular-nums">
              {hh}:{mm}
            </span>
            <span className="font-mono text-lg text-dark-primary tabular-nums">
              :{ss}
            </span>
            <span className="font-mono text-[11px] uppercase text-dark-outline ml-1">
              UTC+7
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Cài đặt & Mở khóa (Ctrl + ,)"
            aria-label="Mở cài đặt"
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary transition-colors"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                authMode === "owner" ? "bg-success" : "bg-dark-outline"
              }`}
            />
            <span className="font-mono text-[10px] uppercase">
              {authMode === "owner" ? "OWNER" : "THỬ"}
            </span>
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dual Progress Bars */}
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-dark-outline">
              NĂM {parts.year}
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
              <span className="w-1.5 h-1.5 rounded-full bg-dark-on-surface shadow-[0_0_5px_rgba(115,218,202,0.9)]" />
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
              <span className="w-1.5 h-1.5 rounded-full bg-dark-on-surface shadow-[0_0_5px_rgba(125,207,255,0.9)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Hourly Weather Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded bg-dark-surface-container border border-dark-outline-variant px-3 py-2">
        <div className="flex items-center gap-2.5 shrink-0">
          <WeatherIcon
            code={weather?.current.weatherCode ?? 2}
            className="w-5 h-5"
          />
          <div className="flex flex-col">
            <span className="font-mono text-sm text-dark-on-surface tabular-nums leading-tight">
              {weather ? `${weather.current.temp}°C` : "--°C"} •{" "}
              {weather?.city ?? weatherConfig.city}
            </span>
            <span className="text-[11px] text-dark-outline leading-tight">
              {weather
                ? `Ẩm ${weather.current.humidity}% • Gió ${weather.current.windSpeed} km/h`
                : "Đang tải thời tiết..."}
            </span>
          </div>
        </div>

        <div className="hidden sm:block w-px h-8 bg-dark-outline-variant shrink-0" />

        <div className="flex-1 grid grid-cols-6 gap-1 font-mono text-[11px] tabular-nums text-center">
          {(weather?.hourly ?? []).map((slot) => (
            <div
              key={slot.hourLabel}
              className="flex flex-col items-center gap-0.5"
            >
              <span className="text-dark-outline">{slot.hourLabel}</span>
              <WeatherIcon code={slot.weatherCode} className="w-3.5 h-3.5" />
              <span className="text-dark-on-surface">{slot.temp}°</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
