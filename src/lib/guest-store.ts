import { addDays, getTodayDateStr, getWeekRange } from "@/lib/date";
import type { Locale } from "@/lib/i18n/types";
import type {
  ChatMessage,
  DailyNote,
  FocusSession,
  Task,
  YoutubeTrack,
} from "@/lib/types";

export interface GuestStoreData {
  tasks: Task[];
  notes: Record<string, DailyNote>;
  youtubeTracks: YoutubeTrack[];
  focusSessions: FocusSession[];
  pomodoro: { focusMinutes: number; breakMinutes: number };
  dayResetHour?: number;
  chatMessages: ChatMessage[];
}

const STORAGE_KEY = "focus_center_guest_v2";

/**
 * Seeds realistic demo tasks, notes, focus sessions, and YouTube tracks for guest mode.
 */
export function createInitialGuestData(locale: Locale = "en"): GuestStoreData {
  const today = getTodayDateStr();
  const yesterday = addDays(today, -1);
  const week = getWeekRange(today);
  const now = new Date().toISOString();
  const isVi = locale === "vi";

  const tasks: Task[] = [
    {
      id: "guest-y1",
      title: isVi
        ? "Tổng hợp báo cáo tiến độ tuần"
        : "Compile weekly progress report",
      task_date: yesterday,
      scheduled_time: "16:30",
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
      title: isVi
        ? "Hoàn thiện tài liệu kế hoạch tuần"
        : "Finalize weekly planning doc",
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
      title: isVi ? "Họp đồng bộ tiến độ với team" : "Team sync standup",
      task_date: today,
      scheduled_time: "10:30",
      status: "done",
      reward_claimed: 1,
      carried_from_id: null,
      sort_order: 2,
      is_deleted: 0,
      created_at: now,
      completed_at: now,
    },
    {
      id: "guest-t3",
      title: isVi
        ? "Xử lý các đầu việc ưu tiên buổi chiều"
        : "Tackle afternoon priority tasks",
      task_date: today,
      scheduled_time: "14:00",
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 3,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-t4",
      title: isVi ? "Đọc 20 trang sách chuyên môn" : "Read 20 pages of tech book",
      task_date: today,
      scheduled_time: null,
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 4,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
    {
      id: "guest-t5",
      title: isVi ? "Chạy bộ 30 phút cuối ngày" : "30-minute evening run",
      task_date: today,
      scheduled_time: "17:30",
      status: "todo",
      reward_claimed: 0,
      carried_from_id: null,
      sort_order: 5,
      is_deleted: 0,
      created_at: now,
      completed_at: null,
    },
  ];

  const extraWeekSeeds: Array<{
    id: string;
    date: string;
    title: string;
    time: string | null;
    done: boolean;
  }> = [
    {
      id: "guest-w1",
      date: week[0],
      title: isVi
        ? "Lập mục tiêu & lịch làm việc tuần"
        : "Set weekly goals & schedule",
      time: "08:30",
      done: true,
    },
    {
      id: "guest-w2",
      date: week[2],
      title: isVi
        ? "Kiểm tra & phản hồi email quan trọng"
        : "Review & reply to key emails",
      time: "15:00",
      done: true,
    },
    {
      id: "guest-w3",
      date: week[4],
      title: isVi
        ? "Dọn dẹp inbox & tài liệu dự án"
        : "Clean up inbox & project docs",
      time: "16:00",
      done: false,
    },
    {
      id: "guest-w4",
      date: week[6],
      title: isVi
        ? "Tổng kết hiệu quả tuần & nghỉ ngơi"
        : "Weekly review & recharge",
      time: "19:30",
      done: false,
    },
  ];

  for (const item of extraWeekSeeds) {
    if (item.date !== today && item.date !== yesterday) {
      tasks.push({
        id: item.id,
        title: item.title,
        task_date: item.date,
        scheduled_time: item.time,
        status: item.done ? "done" : "todo",
        reward_claimed: item.done ? 1 : 0,
        carried_from_id: null,
        sort_order: 1,
        is_deleted: 0,
        created_at: now,
        completed_at: item.done ? now : null,
      });
    }
  }

  const notes: Record<string, DailyNote> = {
    [yesterday]: {
      id: "guest-note-yesterday",
      note_date: yesterday,
      content: isVi
        ? "• Đã chốt xong danh sách ưu tiên cho tuần này.\n• Cần theo dõi lại phần báo cáo tiến độ vào đầu giờ sáng."
        : "• Finalized priority list for this week.\n• Follow up on progress report first thing in the morning.",
      updated_at: now,
    },
    [today]: {
      id: "guest-note-today",
      note_date: today,
      content: isVi
        ? "Mục tiêu hôm nay:\n• Hoàn thành 2 phiên Deep Work buổi sáng, hạn chế xao nhãng.\n• Chốt các đầu việc tồn đọng trước 17:00.\n\n(Chế độ dùng thử: dữ liệu đang lưu tạm trên trình duyệt. Mở Cài đặt Ctrl + , để đăng nhập Chủ sở hữu.)"
        : "Today's focus:\n• Complete 2 morning Deep Work sessions with zero distractions.\n• Wrap up pending tasks before 17:00.\n\n(Guest mode: data is stored locally in your browser. Open Settings Ctrl + , to unlock Owner mode.)",
      updated_at: now,
    },
  };

  const youtubeTracks: YoutubeTrack[] = [
    {
      id: "yt-2",
      title: "Synthwave Radio — Chill Synth / Focus",
      youtube_url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
      video_id: "4xDzrJKXOOY",
      sort_order: 1,
      created_at: now,
    },
  ];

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
    {
      id: "guest-fs2",
      session_date: today,
      mode: "focus",
      duration_sec: 1500,
      completed: 1,
      started_at: now,
      ended_at: now,
    },
    {
      id: "guest-fs3",
      session_date: yesterday,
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
      content: isVi
        ? "Chào bạn! Bạn đang trải nghiệm **Chế độ dùng thử** (dữ liệu lưu tạm trên trình duyệt). Bạn có thể hỏi đáp nhanh với mình, hoặc mở **Cài đặt (`Ctrl + ,`)** để đăng nhập Chủ sở hữu."
        : "Hi there! You are in **Guest Mode** (data is saved locally in your browser). Ask me quick questions, or open **Settings (`Ctrl + ,`)** to unlock Owner mode.",
      context_epoch: 1,
      created_at: now,
    },
  ];

  return {
    tasks,
    notes,
    youtubeTracks,
    focusSessions,
    pomodoro: { focusMinutes: 25, breakMinutes: 5 },
    dayResetHour: 0,
    chatMessages,
  };
}

/**
 * Loads guest workspace data from localStorage, resetting invalid schemas if needed.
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
    if (!parsed || !Array.isArray(parsed.tasks)) {
      const init = createInitialGuestData();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    if (Array.isArray(parsed.youtubeTracks)) {
      const cleaned = parsed.youtubeTracks.filter(
        (t) => !(t.id === "yt-1" && t.video_id === "jfKfPfyJRdk")
      );
      if (cleaned.length !== parsed.youtubeTracks.length) {
        parsed.youtubeTracks =
          cleaned.length > 0 ? cleaned : createInitialGuestData().youtubeTracks;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      }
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
