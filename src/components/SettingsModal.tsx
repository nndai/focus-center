"use client";

import React, { useEffect, useRef, useState } from "react";
import { Languages, LogOut, Moon, RotateCcw, Sun, Unlock, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { useI18n } from "@/lib/i18n";
import { useScrollbarWidth } from "@/lib/use-scrollbar-width";
import {
  ACCENT_PRESETS,
  applyThemeToDom,
  loadThemePrefs,
  normalizeHex,
  saveThemePrefs,
  type ThemeMode,
  type ThemePrefs,
} from "@/lib/theme";

const CITY_PRESETS = [
  { city: "TP.HCM", lat: 10.8231, lon: 106.6297 },
  { city: "Hà Nội", lat: 21.0285, lon: 105.8542 },
  { city: "Đà Nẵng", lat: 16.0544, lon: 108.2022 },
];

/**
 * Settings modal for owner authentication, profile name, weather location, Pomodoro durations, and AI config.
 */
export function SettingsModal() {
  const { locale, setLocale, t } = useI18n();
  const {
    settingsOpen,
    setSettingsOpen,
    authMode,
    ownerName,
    appRelease,
    weatherConfig,
    dayResetHour,
    updateDayResetHour,
    unlockOwner,
    lockToGuest,
    saveOwnerSettings,
  } = useFocus();

  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [nameInput, setNameInput] = useState(ownerName);
  const [cityInput, setCityInput] = useState(weatherConfig.city);
  const [latInput, setLatInput] = useState(String(weatherConfig.lat));
  const [lonInput, setLonInput] = useState(String(weatherConfig.lon));
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");
  const [themeAccent, setThemeAccent] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollbarWidth = useScrollbarWidth(scrollRef, settingsOpen);

  useEffect(() => {
    const prefs = loadThemePrefs();
    setThemeMode(prefs.mode);
    setThemeAccent(prefs.accent);
  }, []);

  function updateTheme(next: ThemePrefs) {
    setThemeMode(next.mode);
    setThemeAccent(next.accent);
    saveThemePrefs(next);
    applyThemeToDom(next);
  }

  useEffect(() => {
    if (!settingsOpen) {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      return;
    }
    setNameInput(ownerName);
    setCityInput(weatherConfig.city);
    setLatInput(String(weatherConfig.lat));
    setLonInput(String(weatherConfig.lon));
    setAuthError(null);
    setSaveStatus("idle");
    setSaveError(null);
    // Sync inputs only when modal opens or auth mode changes, never mid-typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen, authMode]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) return;
    setAuthBusy(true);
    setAuthError(null);
    const res = await unlockOwner(password);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthError(res.error ?? "Mật khẩu không đúng.");
    } else {
      setPassword("");
    }
  }

  function scheduleAutoSave(
    next: { name: string; city: string; lat: string; lon: string },
    delayMs = 600
  ) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const trimmedName = next.name.trim();
    const trimmedCity = next.city.trim();
    const lat = Number(next.lat);
    const lon = Number(next.lon);
    if (
      !trimmedName ||
      !trimmedCity ||
      !next.lat.trim() ||
      !next.lon.trim() ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lon) ||
      lon < -180 ||
      lon > 180
    ) {
      return;
    }
    setSaveStatus("saving");
    setSaveError(null);
    saveTimerRef.current = setTimeout(async () => {
      const res = await saveOwnerSettings({
        ownerName: trimmedName,
        weather: { city: trimmedCity, lat, lon },
      });
      if (res.ok) {
        setSaveStatus("saved");
      } else {
        setSaveStatus("error");
        setSaveError(res.error ?? t.settings.saveError);
      }
    }, delayMs);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-dark-surface-container-low border border-dark-outline-variant shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <header className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-dark-outline-variant/70 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-headline text-base sm:text-lg font-semibold text-dark-on-surface leading-tight">
              {t.settings.title}
            </h2>
            <p className="text-[11px] text-dark-outline mt-0.5">
              {t.settings.shortcutHint}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label={t.settings.closeAria}
            className="w-8 h-8 rounded-md btn-icon flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div
          ref={scrollRef}
          style={
            scrollbarWidth > 0
              ? { paddingRight: `calc(var(--settings-pr) - ${scrollbarWidth}px)` }
              : undefined
          }
          className="flex-1 min-h-0 overflow-y-auto custom-scroll px-4 sm:px-5 [--settings-pr:1rem] sm:[--settings-pr:1.25rem] py-4 flex flex-col gap-3.5"
        >
            {/* Theme, Language & Accent Color Card */}
            <div className="rounded-lg bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase text-dark-outline">
                  {t.settings.appearanceTitle}
                </span>
                <span className="font-mono text-[11px] text-dark-outline">
                  {themeMode === "light" ? t.settings.lightMode : t.settings.darkMode}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateTheme({ mode: "dark", accent: themeAccent })}
                  className={`flex items-center justify-center gap-2 rounded py-2 px-3 text-xs font-medium border transition-colors ${themeMode === "dark"
                    ? "bg-dark-primary text-dark-on-primary border-dark-primary"
                    : "bg-dark-surface-container-lowest text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary"
                    }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t.settings.darkMode}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateTheme({ mode: "light", accent: themeAccent })}
                  className={`flex items-center justify-center gap-2 rounded py-2 px-3 text-xs font-medium border transition-colors ${themeMode === "light"
                    ? "bg-dark-primary text-dark-on-primary border-dark-primary"
                    : "bg-dark-surface-container-lowest text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary"
                    }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t.settings.lightMode}</span>
                </button>
              </div>

              {/* Language Toggle */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-dark-outline">
                  <Languages className="w-3.5 h-3.5" />
                  <span>{t.settings.languageTitle}</span>
                </span>
                <div className="inline-flex rounded bg-dark-surface-container-lowest border border-dark-outline-variant p-0.5">
                  <button
                    type="button"
                    onClick={() => setLocale("en")}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${locale === "en"
                      ? "bg-dark-primary text-dark-on-primary"
                      : "text-dark-on-surface-variant hover:text-dark-on-surface"
                      }`}
                  >
                    {t.settings.languageEn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocale("vi")}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${locale === "vi"
                      ? "bg-dark-primary text-dark-on-primary"
                      : "text-dark-on-surface-variant hover:text-dark-on-surface"
                      }`}
                  >
                    {t.settings.languageVi}
                  </button>
                </div>
              </div>

              {/* Day Rollover Hour (for late-night coding) */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-dark-outline-variant/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase text-dark-outline">
                    {t.settings.dayResetTitle}
                  </span>
                  <span className="font-mono text-[11px] text-dark-primary">
                    {String(dayResetHour).padStart(2, "0")}:00
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => updateDayResetHour(h)}
                      className={`py-1 rounded font-mono text-[11px] border transition-colors ${dayResetHour === h
                        ? "bg-dark-primary text-dark-on-primary border-dark-primary font-semibold"
                        : "bg-dark-surface-container-lowest text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary"
                        }`}
                    >
                      {String(h).padStart(2, "0")}h
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-dark-outline">
                  {t.settings.dayResetHint(dayResetHour)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {ACCENT_PRESETS.map((preset) => {
                    const active =
                      themeAccent?.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.name}
                        aria-label={preset.name}
                        onClick={() =>
                          updateTheme({ mode: themeMode, accent: preset.hex })
                        }
                        style={{ backgroundColor: preset.hex }}
                        className={`w-6 h-6 rounded-full transition-transform ${active
                          ? "ring-2 ring-offset-2 ring-offset-dark-surface-container ring-dark-on-surface scale-110"
                          : "opacity-85 hover:opacity-100 hover:scale-105"
                          }`}
                      />
                    );
                  })}

                  <label
                    title={t.settings.customColorTitle}
                    className="inline-flex items-center gap-1.5 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2 py-1 text-[11px] font-mono text-dark-on-surface-variant hover:border-dark-primary cursor-pointer"
                  >
                    <input
                      type="color"
                      aria-label={t.settings.customColorAria}
                      value={
                        themeAccent ??
                        (themeMode === "light" ? "#2563EB" : "#4F8BFF")
                      }
                      onChange={(e) => {
                        const hex = normalizeHex(e.target.value);
                        if (hex) {
                          updateTheme({ mode: themeMode, accent: hex });
                        }
                      }}
                      className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                    />
                    <span>
                      {themeAccent ??
                        (themeMode === "light" ? "#2563EB" : "#4F8BFF")}
                    </span>
                  </label>
                </div>

                {themeAccent && (
                  <button
                    type="button"
                    onClick={() => updateTheme({ mode: themeMode, accent: null })}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded btn-secondary text-[11px]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.settings.resetDefault}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Access Mode Card */}
            <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase text-dark-outline">
                  {t.settings.sessionStatus}
                </span>
                <span
                  className={`font-mono text-xs px-2 py-0.5 rounded ${authMode === "owner"
                    ? "bg-success/15 text-success"
                    : "bg-dark-surface-container-high text-dark-on-surface-variant"
                    }`}
                >
                  {authMode === "owner" ? t.settings.ownerBadge : t.settings.guestBadge}
                </span>
              </div>

              {authMode === "guest" ? (
                <form onSubmit={handleUnlock} className="flex flex-col gap-2">
                  <p className="text-xs text-dark-on-surface-variant">
                    {t.settings.guestDescription}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.settings.passwordPlaceholder}
                      className="flex-1 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-3 py-1.5 text-sm text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded btn-primary text-sm disabled:opacity-50"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{authBusy ? t.settings.unlocking : t.settings.unlock}</span>
                    </button>
                  </div>
                  {authError && (
                    <p className="text-xs text-red-400">{authError}</p>
                  )}
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-dark-on-surface-variant">
                    {t.settings.ownerSyncedNote}
                  </p>
                  <button
                    type="button"
                    onClick={lockToGuest}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded btn-secondary text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t.settings.logout}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Owner Configuration */}
            {authMode === "owner" && (
              <div className="rounded-lg bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase text-dark-outline">
                    {t.settings.profileWeatherTitle}
                  </span>
                  {saveStatus !== "idle" && (
                    <span
                      className={`font-mono text-[10px] ${saveStatus === "error"
                        ? "text-red-400"
                        : saveStatus === "saved"
                          ? "text-success"
                          : "text-dark-outline"
                        }`}
                    >
                      {saveStatus === "saving"
                        ? t.settings.saving
                        : saveStatus === "saved"
                          ? t.settings.savedMsg
                          : (saveError ?? t.settings.saveError)}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-dark-on-surface-variant">
                    {t.settings.displayName}
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNameInput(val);
                      scheduleAutoSave({
                        name: val,
                        city: cityInput,
                        lat: latInput,
                        lon: lonInput,
                      });
                    }}
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {CITY_PRESETS.map((p) => (
                    <button
                      key={p.city}
                      type="button"
                      onClick={() => {
                        const lat = String(p.lat);
                        const lon = String(p.lon);
                        setCityInput(p.city);
                        setLatInput(lat);
                        setLonInput(lon);
                        scheduleAutoSave(
                          { name: nameInput, city: p.city, lat, lon },
                          0
                        );
                      }}
                      className="px-2.5 py-0.5 rounded btn-secondary text-[11px]"
                    >
                      {p.city}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={cityInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCityInput(val);
                      scheduleAutoSave({
                        name: nameInput,
                        city: val,
                        lat: latInput,
                        lon: lonInput,
                      });
                    }}
                    placeholder={t.settings.cityPlaceholder}
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={latInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLatInput(val);
                      scheduleAutoSave({
                        name: nameInput,
                        city: cityInput,
                        lat: val,
                        lon: lonInput,
                      });
                    }}
                    placeholder={t.settings.latPlaceholder}
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={lonInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLonInput(val);
                      scheduleAutoSave({
                        name: nameInput,
                        city: cityInput,
                        lat: latInput,
                        lon: val,
                      });
                    }}
                    placeholder={t.settings.lonPlaceholder}
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Fixed Version Footer */}
          <footer className="shrink-0 px-4 sm:px-5 py-1.5 border-t border-dark-outline-variant/70 bg-dark-surface-container/40 flex items-center gap-1.5 text-[11px] text-dark-outline">
            <span>{t.settings.versionLabel}:</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant/70 text-dark-on-surface-variant">
              {appRelease}
            </span>
          </footer>
        </div>
      </div>
      );
}
