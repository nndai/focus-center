"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  addDays,
  getMonthRange,
  getTodayDateStr,
  getWeekRange,
} from "@/lib/date";
import {
  loadGuestStore,
  saveGuestStore,
  type GuestStoreData,
} from "@/lib/guest-store";
import type {
  FocusSession,
  Task,
  YoutubeTrack,
} from "@/lib/types";

export interface WeatherConfigState {
  city: string;
  lat: number;
  lon: number;
}

export interface PomodoroConfigState {
  focusMinutes: number;
  breakMinutes: number;
}

export interface YoutubePlayCommand {
  trackId?: string;
  videoId: string;
  title: string;
  autoplay: boolean;
  nonce: number;
}

interface FocusContextValue {
  ready: boolean;
  authMode: "owner" | "guest";
  ownerName: string;
  aiConfigured: boolean;
  appRelease: string;
  weatherConfig: WeatherConfigState;
  pomodoroConfig: PomodoroConfigState;
  dayResetHour: number;
  updateDayResetHour: (hour: number) => Promise<void>;
  todayDate: string;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  calendarMonth: { year: number; month: number };
  setCalendarMonth: (year: number, month: number) => void;
  tasksForSelectedDate: Task[];
  weekTasksByDate: Record<string, Task[]>;
  monthTasksByDate: Record<string, Task[]>;
  yesterdayUnfinished: Task[];
  todayFocusCount: number;
  youtubeTracks: YoutubeTrack[];
  guestSessions: FocusSession[];
  guestAllTasks: Task[];
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  reviewOpen: boolean;
  setReviewOpen: (open: boolean) => void;
  pendingAiPrompt: string | null;
  clearPendingAiPrompt: () => void;
  triggerAiPrompt: (prompt: string) => void;
  noteRefreshTick: number;
  bumpNoteRefresh: () => void;
  activeYoutubeCommand: YoutubePlayCommand | null;
  triggerYoutubePlay: (cmd: Omit<YoutubePlayCommand, "nonce">) => void;
  refreshAll: () => Promise<void>;
  refreshTasks: () => Promise<void>;
  refreshYoutube: () => Promise<void>;
  unlockOwner: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lockToGuest: () => Promise<void>;
  saveOwnerSettings: (patch: {
    ownerName?: string;
    weather?: WeatherConfigState;
    pomodoro?: PomodoroConfigState;
  }) => Promise<{ ok: boolean; error?: string }>;
  createTask: (input: {
    title: string;
    task_date?: string;
    scheduled_time?: string | null;
  }) => Promise<void>;
  toggleTask: (task: Task) => Promise<void>;
  updateTask: (
    id: string,
    patch: {
      title?: string;
      task_date?: string;
      scheduled_time?: string | null;
    }
  ) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  carryTaskToToday: (id: string) => Promise<void>;
  carryAllYesterday: () => Promise<void>;
  updatePomodoroDurations: (
    focusMinutes: number,
    breakMinutes: number
  ) => Promise<void>;
  recordFocusCompletion: (
    mode: "focus" | "break",
    durationSec: number,
    startedAt: string
  ) => Promise<void>;
  addYoutubeTrack: (
    url: string,
    title?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteYoutubeTrack: (id: string) => Promise<void>;
}

const FocusContext = createContext<FocusContextValue | null>(null);

function groupTasksByDate(list: Task[]): Record<string, Task[]> {
  const map: Record<string, Task[]> = {};
  for (const t of list) {
    if (!map[t.task_date]) map[t.task_date] = [];
    map[t.task_date].push(t);
  }
  return map;
}

/**
 * Central React context provider managing owner/guest state, tasks, Pomodoro, YouTube, and modals.
 */
export function FocusProvider({ children }: { children: React.ReactNode }) {
  const [dayResetHour, setDayResetHour] = useState(0);
  const todayDate = getTodayDateStr(new Date(), dayResetHour);
  const [todayY, todayM] = todayDate.split("-").map(Number);

  const [ready, setReady] = useState(false);
  const [authMode, setAuthMode] = useState<"owner" | "guest">("guest");
  const [ownerName, setOwnerName] = useState("Khách");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [appRelease, setAppRelease] = useState("dev");
  const [weatherConfig, setWeatherConfig] = useState<WeatherConfigState>({
    city: "TP.HCM",
    lat: 10.8231,
    lon: 106.6297,
  });
  const [pomodoroConfig, setPomodoroConfig] = useState<PomodoroConfigState>({
    focusMinutes: 25,
    breakMinutes: 5,
  });

  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [calendarMonth, setCalendarMonthState] = useState({
    year: todayY,
    month: todayM,
  });

  const [ownerSelectedTasks, setOwnerSelectedTasks] = useState<Task[]>([]);
  const [ownerWeekTasks, setOwnerWeekTasks] = useState<Task[]>([]);
  const [ownerMonthTasks, setOwnerMonthTasks] = useState<Task[]>([]);
  const [ownerYesterdayUnfinished, setOwnerYesterdayUnfinished] = useState<
    Task[]
  >([]);
  const [ownerTodayFocusCount, setOwnerTodayFocusCount] = useState(0);
  const [ownerYoutubeTracks, setOwnerYoutubeTracks] = useState<YoutubeTrack[]>(
    []
  );

  const [guestData, setGuestData] = useState<GuestStoreData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [noteRefreshTick, setNoteRefreshTick] = useState(0);
  const [activeYoutubeCommand, setActiveYoutubeCommand] =
    useState<YoutubePlayCommand | null>(null);

  const triggerYoutubePlay = useCallback(
    (cmd: Omit<YoutubePlayCommand, "nonce">) => {
      setActiveYoutubeCommand({ ...cmd, nonce: Date.now() });
    },
    []
  );

  const setCalendarMonth = useCallback((year: number, month: number) => {
    setCalendarMonthState({ year, month });
  }, []);

  const refreshOwnerTasks = useCallback(
    async (selDate: string, calM: { year: number; month: number }) => {
      const weekDays = getWeekRange(todayDate);
      const { from: mFrom, to: mTo } = getMonthRange(calM.year, calM.month);

      const [selRes, weekRes, monthRes] = await Promise.all([
        fetch(`/api/tasks?date=${encodeURIComponent(selDate)}`),
        fetch(`/api/tasks?from=${weekDays[0]}&to=${weekDays[6]}`),
        fetch(`/api/tasks?from=${mFrom}&to=${mTo}`),
      ]);

      if (selRes.ok) {
        const d = await selRes.json();
        setOwnerSelectedTasks(d.tasks ?? []);
        if (selDate === todayDate) {
          setOwnerYesterdayUnfinished(d.yesterdayUnfinished ?? []);
        }
      }
      if (weekRes.ok) {
        const d = await weekRes.json();
        setOwnerWeekTasks(d.tasks ?? []);
      }
      if (monthRes.ok) {
        const d = await monthRes.json();
        setOwnerMonthTasks(d.tasks ?? []);
      }
    },
    [todayDate]
  );

  const applyDayResetHour = useCallback(
    (nextHourRaw: number) => {
      const clamped = Math.max(0, Math.min(6, Math.floor(nextHourRaw)));
      setDayResetHour((prevHour) => {
        const prevToday = getTodayDateStr(new Date(), prevHour);
        const nextToday = getTodayDateStr(new Date(), clamped);
        if (prevToday !== nextToday) {
          setSelectedDate((sel) => (sel === prevToday ? nextToday : sel));
        }
        return clamped;
      });
    },
    []
  );

  const updateDayResetHour = useCallback(
    async (hour: number) => {
      const clamped = Math.max(0, Math.min(6, Math.floor(hour)));
      applyDayResetHour(clamped);
      if (authMode === "owner") {
        await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dayResetHour: clamped }),
        });
      } else {
        const store = loadGuestStore();
        store.dayResetHour = clamped;
        saveGuestStore(store);
        setGuestData({ ...store });
      }
    },
    [applyDayResetHour, authMode]
  );

  const refreshAll = useCallback(async () => {
    try {
      const settingsRes = await fetch("/api/settings");
      if (!settingsRes.ok) return;
      const s = await settingsRes.json();
      setAuthMode(s.mode);
      setOwnerName(s.ownerName);
      setWeatherConfig(s.weather);
      setAiConfigured(Boolean(s.aiConfigured));
      if (typeof s.appRelease === "string" && s.appRelease) {
        setAppRelease(s.appRelease);
      }

      if (s.mode === "owner") {
        setPomodoroConfig(s.pomodoro);
        applyDayResetHour(typeof s.dayResetHour === "number" ? s.dayResetHour : 0);
        const [, pomoRes, ytRes] = await Promise.all([
          refreshOwnerTasks(selectedDate, calendarMonth),
          fetch("/api/pomodoro"),
          fetch("/api/youtube"),
        ]);
        if (pomoRes.ok) {
          const pd = await pomoRes.json();
          setOwnerTodayFocusCount(pd.todayFocusCount ?? 0);
        }
        if (ytRes.ok) {
          const yd = await ytRes.json();
          setOwnerYoutubeTracks(yd.tracks ?? []);
        }
      } else {
        const g = loadGuestStore();
        setGuestData(g);
        setPomodoroConfig(g.pomodoro);
        applyDayResetHour(typeof g.dayResetHour === "number" ? g.dayResetHour : 0);
      }
    } finally {
      setReady(true);
    }
  }, [applyDayResetHour, calendarMonth, refreshOwnerTasks, selectedDate]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!ready || authMode !== "owner") return;
    refreshOwnerTasks(selectedDate, calendarMonth);
  }, [ready, authMode, selectedDate, calendarMonth, refreshOwnerTasks]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const updateGuest = useCallback(
    (updater: (prev: GuestStoreData) => GuestStoreData) => {
      setGuestData((prev) => {
        const base = prev ?? loadGuestStore();
        const next = updater(base);
        saveGuestStore(next);
        return next;
      });
    },
    []
  );

  const refreshTasks = useCallback(async () => {
    if (authMode === "owner") {
      await refreshOwnerTasks(selectedDate, calendarMonth);
    } else {
      setGuestData(loadGuestStore());
    }
  }, [authMode, calendarMonth, refreshOwnerTasks, selectedDate]);

  const refreshYoutube = useCallback(async () => {
    if (authMode === "owner") {
      const res = await fetch("/api/youtube");
      if (res.ok) {
        const d = await res.json();
        setOwnerYoutubeTracks(d.tracks ?? []);
      }
    } else {
      setGuestData(loadGuestStore());
    }
  }, [authMode]);

  const unlockOwner = useCallback(
    async (password: string) => {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || "Đăng nhập thất bại." };
      }
      await refreshAll();
      setNoteRefreshTick((t) => t + 1);
      return { ok: true };
    },
    [refreshAll]
  );

  const lockToGuest = useCallback(async () => {
    await fetch("/api/auth", { method: "DELETE" });
    setOwnerSelectedTasks([]);
    setOwnerWeekTasks([]);
    setOwnerMonthTasks([]);
    setOwnerYesterdayUnfinished([]);
    await refreshAll();
    setNoteRefreshTick((t) => t + 1);
  }, [refreshAll]);

  const saveOwnerSettings = useCallback(
    async (patch: {
      ownerName?: string;
      weather?: WeatherConfigState;
      pomodoro?: PomodoroConfigState;
    }) => {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await res.json();
      if (!res.ok) {
        return { ok: false, error: d.error || "Không thể lưu cài đặt." };
      }
      setOwnerName(d.ownerName);
      setWeatherConfig(d.weather);
      setPomodoroConfig(d.pomodoro);
      setAiConfigured(Boolean(d.aiConfigured));
      return { ok: true };
    },
    []
  );

  const createTask = useCallback(
    async (input: {
      title: string;
      task_date?: string;
      scheduled_time?: string | null;
    }) => {
      const targetDate = input.task_date || selectedDate;
      if (authMode === "owner") {
        await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: input.title,
            task_date: targetDate,
            scheduled_time: input.scheduled_time ?? null,
          }),
        });
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        const now = new Date().toISOString();
        const newTask: Task = {
          id: `guest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: input.title.trim(),
          task_date: targetDate,
          scheduled_time: input.scheduled_time ?? null,
          status: "todo",
          reward_claimed: 0,
          carried_from_id: null,
          sort_order: 99,
          is_deleted: 0,
          created_at: now,
          completed_at: null,
        };
        updateGuest((prev) => ({ ...prev, tasks: [...prev.tasks, newTask] }));
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, updateGuest]
  );

  const toggleTask = useCallback(
    async (task: Task) => {
      const nextStatus = task.status === "done" ? "todo" : "done";
      if (authMode === "owner") {
        await fetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        const now = new Date().toISOString();
        updateGuest((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  status: nextStatus as "todo" | "done",
                  completed_at: nextStatus === "done" ? now : null,
                }
              : t
          ),
        }));
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, updateGuest]
  );

  const updateTask = useCallback(
    async (
      id: string,
      patch: {
        title?: string;
        task_date?: string;
        scheduled_time?: string | null;
      }
    ) => {
      if (authMode === "owner") {
        await fetch(`/api/tasks/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        updateGuest((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }));
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, updateGuest]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      if (authMode === "owner") {
        await fetch(`/api/tasks/${id}`, { method: "DELETE" });
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        updateGuest((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== id),
        }));
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, updateGuest]
  );

  const carryTaskToToday = useCallback(
    async (id: string) => {
      if (authMode === "owner") {
        await fetch(`/api/tasks/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "carry_to_today" }),
        });
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        const now = new Date().toISOString();
        updateGuest((prev) => {
          const src = prev.tasks.find((t) => t.id === id);
          if (!src) return prev;
          const carried: Task = {
            ...src,
            id: `guest-carry-${Date.now()}`,
            task_date: todayDate,
            status: "todo",
            reward_claimed: 0,
            carried_from_id: src.id,
            created_at: now,
            completed_at: null,
          };
          return { ...prev, tasks: [...prev.tasks, carried] };
        });
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, todayDate, updateGuest]
  );

  const carryAllYesterday = useCallback(async () => {
    const yesterdayList =
      authMode === "owner"
        ? ownerYesterdayUnfinished
        : (guestData?.tasks ?? []).filter(
            (t) =>
              t.task_date === addDays(todayDate, -1) &&
              t.status === "todo" &&
              !(guestData?.tasks ?? []).some((c) => c.carried_from_id === t.id)
          );

    for (const item of yesterdayList) {
      await carryTaskToToday(item.id);
    }
  }, [authMode, carryTaskToToday, guestData?.tasks, ownerYesterdayUnfinished, todayDate]);

  const updatePomodoroDurations = useCallback(
    async (focusMinutes: number, breakMinutes: number) => {
      const next = {
        focusMinutes: Math.max(1, Math.min(120, Math.round(focusMinutes))),
        breakMinutes: Math.max(1, Math.min(60, Math.round(breakMinutes))),
      };
      setPomodoroConfig(next);
      if (authMode === "owner") {
        await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pomodoro: next }),
        });
      } else {
        updateGuest((prev) => ({ ...prev, pomodoro: next }));
      }
    },
    [authMode, updateGuest]
  );

  const recordFocusCompletion = useCallback(
    async (mode: "focus" | "break", durationSec: number, startedAt: string) => {
      const endedAt = new Date().toISOString();
      if (authMode === "owner") {
        const res = await fetch("/api/pomodoro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            duration_sec: durationSec,
            started_at: startedAt,
            ended_at: endedAt,
            completed: true,
          }),
        });
        if (res.ok) {
          const d = await res.json();
          setOwnerTodayFocusCount(d.todayFocusCount ?? 0);
        }
      } else {
        updateGuest((prev) => {
          const session: FocusSession = {
            id: `guest-fs-${Date.now()}`,
            session_date: todayDate,
            mode,
            duration_sec: durationSec,
            completed: 1,
            started_at: startedAt,
            ended_at: endedAt,
          };
          return {
            ...prev,
            focusSessions: [...prev.focusSessions, session],
          };
        });
      }
    },
    [authMode, todayDate, updateGuest]
  );

  const addYoutubeTrack = useCallback(
    async (url: string, title?: string) => {
      if (authMode === "owner") {
        const res = await fetch("/api/youtube", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, title }),
        });
        const d = await res.json();
        if (!res.ok) return { ok: false, error: d.error || "Link không hợp lệ" };
        await refreshYoutube();
        return { ok: true };
      } else {
        const match =
          url.match(/(?:v=|youtu\.be\/|live\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/) ||
          (url.trim().length === 11 ? [url, url.trim()] : null);
        if (!match) return { ok: false, error: "Link YouTube không đúng định dạng." };
        const videoId = match[1];
        const track: YoutubeTrack = {
          id: `guest-yt-${Date.now()}`,
          title: title?.trim() || `YouTube • ${videoId}`,
          youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
          video_id: videoId,
          sort_order: 99,
          created_at: new Date().toISOString(),
        };
        updateGuest((prev) => ({
          ...prev,
          youtubeTracks: [...prev.youtubeTracks, track],
        }));
        return { ok: true };
      }
    },
    [authMode, refreshYoutube, updateGuest]
  );

  const deleteYoutubeTrack = useCallback(
    async (id: string) => {
      if (authMode === "owner") {
        await fetch(`/api/youtube/${id}`, { method: "DELETE" });
        await refreshYoutube();
      } else {
        updateGuest((prev) => ({
          ...prev,
          youtubeTracks: prev.youtubeTracks.filter((t) => t.id !== id),
        }));
      }
    },
    [authMode, refreshYoutube, updateGuest]
  );

  const derived = useMemo(() => {
    if (authMode === "owner") {
      return {
        tasksForSelectedDate: ownerSelectedTasks,
        weekTasksByDate: groupTasksByDate(ownerWeekTasks),
        monthTasksByDate: groupTasksByDate(ownerMonthTasks),
        yesterdayUnfinished: ownerYesterdayUnfinished,
        todayFocusCount: ownerTodayFocusCount,
        youtubeTracks: ownerYoutubeTracks,
        guestSessions: [] as FocusSession[],
        guestAllTasks: [] as Task[],
      };
    }

    const allTasks = guestData?.tasks ?? [];
    const yesterday = addDays(todayDate, -1);
    const weekDays = new Set(getWeekRange(todayDate));
    const { from: mFrom, to: mTo } = getMonthRange(
      calendarMonth.year,
      calendarMonth.month
    );

    const tasksForSelectedDate = allTasks.filter(
      (t) => t.task_date === selectedDate
    );
    const weekTasks = allTasks.filter((t) => weekDays.has(t.task_date));
    const monthTasks = allTasks.filter(
      (t) => t.task_date >= mFrom && t.task_date <= mTo
    );
    const yesterdayUnfinished =
      selectedDate === todayDate
        ? allTasks.filter(
            (t) =>
              t.task_date === yesterday &&
              t.status === "todo" &&
              !allTasks.some((c) => c.carried_from_id === t.id)
          )
        : [];
    const todayFocusCount = (guestData?.focusSessions ?? []).filter(
      (s) => s.session_date === todayDate && s.mode === "focus" && s.completed === 1
    ).length;

    return {
      tasksForSelectedDate,
      weekTasksByDate: groupTasksByDate(weekTasks),
      monthTasksByDate: groupTasksByDate(monthTasks),
      yesterdayUnfinished,
      todayFocusCount,
      youtubeTracks: guestData?.youtubeTracks ?? [],
      guestSessions: guestData?.focusSessions ?? [],
      guestAllTasks: allTasks,
    };
  }, [
    authMode,
    calendarMonth.month,
    calendarMonth.year,
    guestData,
    ownerMonthTasks,
    ownerSelectedTasks,
    ownerTodayFocusCount,
    ownerWeekTasks,
    ownerYesterdayUnfinished,
    ownerYoutubeTracks,
    selectedDate,
    todayDate,
  ]);

  const value: FocusContextValue = {
    ready,
    authMode,
    ownerName,
    aiConfigured,
    appRelease,
    weatherConfig,
    pomodoroConfig,
    dayResetHour,
    updateDayResetHour,
    todayDate,
    selectedDate,
    setSelectedDate,
    calendarMonth,
    setCalendarMonth,
    ...derived,
    settingsOpen,
    setSettingsOpen,
    reviewOpen,
    setReviewOpen,
    pendingAiPrompt,
    clearPendingAiPrompt: () => setPendingAiPrompt(null),
    triggerAiPrompt: (prompt: string) => setPendingAiPrompt(prompt),
    noteRefreshTick,
    bumpNoteRefresh: () => setNoteRefreshTick((t) => t + 1),
    activeYoutubeCommand,
    triggerYoutubePlay,
    refreshAll,
    refreshTasks,
    refreshYoutube,
    unlockOwner,
    lockToGuest,
    saveOwnerSettings,
    createTask,
    toggleTask,
    updateTask,
    deleteTask,
    carryTaskToToday,
    carryAllYesterday,
    updatePomodoroDurations,
    recordFocusCompletion,
    addYoutubeTrack,
    deleteYoutubeTrack,
  };

  return (
    <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
  );
}

export function useFocus() {
  const ctx = useContext(FocusContext);
  if (!ctx) throw new Error("useFocus must be used inside FocusProvider");
  return ctx;
}
