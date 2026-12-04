"use client";

import React, { useEffect, useState } from "react";
import { LogOut, Moon, RotateCcw, Sun, Unlock, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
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
  const {
    settingsOpen,
    setSettingsOpen,
    authMode,
    ownerName,
    weatherConfig,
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
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");
  const [themeAccent, setThemeAccent] = useState<string | null>(null);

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
    if (!settingsOpen) return;
    setNameInput(ownerName);
    setCityInput(weatherConfig.city);
    setLatInput(String(weatherConfig.lat));
    setLonInput(String(weatherConfig.lon));
    setAuthError(null);
    setSaveMsg(null);
  }, [settingsOpen, ownerName, weatherConfig]);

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

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaveBusy(true);
    setSaveMsg(null);
    const res = await saveOwnerSettings({
      ownerName: nameInput.trim() || "Ngọc Đại",
      weather: {
        city: cityInput.trim() || "TP.HCM",
        lat: Number(latInput) || 10.8231,
        lon: Number(lonInput) || 106.6297,
      },
    });
    setSaveBusy(false);
    if (res.ok) {
      setSaveMsg("Đã lưu cài đặt thành công.");
    } else {
      setSaveMsg(res.error ?? "Lỗi khi lưu cài đặt.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto custom-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">
              Cài đặt &amp; Quyền truy cập
            </h2>
            <p className="text-xs text-dark-outline">
              Phím tắt mở nhanh: Ctrl + ,
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Đóng cài đặt"
            className="w-8 h-8 rounded btn-icon flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Theme & Accent Color Card */}
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase text-dark-outline">
              GIAO DIỆN &amp; MÀU SẮC
            </span>
            <span className="font-mono text-[11px] text-dark-outline">
              {themeMode === "light" ? "Sáng" : "Tối"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateTheme({ mode: "dark", accent: themeAccent })}
              className={`flex items-center justify-center gap-2 rounded py-2 px-3 text-xs font-medium border transition-colors ${
                themeMode === "dark"
                  ? "bg-dark-primary text-dark-on-primary border-dark-primary"
                  : "bg-dark-surface-container-lowest text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary"
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Chế độ Tối</span>
            </button>
            <button
              type="button"
              onClick={() => updateTheme({ mode: "light", accent: themeAccent })}
              className={`flex items-center justify-center gap-2 rounded py-2 px-3 text-xs font-medium border transition-colors ${
                themeMode === "light"
                  ? "bg-dark-primary text-dark-on-primary border-dark-primary"
                  : "bg-dark-surface-container-lowest text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary"
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Chế độ Sáng</span>
            </button>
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
                    aria-label={`Chọn màu ${preset.name}`}
                    onClick={() =>
                      updateTheme({ mode: themeMode, accent: preset.hex })
                    }
                    style={{ backgroundColor: preset.hex }}
                    className={`w-6 h-6 rounded-full transition-transform ${
                      active
                        ? "ring-2 ring-offset-2 ring-offset-dark-surface-container ring-dark-on-surface scale-110"
                        : "opacity-85 hover:opacity-100 hover:scale-105"
                    }`}
                  />
                );
              })}

              <label
                title="Chọn màu tùy chỉnh"
                className="inline-flex items-center gap-1.5 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2 py-1 text-[11px] font-mono text-dark-on-surface-variant hover:border-dark-primary cursor-pointer"
              >
                <input
                  type="color"
                  aria-label="Màu chủ đạo tùy chỉnh"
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
                <span>Mặc định</span>
              </button>
            )}
          </div>
        </div>

        {/* Access Mode Card */}
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase text-dark-outline">
              TRẠNG THÁI PHIÊN
            </span>
            <span
              className={`font-mono text-xs px-2 py-0.5 rounded ${
                authMode === "owner"
                  ? "bg-success/15 text-success"
                  : "bg-dark-surface-container-high text-dark-on-surface-variant"
              }`}
            >
              {authMode === "owner" ? "CHỦ SỞ HỮU" : "CHẾ ĐỘ KHÁCH"}
            </span>
          </div>

          {authMode === "guest" ? (
            <form onSubmit={handleUnlock} className="flex flex-col gap-2">
              <p className="text-xs text-dark-on-surface-variant">
                Khách chỉ thấy dữ liệu mẫu trên trình duyệt. Nhập mật khẩu để mở
                khóa dữ liệu cá nhân và trợ lý AI kết nối DB.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu Owner..."
                  className="flex-1 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-3 py-1.5 text-sm text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded btn-primary text-sm disabled:opacity-50"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{authBusy ? "Đang mở..." : "Mở khóa"}</span>
                </button>
              </div>
              {authError && (
                <p className="text-xs text-red-400">{authError}</p>
              )}
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-dark-on-surface-variant">
                Đang đồng bộ trực tiếp với SQLite DB cá nhân.
              </p>
              <button
                type="button"
                onClick={lockToGuest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded btn-secondary text-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>

        {/* Owner Configuration */}
        {authMode === "owner" && (
          <form onSubmit={handleSaveSettings} className="flex flex-col gap-3">
            <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-3">
              <span className="font-mono text-xs uppercase text-dark-outline">
                CÁ NHÂN &amp; THỜI TIẾT
              </span>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-dark-on-surface-variant">
                  Tên hiển thị
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {CITY_PRESETS.map((p) => (
                  <button
                    key={p.city}
                    type="button"
                    onClick={() => {
                      setCityInput(p.city);
                      setLatInput(String(p.lat));
                      setLonInput(String(p.lon));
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
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder="Thành phố"
                  className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="Vĩ độ"
                  className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={lonInput}
                  onChange={(e) => setLonInput(e.target.value)}
                  placeholder="Kinh độ"
                  className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-success">{saveMsg}</span>
              <button
                type="submit"
                disabled={saveBusy}
                className="px-4 py-1.5 rounded btn-primary text-sm disabled:opacity-50"
              >
                {saveBusy ? "Đang lưu..." : "Lưu cài đặt"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
