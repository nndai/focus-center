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
import {
  rollPomodoroReward,
  rollTaskReward,
  totalSeedsInBag,
} from "@/lib/farm-engine";
import type {
  FarmAnimal,
  FarmEgg,
  FarmPlot,
  FocusSession,
  ParsedFarmState,
  SeedBag,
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

export interface AiPublicConfigState {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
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
  aiPublic: AiPublicConfigState | null;
  weatherConfig: WeatherConfigState;
  pomodoroConfig: PomodoroConfigState;
  todayDate: string;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  calendarMonth: { year: number; month: number };
  setCalendarMonth: (year: number, month: number) => void;
  tasksForSelectedDate: Task[];
  weekTasksByDate: Record<string, Task[]>;
  monthTasksByDate: Record<string, Task[]>;
  yesterdayUnfinished: Task[];
  farmState: ParsedFarmState | null;
  farmToast: string | null;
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
  refreshFarm: () => Promise<void>;
  refreshYoutube: () => Promise<void>;
  unlockOwner: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lockToGuest: () => Promise<void>;
  saveOwnerSettings: (patch: {
    ownerName?: string;
    weather?: WeatherConfigState;
    pomodoro?: PomodoroConfigState;
    ai?: { baseUrl?: string; model?: string; apiKey?: string };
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
  saveFarmSnapshot: (patch: {
    level: number;
    seeds: number;
    feed: number;
    fertilizer: number;
    wood: number;
    food: number;
    energy: number;
    plots: FarmPlot[];
    animals: FarmAnimal[];
    eggs: FarmEgg[];
    seedBag: SeedBag;
    compostProgress: number;
    lastTickAt: string;
  }) => Promise<void>;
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
 * Central React context provider managing owner/guest state, tasks, Pomodoro, farm, YouTube, and modals.
 */
export function FocusProvider({ children }: { children: React.ReactNode }) {
  const todayDate = getTodayDateStr();
  const [todayY, todayM] = todayDate.split("-").map(Number);

  const [ready, setReady] = useState(false);
  const [authMode, setAuthMode] = useState<"owner" | "guest">("guest");
  const [ownerName, setOwnerName] = useState("Khách");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiPublic, setAiPublic] = useState<AiPublicConfigState | null>(null);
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
  const [ownerFarm, setOwnerFarm] = useState<ParsedFarmState | null>(null);
  const [ownerTodayFocusCount, setOwnerTodayFocusCount] = useState(0);
  const [ownerYoutubeTracks, setOwnerYoutubeTracks] = useState<YoutubeTrack[]>(
    []
  );

  const [guestData, setGuestData] = useState<GuestStoreData | null>(null);
  const [farmToast, setFarmToast] = useState<string | null>(null);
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

  const showToast = useCallback((msg: string) => {
    setFarmToast(msg);
    setTimeout(() => {
      setFarmToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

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

  const refreshAll = useCallback(async () => {
    try {
      const settingsRes = await fetch("/api/settings");
      if (!settingsRes.ok) return;
      const s = await settingsRes.json();
      setAuthMode(s.mode);
      setOwnerName(s.ownerName);
      setWeatherConfig(s.weather);
      setAiConfigured(Boolean(s.aiConfigured));
      setAiPublic(s.aiPublic ?? null);

      if (s.mode === "owner") {
        setPomodoroConfig(s.pomodoro);
        const [, farmRes, pomoRes, ytRes] = await Promise.all([
          refreshOwnerTasks(selectedDate, calendarMonth),
          fetch("/api/farm"),
          fetch("/api/pomodoro"),
          fetch("/api/youtube"),
        ]);
        if (farmRes.ok) {
          const fd = await farmRes.json();
          setOwnerFarm(fd.farm);
        }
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
      }
    } finally {
      setReady(true);
    }
  }, [calendarMonth, refreshOwnerTasks, selectedDate]);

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

  const refreshFarm = useCallback(async () => {
    if (authMode === "owner") {
      const res = await fetch("/api/farm");
      if (res.ok) {
        const d = await res.json();
        setOwnerFarm(d.farm);
      }
    } else {
      setGuestData(loadGuestStore());
    }
  }, [authMode]);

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
    setOwnerFarm(null);
    await refreshAll();
    setNoteRefreshTick((t) => t + 1);
  }, [refreshAll]);

  const saveOwnerSettings = useCallback(
    async (patch: {
      ownerName?: string;
      weather?: WeatherConfigState;
      pomodoro?: PomodoroConfigState;
      ai?: { baseUrl?: string; model?: string; apiKey?: string };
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
      setAiPublic(d.aiPublic ?? null);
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
        const res = await fetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.farmReward?.summaryText) {
            showToast(d.farmReward.summaryText);
          }
          if (d.farm) setOwnerFarm(d.farm);
        }
        await refreshOwnerTasks(selectedDate, calendarMonth);
      } else {
        const now = new Date().toISOString();
        let rewardText: string | null = null;
        updateGuest((prev) => {
          let rewarded = false;
          const nextTasks = prev.tasks.map((t) => {
            if (t.id !== task.id) return t;
            const willReward = nextStatus === "done" && t.reward_claimed === 0;
            if (willReward) rewarded = true;
            return {
              ...t,
              status: nextStatus as "todo" | "done",
              reward_claimed: willReward ? 1 : t.reward_claimed,
              completed_at: nextStatus === "done" ? now : null,
            };
          });
          if (!rewarded) {
            return { ...prev, tasks: nextTasks };
          }
          const reward = rollTaskReward(prev.farm.level);
          rewardText = reward.summaryText;
          const nextBag = { ...prev.farm.seedBag };
          if (reward.seeds) {
            nextBag[reward.seeds.crop] =
              (nextBag[reward.seeds.crop] ?? 0) + reward.seeds.amount;
          }
          const nextFarm: ParsedFarmState = {
            ...prev.farm,
            seedBag: nextBag,
            seeds: totalSeedsInBag(nextBag),
            wood: prev.farm.wood + (reward.wood ?? 0),
            fertilizer: (prev.farm.fertilizer ?? 0) + (reward.fertilizer ?? 0),
            feed: (prev.farm.feed ?? 0) + (reward.feed ?? 0),
            updated_at: now,
          };
          return { ...prev, tasks: nextTasks, farm: nextFarm };
        });
        if (rewardText) {
          showToast(rewardText);
        }
      }
    },
    [authMode, calendarMonth, refreshOwnerTasks, selectedDate, showToast, updateGuest]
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
          if (d.farm) setOwnerFarm(d.farm);
          if (d.farmReward?.summaryText) {
            showToast(d.farmReward.summaryText);
          }
        }
      } else {
        let rewardText: string | null = null;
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
          if (mode !== "focus") {
            return {
              ...prev,
              focusSessions: [...prev.focusSessions, session],
            };
          }
          const reward = rollPomodoroReward();
          rewardText = reward.summaryText;
          const nextFarm: ParsedFarmState = {
            ...prev.farm,
            feed: (prev.farm.feed ?? 0) + (reward.feed ?? 1),
            fertilizer: (prev.farm.fertilizer ?? 0) + (reward.fertilizer ?? 0),
            wood: prev.farm.wood + (reward.wood ?? 0),
            energy: Math.min(100, prev.farm.energy + (reward.energy ?? 15)),
            updated_at: endedAt,
          };
          return {
            ...prev,
            focusSessions: [...prev.focusSessions, session],
            farm: nextFarm,
          };
        });
        if (rewardText) {
          showToast(rewardText);
        }
      }
    },
    [authMode, showToast, todayDate, updateGuest]
  );

  const saveFarmSnapshot = useCallback(
    async (patch: {
      level: number;
      seeds: number;
      feed: number;
      fertilizer: number;
      wood: number;
      food: number;
      energy: number;
      plots: FarmPlot[];
      animals: FarmAnimal[];
      eggs: FarmEgg[];
      seedBag: SeedBag;
      compostProgress: number;
      lastTickAt: string;
    }) => {
      if (authMode === "owner") {
        const res = await fetch("/api/farm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const d = await res.json();
          setOwnerFarm(d.farm);
        }
      } else {
        updateGuest((prev) => ({
          ...prev,
          farm: {
            ...prev.farm,
            ...patch,
            updated_at: new Date().toISOString(),
          },
        }));
      }
    },
    [authMode, updateGuest]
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
        farmState: ownerFarm,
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
      farmState: guestData?.farm ?? null,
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
    ownerFarm,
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
    aiPublic,
    weatherConfig,
    pomodoroConfig,
    todayDate,
    selectedDate,
    setSelectedDate,
    calendarMonth,
    setCalendarMonth,
    ...derived,
    farmToast,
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
    refreshFarm,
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
    saveFarmSnapshot,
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
