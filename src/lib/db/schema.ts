import type { FarmPlot } from "@/lib/types";

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  task_date TEXT NOT NULL,
  scheduled_time TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  reward_claimed INTEGER NOT NULL DEFAULT 0,
  carried_from_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(task_date, is_deleted);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, is_deleted);

CREATE TABLE IF NOT EXISTS daily_notes (
  id TEXT PRIMARY KEY,
  note_date TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  youtube_url TEXT NOT NULL,
  video_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  session_date TEXT NOT NULL,
  mode TEXT NOT NULL,
  duration_sec INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_focus_date ON focus_sessions(session_date);

CREATE TABLE IF NOT EXISTS farm_state (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Đại-01',
  level INTEGER NOT NULL DEFAULT 1,
  seeds INTEGER NOT NULL DEFAULT 3,
  water INTEGER NOT NULL DEFAULT 3,
  wood INTEGER NOT NULL DEFAULT 2,
  food INTEGER NOT NULL DEFAULT 2,
  energy INTEGER NOT NULL DEFAULT 80,
  plots_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  context_epoch INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_epoch ON chat_messages(context_epoch, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export function createInitialFarmPlots(): FarmPlot[] {
  return Array.from({ length: 8 }, (_, index) => ({
    index,
    stage: index === 0 ? "watered" : "empty",
    crop: "wheat",
    growth: index === 0 ? 40 : 0,
    unlocked: index < 4,
  }));
}
