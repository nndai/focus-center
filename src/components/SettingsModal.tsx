"use client";

import React, { useEffect, useState } from "react";
import { Lock, Unlock, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";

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
    aiPublic,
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
  const [baseUrlInput, setBaseUrlInput] = useState(
    aiPublic?.baseUrl ?? "https://api.openai.com/v1"
  );
  const [modelInput, setModelInput] = useState(
    aiPublic?.model ?? "gpt-4o-mini"
  );
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  useEffect(() => {
    if (!settingsOpen) return;
    setNameInput(ownerName);
    setCityInput(weatherConfig.city);
    setLatInput(String(weatherConfig.lat));
    setLonInput(String(weatherConfig.lon));
    if (aiPublic) {
      setBaseUrlInput(aiPublic.baseUrl);
      setModelInput(aiPublic.model);
    }
    setApiKeyInput("");
    setAuthError(null);
    setSaveMsg(null);
  }, [settingsOpen, ownerName, weatherConfig, aiPublic]);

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
      ai: {
        baseUrl: baseUrlInput.trim(),
        model: modelInput.trim(),
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
      },
    });
    setSaveBusy(false);
    if (res.ok) {
      setApiKeyInput("");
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
            className="w-8 h-8 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary"
          >
            <X className="w-4 h-4" />
          </button>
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
              {authMode === "owner" ? "CHỦ SỞ HỮU (DB THẬT)" : "CHẾ ĐỘ THỬ (KHÁCH)"}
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-dark-primary text-dark-on-primary text-sm font-medium hover:bg-dark-secondary disabled:opacity-50"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-dark-surface-container-high border border-dark-outline-variant text-xs text-dark-on-surface hover:border-dark-primary"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Khóa lại</span>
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
                    className="px-2 py-0.5 rounded bg-dark-surface-container-high border border-dark-outline-variant text-[11px] text-dark-on-surface-variant hover:border-dark-primary"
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

            <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-3.5 flex flex-col gap-2.5">
              <span className="font-mono text-xs uppercase text-dark-outline">
                AI PROVIDER (CHUẨN OPENAI API)
              </span>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-dark-on-surface-variant">
                  Base URL
                </label>
                <input
                  type="url"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-dark-on-surface-variant">
                    Model
                  </label>
                  <input
                    type="text"
                    value={modelInput}
                    onChange={(e) => setModelInput(e.target.value)}
                    placeholder="gpt-4o-mini"
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-dark-on-surface-variant">
                    API Key
                  </label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      aiPublic?.hasApiKey
                        ? "Đã lưu (nhập để đổi)"
                        : "sk-..."
                    }
                    className="rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 font-mono text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-success">{saveMsg}</span>
              <button
                type="submit"
                disabled={saveBusy}
                className="px-4 py-1.5 rounded bg-dark-primary text-dark-on-primary text-sm font-medium hover:bg-dark-secondary disabled:opacity-50"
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
