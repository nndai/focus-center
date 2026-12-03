import { addDays, getTodayDateStr, getWeekRange } from "@/lib/date";
import {
  createInitialFarmAnimals,
  createInitialFarmEggs,
  createInitialFarmPlots,
  createInitialSeedBag,
} from "@/lib/db/schema";
import type {
  ChatMessage,
  DailyNote,
  FocusSession,
  ParsedFarmState,
  Task,
  YoutubeTrack,
} from "@/lib/types";

export interface GuestStoreData {
  tasks: Task[];
  notes: Record<string, DailyNote>;
  youtubeTracks: YoutubeTrack[];
  farm: ParsedFarmState;
  focusSessions: FocusSession[];
  pomodoro: { focusMinutes: number; breakMinutes: number };
  chatMessages: ChatMessage[];
}

const STORAGE_KEY = "focus_center_guest_v1";

/**
 * Seeds default demo tasks, notes, farm state, and YouTube tracks for guest mode.
 */
export function createInitialGuestData(): GuestStoreData {
  const today = getTodayDateStr();
  const yesterday = addDays(today, -1);
  const week = getWeekRange(today);
  const now = new Date().toISOString();

  const tasks: Task[] = [
    {
      id: "guest-y1",
      title: "Dọn dẹp ghi chú tuần trước",
      task_date: yesterday,
      scheduled_time: null,
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 1,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-t1",
      title: "Deep work — Tối ưu giao diện Bento",
      task_date: today,
      scheduled_time: "09:00",
      status: "done",
      reward_claimed: 1,
      carried_from_id: null,
      sort_order: 1,
      is_deleted: 0,
      created_at: now,
      completed_at: now,
    },
    {
      id: "guest-t2",
      title: "Review PR hệ thống Focus Center",
      task_date: today,
      scheduled_time: "14:00",
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 2,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-t3",
      title: "Đọc 20 trang System Design",
      task_date: today,
      scheduled_time: null,
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 3,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-w1",
      title: "Lên kế hoạch sprint tuần mới",
      task_date: week[0],
      scheduled_time: "08:30",
      status: "done",
      reward_claimed: 1,
      carried_from_id: null,
      sort_order: 1,
      is_deleted: 0,
      created_at: now,
      completed_at: now,
    },
    {
      id: "guest-w2",
      title: "Viết tài liệu kiến trúc API",
      task_date: week[4],
      scheduled_time: "15:00",
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 1,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-w3",
      title: "Tổng kết hiệu quả tuần & nghỉ ngơi",
      task_date: week[6],
      scheduled_time: "19:00",
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 1,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
  ];

  // Deduplicate if today happens to be week[0], week[4], or week[6]
  const seenIds = new Set<string>();
  const dedupedTasks = tasks.filter((t) => {
    if (seenIds.has(t.id)) return false;
    seenIds.add(t.id);
    return true;
  });

  const notes: Record<string, DailyNote> = {
    [today]: {
      id: "guest-note-today",
      note_date: today,
      content:
        "• Đây là chế độ dùng thử (lưu trên trình duyệt của bạn).\n• Mở Settings (Ctrl + ,) và nhập mật khẩu để mở khóa dữ liệu cá nhân.",
      updated_at: now,
    },
  };

  const youtubeTracks: YoutubeTrack[] = [
    {
      id: "yt-1",
      title: "Lofi Hip Hop Radio — Beats to Study",
      youtube_url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
      video_id: "jfKfPfyJRdk",
      sort_order: 1,
      created_at: now,
    },
    {
      id: "yt-2",
      title: "Synthwave Radio — Chill Focus",
      youtube_url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
      video_id: "4xDzrJKXOOY",
      sort_order: 2,
      created_at: now,
    },
  ];

  const seedBag = createInitialSeedBag();
  const farm: ParsedFarmState = {
    id: "main",
    name: "Milo",
    level: 1,
    seeds: 14,
    water: 0,
    feed: 3,
    fertilizer: 2,
    wood: 2,
    food: 2,
    energy: 82,
    plots: createInitialFarmPlots(),
    animals: createInitialFarmAnimals(),
    eggs: createInitialFarmEggs(),
    seedBag,
    compost_progress: 0,
    last_tick_at: now,
    updated_at: now,
  };

  const focusSessions: FocusSession[] = [
    {
      id: "guest-fs1",
      session_date: today,
      mode: "focus",
      duration_sec: 1500,
      completed: 1,
      started_at: now,
      ended_at: now,
    },
  ];

  const chatMessages: ChatMessage[] = [
    {
      id: "guest-msg-1",
      role: "assistant",
      content:
        "Chào bạn! Mình là **Trợ lý AI Focus Center**. Hiện bạn đang ở **Chế độ thử** (dữ liệu lưu tạm trên trình duyệt). Bạn có thể trò chuyện thử với mình, hoặc mở **Settings (`Ctrl + ,`)** để đăng nhập chế độ Chủ sở hữu.",
      context_epoch: 1,
      created_at: now,
    },
  ];

  return {
    tasks: dedupedTasks,
    notes,
    youtubeTracks,
    farm,
    focusSessions,
    pomodoro: { focusMinutes: 25, breakMinutes: 5 },
    chatMessages,
  };
}

/**
 * Loads guest workspace data from localStorage, migrating older schemas if needed.
 */
export function loadGuestStore(): GuestStoreData {
  if (typeof window === "undefined") {
    return createInitialGuestData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createInitialGuestData();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    const parsed = JSON.parse(raw) as GuestStoreData;
    if (!parsed || !Array.isArray(parsed.tasks) || !parsed.farm) {
      const init = createInitialGuestData();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    if (
      !Array.isArray(parsed.farm.animals) ||
      parsed.farm.feed === undefined ||
      !parsed.farm.seedBag ||
      parsed.farm.fertilizer === undefined
    ) {
      parsed.farm.name = "Milo";
      parsed.farm.feed = parsed.farm.feed ?? 3;
      parsed.farm.fertilizer = parsed.farm.fertilizer ?? 2;
      parsed.farm.seedBag = parsed.farm.seedBag ?? createInitialSeedBag();
      parsed.farm.compost_progress = parsed.farm.compost_progress ?? 0;
      parsed.farm.last_tick_at =
        parsed.farm.last_tick_at ?? new Date().toISOString();
      parsed.farm.animals = createInitialFarmAnimals();
      parsed.farm.eggs = createInitialFarmEggs();
      parsed.farm.plots = createInitialFarmPlots();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return createInitialGuestData();
  }
}

/**
 * Persists guest workspace data to localStorage.
 */
export function saveGuestStore(data: GuestStoreData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}
