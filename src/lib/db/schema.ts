import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { TaskStatus } from "@/lib/types";

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    task_date: text("task_date").notNull(),
    scheduled_time: text("scheduled_time"),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    reward_claimed: integer("reward_claimed").notNull().default(0),
    carried_from_id: text("carried_from_id"),
    sort_order: integer("sort_order").notNull().default(0),
    is_deleted: integer("is_deleted").notNull().default(0),
    created_at: text("created_at").notNull(),
    completed_at: text("completed_at"),
  },
  (table) => [
    index("idx_tasks_date").on(table.task_date, table.is_deleted),
    index("idx_tasks_status").on(table.status, table.is_deleted),
  ]
);

export const dailyNotes = sqliteTable("daily_notes", {
  id: text("id").primaryKey(),
  note_date: text("note_date").notNull().unique(),
  content: text("content").notNull().default(""),
  updated_at: text("updated_at").notNull(),
});

export const youtubeTracks = sqliteTable("youtube_tracks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  youtube_url: text("youtube_url").notNull(),
  video_id: text("video_id").notNull(),
  sort_order: integer("sort_order").notNull().default(0),
  created_at: text("created_at").notNull(),
});

export const focusSessions = sqliteTable(
  "focus_sessions",
  {
    id: text("id").primaryKey(),
    session_date: text("session_date").notNull(),
    mode: text("mode").$type<"focus" | "break">().notNull(),
    duration_sec: integer("duration_sec").notNull(),
    completed: integer("completed").notNull().default(1),
    started_at: text("started_at").notNull(),
    ended_at: text("ended_at").notNull(),
  },
  (table) => [index("idx_focus_date").on(table.session_date)]
);

export const memories = sqliteTable("memories", {
  id: text("id").primaryKey(),
  content: text("content").notNull(),
  category: text("category").notNull().default("general"),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    context_epoch: integer("context_epoch").notNull().default(1),
    created_at: text("created_at").notNull(),
  },
  (table) => [index("idx_chat_epoch").on(table.context_epoch, table.created_at)]
);

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value_json: text("value_json").notNull(),
  updated_at: text("updated_at").notNull(),
});
