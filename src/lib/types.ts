export type TaskStatus = "todo" | "done";

export interface Task {
  id: string;
  title: string;
  task_date: string; // YYYY-MM-DD
  scheduled_time: string | null; // HH:mm optional
  status: TaskStatus;
  reward_claimed: number; // 0 | 1
  carried_from_id: string | null;
  sort_order: number;
  is_deleted: number; // 0 | 1
  created_at: string;
  completed_at: string | null;
}

export interface DailyNote {
  id: string;
  note_date: string; // YYYY-MM-DD (UNIQUE)
  content: string;
  updated_at: string;
}

export interface YoutubeTrack {
  id: string;
  title: string;
  youtube_url: string;
  video_id: string;
  sort_order: number;
  created_at: string;
}

export interface FocusSession {
  id: string;
  session_date: string; // YYYY-MM-DD
  mode: "focus" | "break";
  duration_sec: number;
  completed: number; // 0 | 1
  started_at: string;
  ended_at: string;
}

export type PlotStage = "empty" | "planted" | "watered" | "ready";

export interface FarmPlot {
  index: number;
  stage: PlotStage;
  crop: string;
  growth: number; // 0..100
  unlocked: boolean;
}

export interface FarmState {
  id: string;
  name: string;
  level: number;
  seeds: number;
  water: number;
  wood: number;
  food: number;
  energy: number;
  plots_json: string;
  updated_at: string;
}

export interface ParsedFarmState extends Omit<FarmState, "plots_json"> {
  plots: FarmPlot[];
}

export const UPGRADE_WOOD_COSTS = [0, 4, 8, 14, 22] as const;

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context_epoch: number;
  created_at: string;
}

export interface AuthStatus {
  mode: "owner" | "guest";
  aiConfigured: boolean;
  guestRemainingMessages?: number;
}
