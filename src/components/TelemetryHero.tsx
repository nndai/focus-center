"use client";

import React, { useEffect, useRef, useState } from "react";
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
  formatDisplayDate,
  getDayProgress,
  getGreetingByHour,
  getIsoWeekNumber,
  getVnTimeParts,
  getYearProgress,
} from "@/lib/date";
import { useI18n } from "@/lib/i18n";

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
  const {
    ready,
    authMode,
    ownerName,
    weatherConfig,
    bootstrapWeather,
    setSettingsOpen,
  } = useFocus();
  const { locale, t } = useI18n();

  const [now, setNow] = useState<Date | null>(null);
  const [barsReady, setBarsReady] = useState(false);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const consumedBootstrapWeatherRef = useRef<typeof bootstrapWeather>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const barTimer = window.setTimeout(() => setBarsReady(true), 420);
    return () => window.clearTimeout(barTimer);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let active = true;

    if (
      bootstrapWeather &&
      consumedBootstrapWeatherRef.current !== bootstrapWeather
    ) {
      consumedBootstrapWeatherRef.current = bootstrapWeather;
      if (bootstrapWeather.data) {
        setWeather(bootstrapWeather.data);
      }
      if (!bootstrapWeather.stale && bootstrapWeather.data) {
        return;
      }
    }

    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setWeather(d);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [ready, bootstrapWeather, weatherConfig.city, weatherConfig.lat, weatherConfig.lon]);

  const parts = now ? getVnTimeParts(now) : null;
  const hh = parts ? String(parts.hour).padStart(2, "0") : "--";
  const mm = parts ? String(parts.minute).padStart(2, "0") : "--";
  const ss = parts ? String(parts.second).padStart(2, "0") : "--";
  const greeting = parts
    ? getGreetingByHour(parts.hour, locale)
    : { text: t.hero.defaultGreeting, icon: "sun" as const };
  const weekNum = now ? getIsoWeekNumber(now) : "--";
  const dateText = now ? formatDisplayDate(now, locale) : t.hero.loadingDate;
  const yearPct = now ? getYearProgress(now) : 0;
  const dayPct = now ? getDayProgress(now) : 0;
  const displayYear = parts ? parts.year : 2026;
  const displayOwnerName = authMode === "owner" ? ownerName : t.common.guest;

  const GreetingIcon =
    greeting.icon === "sunrise"
      ? Sunrise
      : greeting.icon === "sun"
        ? Sun
        : greeting.icon === "sunset"
          ? Sunset
          : Moon;

  return (
    <section className="relative md:col-span-2 bento-card rounded-lg border border-dark-outline-variant p-4 flex flex-col gap-2.5">
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        title={
          authMode === "owner"
            ? t.hero.settingsOwnerTitle
            : t.hero.settingsGuestTitle
        }
        aria-label={t.hero.openSettingsAria}
        className="group absolute top-2.5 right-2.5 w-7 h-7 rounded-md flex items-center justify-center text-dark-outline hover:text-dark-primary hover:bg-dark-surface-container/80 transition-colors"
      >
        <Settings className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" />
        {authMode === "owner" && (
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-success" />
        )}
      </button>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pr-7">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <GreetingIcon className="w-3.5 h-3.5 text-dark-primary shrink-0" />
            <span className="text-xs text-dark-on-surface-variant">
              {greeting.text}, {displayOwnerName}
            </span>
            <span className="font-mono text-[11px] text-dark-outline">
              • {t.hero.weekLabel} {weekNum}
            </span>
          </div>
          <h1 className="font-headline text-xl font-semibold text-dark-on-surface tracking-tight leading-snug">
            {dateText}
          </h1>
        </div>

        <div className="flex items-baseline gap-1 shrink-0 self-start sm:self-center">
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
      </div>

      {/* Dual Progress Bars */}
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-dark-outline">
              {t.hero.yearLabel} {displayYear}
            </span>
            <span className="font-mono text-[11px] text-success tabular-nums">
              {yearPct}%
            </span>
          </div>
          <div className="relative w-full h-1.5 rounded-full bg-dark-surface-container-highest p-px">
            <div
              className="h-full rounded-full bg-gradient-to-r from-dark-primary to-success relative flex items-center justify-end transition-[width] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${barsReady ? yearPct : 0}%` }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-700 dark:bg-white shadow-[0_0_6px_rgba(22,163,74,0.65)] dark:shadow-[0_0_6px_rgba(34,197,94,0.9)]" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-dark-outline">
              {t.hero.dayLabel}
            </span>
            <span className="font-mono text-[11px] text-dark-tertiary tabular-nums">
              {dayPct}% {t.hero.daySuffix}
            </span>
          </div>
          <div className="relative w-full h-1.5 rounded-full bg-dark-surface-container-highest p-px">
            <div
              className="h-full rounded-full bg-gradient-to-r from-dark-primary to-dark-tertiary relative flex items-center justify-end transition-[width] duration-1000 delay-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${barsReady ? dayPct : 0}%` }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-sky-700 dark:bg-white shadow-[0_0_6px_rgba(2,132,199,0.65)] dark:shadow-[0_0_6px_rgba(56,189,248,0.9)]" />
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
                ? `${t.hero.humidityLabel} ${weather.current.humidity}% • ${t.hero.windLabel} ${weather.current.windSpeed} km/h`
                : t.hero.loadingWeather}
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
