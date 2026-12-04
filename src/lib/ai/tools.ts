import crypto from "node:crypto";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { computeAnalytics } from "@/lib/analytics";
import { getTodayDateStr } from "@/lib/date";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import { getAppConfig } from "@/lib/settings";
import type { DailyNote, MemoryItem, Task, YoutubeTrack } from "@/lib/types";
import { parseYoutubeUrl, searchYoutubeVideos } from "@/lib/youtube";

const MAX_MEMORY_CHARS = 200;
const MAX_TASKS_CREATE_BATCH = 20;
const MAX_NOTE_SAVE_CHARS = 4000;
const MAX_NOTE_RANGE_DAYS = 31;

export type AiClientAction = {
  type: "play_youtube";
  trackId?: string;
  videoId: string;
  title: string;
  autoplay: boolean;
};

export const AI_DB_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "tasks",
      description:
        "Manage daily/weekly tasks (list, create batch, update, delete, carry unfinished).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "create", "update", "delete", "carry"],
          },
          date: { type: "string", description: "YYYY-MM-DD (default today)" },
          from: { type: "string", description: "Start date YYYY-MM-DD" },
          to: { type: "string", description: "End date YYYY-MM-DD" },
          status: { type: "string", enum: ["todo", "done"] },
          tasks: {
            type: "array",
            description: "Items for action=create",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                task_date: { type: "string", description: "YYYY-MM-DD" },
                scheduled_time: {
                  type: ["string", "null"],
                  description: "HH:mm or null",
                },
              },
              required: ["title", "task_date"],
            },
          },
          id: { type: "string", description: "Task ID for update/delete" },
          ids: {
            type: "array",
            items: { type: "string" },
            description: "Task IDs for batch delete",
          },
          title: { type: "string" },
          task_date: { type: "string", description: "YYYY-MM-DD" },
          scheduled_time: { type: ["string", "null"] },
          from_date: { type: "string", description: "Source YYYY-MM-DD for carry" },
          to_date: { type: "string", description: "Target YYYY-MM-DD for carry" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes",
      description: "Read or save daily notes.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["get", "save"] },
          date: { type: "string", description: "YYYY-MM-DD (default today)" },
          from: { type: "string", description: "Range start YYYY-MM-DD for get" },
          to: { type: "string", description: "Range end YYYY-MM-DD for get" },
          content: { type: "string", description: "Note text for save" },
          mode: {
            type: "string",
            enum: ["append", "replace"],
            description: "Default append",
          },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "memory",
      description:
        "Manage durable user memories (profile, preference, habit, goal).",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "save", "update", "delete"] },
          id: { type: "string", description: "Memory ID for update/delete" },
          content: { type: "string", description: "Concise durable fact" },
          category: {
            type: "string",
            enum: ["profile", "preference", "habit", "goal", "general"],
          },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analytics",
      description: "Get weekly or monthly task & Pomodoro productivity report.",
      parameters: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["week", "month"] },
          date: { type: "string", description: "YYYY-MM-DD (default today)" },
        },
        required: ["period"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "youtube",
      description:
        "Search/play YouTube music or manage saved playlist. Never invent URLs. play does NOT save unless save_to_playlist=true.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "search", "play", "add", "delete"],
          },
          query: { type: "string", description: "Search keyword for search/play" },
          limit: { type: "number", description: "1-8 (default 5)" },
          track_id: { type: "string", description: "Saved track ID for play" },
          id: { type: "string", description: "Saved track ID for delete" },
          url: { type: "string", description: "Valid YouTube URL or videoId" },
          title: { type: "string" },
          play_now: { type: "boolean", description: "Play immediately on add" },
          save_to_playlist: {
            type: "boolean",
            description: "Save track on play (default false)",
          },
        },
        required: ["action"],
      },
    },
  },
];

export function getToolStatusLabel(
  name: string,
  args: Record<string, unknown>
): string {
  const action = typeof args.action === "string" ? args.action : "";
  switch (name) {
    case "tasks":
      if (action === "create") return "Đang tạo nhiệm vụ";
      if (action === "update") return "Đang cập nhật nhiệm vụ";
      if (action === "delete") return "Đang xóa nhiệm vụ";
      if (action === "carry") return "Đang dời nhiệm vụ";
      return "Đang đọc nhiệm vụ";
    case "notes":
      return action === "save" ? "Đang lưu ghi chú" : "Đang đọc ghi chú";
    case "memory":
      if (action === "save") return "Đang lưu ghi nhớ";
      if (action === "update") return "Đang cập nhật ghi nhớ";
      if (action === "delete") return "Đang xóa ghi nhớ";
      return "Đang đọc ghi nhớ";
    case "analytics":
      return "Đang xem thống kê";
    case "youtube":
      if (action === "search") return "Đang tìm nhạc YouTube";
      if (action === "play") return "Đang phát nhạc YouTube";
      if (action === "add") return "Đang thêm nhạc YouTube";
      if (action === "delete") return "Đang xóa nhạc YouTube";
      return "Đang đọc danh sách nhạc";
    default:
      return `Đang chạy ${name}`;
  }
}

function compactTask(t: Task) {
  return {
    id: t.id,
    title: t.title,
    date: t.task_date,
    ...(t.scheduled_time ? { time: t.scheduled_time } : {}),
    status: t.status,
  };
}

function compactTrack(t: YoutubeTrack) {
  return {
    id: t.id,
    title: t.title,
    videoId: t.video_id,
  };
}

function compactMemory(m: MemoryItem) {
  return {
    id: m.id,
    category: m.category,
    content: m.content,
  };
}

async function upsertYoutubeTrack(
  url: string,
  titleHint?: string
): Promise<{ track: YoutubeTrack; created: boolean } | null> {
  const yt = parseYoutubeUrl(url);
  if (!yt) return null;

  const existing = await queryOne<YoutubeTrack>(
    "SELECT * FROM youtube_tracks WHERE video_id = ?",
    [yt.videoId]
  );
  if (existing) {
    return { track: existing, created: false };
  }

  const maxRow = await queryOne<{ max_order: number | null }>(
    "SELECT MAX(sort_order) AS max_order FROM youtube_tracks"
  );
  const id = crypto.randomUUID();
  const title = (titleHint?.trim() || `YouTube • ${yt.videoId}`).slice(0, 120);
  const now = new Date().toISOString();

  await runMutation(
    `INSERT INTO youtube_tracks (id, title, youtube_url, video_id, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, title, yt.normalizedUrl, yt.videoId, (maxRow?.max_order ?? 0) + 1, now]
  );

  const track = await queryOne<YoutubeTrack>(
    "SELECT * FROM youtube_tracks WHERE id = ?",
    [id]
  );
  return track ? { track, created: true } : null;
}

/**
 * Executes an AI tool call against SQLite or YouTube and returns compact JSON + mutated domains.
 */
export async function executeAiTool(
  name: string,
  rawArgs: Record<string, unknown>
): Promise<{
  result: unknown;
  mutated: string[];
  clientAction?: AiClientAction;
}> {
  const today = getTodayDateStr();
  const now = new Date().toISOString();
  const action = typeof rawArgs.action === "string" ? rawArgs.action : "";

  switch (name) {
    case "tasks": {
      if (action === "list") {
        const from = typeof rawArgs.from === "string" ? rawArgs.from : undefined;
        const to = typeof rawArgs.to === "string" ? rawArgs.to : undefined;
        const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
        const statusFilter =
          rawArgs.status === "todo" || rawArgs.status === "done"
            ? rawArgs.status
            : undefined;

        let tasks: Task[];
        if (from && to) {
          tasks = statusFilter
            ? await queryAll<Task>(
                `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date >= ? AND task_date <= ? AND status = ?
                 ORDER BY task_date ASC, sort_order ASC, created_at ASC`,
                [from, to, statusFilter]
              )
            : await queryAll<Task>(
                `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date >= ? AND task_date <= ?
                 ORDER BY task_date ASC, sort_order ASC, created_at ASC`,
                [from, to]
              );
        } else {
          tasks = statusFilter
            ? await queryAll<Task>(
                `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date = ? AND status = ?
                 ORDER BY sort_order ASC, created_at ASC`,
                [date, statusFilter]
              )
            : await queryAll<Task>(
                `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date = ?
                 ORDER BY sort_order ASC, created_at ASC`,
                [date]
              );
        }
        return {
          result: { count: tasks.length, tasks: tasks.map(compactTask) },
          mutated: [],
        };
      }

      if (action === "create") {
        const inputTasks = (Array.isArray(rawArgs.tasks) ? rawArgs.tasks : []).slice(
          0,
          MAX_TASKS_CREATE_BATCH
        );
        const created: Task[] = [];
        for (const item of inputTasks) {
          const obj = item as Record<string, unknown>;
          const title = String(obj.title ?? "").trim();
          const taskDate =
            typeof obj.task_date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(obj.task_date)
              ? obj.task_date
              : today;
          const scheduledTime =
            typeof obj.scheduled_time === "string" &&
            /^\d{2}:\d{2}$/.test(obj.scheduled_time)
              ? obj.scheduled_time
              : null;
          if (!title) continue;

          const id = crypto.randomUUID();
          const maxRow = await queryOne<{ max_order: number | null }>(
            "SELECT MAX(sort_order) AS max_order FROM tasks WHERE task_date = ?",
            [taskDate]
          );
          const sortOrder = (maxRow?.max_order ?? 0) + 1;
          await runMutation(
            `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
             VALUES (?, ?, ?, ?, 'todo', 0, NULL, ?, 0, ?, NULL)`,
            [id, title, taskDate, scheduledTime, sortOrder, now]
          );
          const row = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
            id,
          ]);
          if (row) created.push(row);
        }
        return {
          result: {
            created: created.length,
            tasks: created.map(compactTask),
          },
          mutated: created.length > 0 ? ["tasks"] : [],
        };
      }

      if (action === "update") {
        const id = String(rawArgs.id ?? "");
        const existing = await queryOne<Task>(
          "SELECT * FROM tasks WHERE id = ? AND is_deleted = 0",
          [id]
        );
        if (!existing) {
          return { result: { error: "Task not found." }, mutated: [] };
        }
        const nextTitle =
          typeof rawArgs.title === "string" && rawArgs.title.trim()
            ? rawArgs.title.trim()
            : existing.title;
        const nextDate =
          typeof rawArgs.task_date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.task_date)
            ? rawArgs.task_date
            : existing.task_date;
        const nextTime =
          rawArgs.scheduled_time !== undefined
            ? (rawArgs.scheduled_time as string | null)
            : existing.scheduled_time;
        const nextStatus =
          rawArgs.status === "done" || rawArgs.status === "todo"
            ? rawArgs.status
            : existing.status;

        let completedAt = existing.completed_at;
        if (nextStatus === "done" && existing.status !== "done") {
          completedAt = now;
        } else if (nextStatus === "todo") {
          completedAt = null;
        }

        await runMutation(
          `UPDATE tasks
           SET title = ?, task_date = ?, scheduled_time = ?, status = ?, completed_at = ?
           WHERE id = ?`,
          [nextTitle, nextDate, nextTime, nextStatus, completedAt, id]
        );
        const updated = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
          id,
        ]);
        return {
          result: { task: updated ? compactTask(updated) : null },
          mutated: ["tasks"],
        };
      }

      if (action === "delete") {
        const ids: string[] = [];
        if (typeof rawArgs.id === "string" && rawArgs.id.trim()) {
          ids.push(rawArgs.id.trim());
        }
        if (Array.isArray(rawArgs.ids)) {
          for (const rawId of rawArgs.ids) {
            if (typeof rawId === "string" && rawId.trim()) {
              ids.push(rawId.trim());
            }
          }
        }
        if (ids.length === 0) {
          return { result: { error: "Missing task id(s)." }, mutated: [] };
        }
        for (const id of ids) {
          await runMutation("UPDATE tasks SET is_deleted = 1 WHERE id = ?", [id]);
        }
        return { result: { ok: true, deleted: ids.length }, mutated: ["tasks"] };
      }

      if (action === "carry") {
        const fromDate = String(rawArgs.from_date ?? "");
        const toDate =
          typeof rawArgs.to_date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.to_date)
            ? rawArgs.to_date
            : today;
        const unfinished = await queryAll<Task>(
          `SELECT * FROM tasks
           WHERE task_date = ? AND status = 'todo' AND is_deleted = 0
             AND id NOT IN (SELECT carried_from_id FROM tasks WHERE carried_from_id IS NOT NULL AND is_deleted = 0)`,
          [fromDate]
        );
        const carried: Task[] = [];
        for (const item of unfinished) {
          const newId = crypto.randomUUID();
          await runMutation(
            `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
             VALUES (?, ?, ?, ?, 'todo', 0, ?, ?, 0, ?, NULL)`,
            [
              newId,
              item.title,
              toDate,
              item.scheduled_time,
              item.id,
              item.sort_order,
              now,
            ]
          );
          const row = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
            newId,
          ]);
          if (row) carried.push(row);
        }
        return {
          result: {
            carried: carried.length,
            tasks: carried.map(compactTask),
          },
          mutated: carried.length > 0 ? ["tasks"] : [],
        };
      }

      return { result: { error: `Invalid tasks action: ${action}` }, mutated: [] };
    }

    case "notes": {
      if (action === "get") {
        const from = typeof rawArgs.from === "string" ? rawArgs.from : undefined;
        const to = typeof rawArgs.to === "string" ? rawArgs.to : undefined;
        if (from && to) {
          const fromMs = Date.parse(from);
          const toMs = Date.parse(to);
          if (
            Number.isFinite(fromMs) &&
            Number.isFinite(toMs) &&
            Math.round((toMs - fromMs) / 86_400_000) > MAX_NOTE_RANGE_DAYS
          ) {
            return {
              result: { error: `Date range cannot exceed ${MAX_NOTE_RANGE_DAYS} days.` },
              mutated: [],
            };
          }
          const rows = await queryAll<DailyNote>(
            "SELECT * FROM daily_notes WHERE note_date >= ? AND note_date <= ? ORDER BY note_date ASC",
            [from, to]
          );
          return {
            result: {
              notes: rows.map((n) => ({ date: n.note_date, content: n.content })),
            },
            mutated: [],
          };
        }
        const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
        const note = await queryOne<DailyNote>(
          "SELECT * FROM daily_notes WHERE note_date = ?",
          [date]
        );
        return {
          result: { date, content: note?.content ?? "" },
          mutated: [],
        };
      }

      if (action === "save") {
        const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
        const content = String(rawArgs.content ?? "").slice(0, MAX_NOTE_SAVE_CHARS);
        const mode = rawArgs.mode === "replace" ? "replace" : "append";
        const existing = await queryOne<DailyNote>(
          "SELECT * FROM daily_notes WHERE note_date = ?",
          [date]
        );
        const nextContent =
          mode === "append" && existing?.content
            ? `${existing.content}\n${content}`
            : content;

        if (existing) {
          await runMutation(
            "UPDATE daily_notes SET content = ?, updated_at = ? WHERE note_date = ?",
            [nextContent, now, date]
          );
        } else {
          await runMutation(
            "INSERT INTO daily_notes (id, note_date, content, updated_at) VALUES (?, ?, ?, ?)",
            [crypto.randomUUID(), date, nextContent, now]
          );
        }
        return {
          result: { ok: true, date, content: nextContent },
          mutated: ["notes"],
        };
      }

      return { result: { error: `Invalid notes action: ${action}` }, mutated: [] };
    }

    case "memory": {
      if (action === "list") {
        const category =
          typeof rawArgs.category === "string" && rawArgs.category.trim()
            ? rawArgs.category.trim()
            : undefined;
        const rows = category
          ? await queryAll<MemoryItem>(
              "SELECT * FROM memories WHERE category = ? ORDER BY updated_at DESC LIMIT 40",
              [category]
            )
          : await queryAll<MemoryItem>(
              "SELECT * FROM memories ORDER BY updated_at DESC LIMIT 40"
            );
        return {
          result: { count: rows.length, memories: rows.map(compactMemory) },
          mutated: [],
        };
      }

      if (action === "save") {
        const content = String(rawArgs.content ?? "")
          .trim()
          .slice(0, MAX_MEMORY_CHARS);
        const category = String(rawArgs.category ?? "general").trim() || "general";
        if (!content) {
          return { result: { error: "Empty memory content." }, mutated: [] };
        }
        const { limits } = await getAppConfig();
        const countRow = await queryOne<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM memories"
        );
        const currentCount = countRow?.cnt ?? 0;
        if (currentCount >= limits.maxMemories) {
          const excess = currentCount - limits.maxMemories + 1;
          const oldest = await queryAll<{ id: string }>(
            "SELECT id FROM memories ORDER BY updated_at ASC, created_at ASC LIMIT ?",
            [excess]
          );
          for (const row of oldest) {
            await runMutation("DELETE FROM memories WHERE id = ?", [row.id]);
          }
        }
        const id = crypto.randomUUID();
        await runMutation(
          `INSERT INTO memories (id, content, category, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [id, content, category, now, now]
        );
        return {
          result: { ok: true, id, category, content },
          mutated: ["memories"],
        };
      }

      if (action === "update") {
        const id = String(rawArgs.id ?? "").trim();
        const content = String(rawArgs.content ?? "")
          .trim()
          .slice(0, MAX_MEMORY_CHARS);
        const existing = await queryOne<MemoryItem>(
          "SELECT * FROM memories WHERE id = ?",
          [id]
        );
        if (!existing) {
          return { result: { error: "Memory not found." }, mutated: [] };
        }
        const nextCategory =
          typeof rawArgs.category === "string" && rawArgs.category.trim()
            ? rawArgs.category.trim()
            : existing.category;
        await runMutation(
          "UPDATE memories SET content = ?, category = ?, updated_at = ? WHERE id = ?",
          [content || existing.content, nextCategory, now, id]
        );
        return {
          result: { ok: true, id, category: nextCategory, content: content || existing.content },
          mutated: ["memories"],
        };
      }

      if (action === "delete") {
        const id = String(rawArgs.id ?? "").trim();
        await runMutation("DELETE FROM memories WHERE id = ?", [id]);
        return { result: { ok: true, id }, mutated: ["memories"] };
      }

      return { result: { error: `Invalid memory action: ${action}` }, mutated: [] };
    }

    case "analytics": {
      const period = rawArgs.period === "month" ? "month" : "week";
      const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
      const report = await computeAnalytics(period, date);
      return {
        result: {
          period: report.period,
          from: report.from,
          to: report.to,
          totalTasks: report.totalTasks,
          completedTasks: report.completedTasks,
          unfinishedTasks: report.unfinishedTasks,
          completionRate: report.completionRate,
          focusSessions: report.focusSessionsCount,
          focusMinutes: report.focusMinutesTotal,
          bestDay: report.bestDay,
          unfinished: report.unfinishedItems.slice(0, 10).map((t) => ({
            title: t.title,
            date: t.task_date,
          })),
        },
        mutated: [],
      };
    }

    case "youtube": {
      if (action === "list") {
        const tracks = await queryAll<YoutubeTrack>(
          "SELECT * FROM youtube_tracks ORDER BY sort_order ASC, created_at ASC"
        );
        return {
          result: { count: tracks.length, tracks: tracks.map(compactTrack) },
          mutated: [],
        };
      }

      if (action === "search") {
        const query = String(rawArgs.query ?? "").trim();
        const limit =
          typeof rawArgs.limit === "number" && Number.isFinite(rawArgs.limit)
            ? rawArgs.limit
            : 5;
        if (!query) {
          return { result: { error: "Missing search query." }, mutated: [] };
        }
        try {
          const results = await searchYoutubeVideos(query, limit);
          return {
            result: {
              query,
              results: results.map((r) => ({
                videoId: r.videoId,
                title: r.title,
                channel: r.channel,
                duration: r.duration,
              })),
            },
            mutated: [],
          };
        } catch (err) {
          return {
            result: {
              error: `YouTube search failed: ${
                err instanceof Error ? err.message : "network error"
              }`,
            },
            mutated: [],
          };
        }
      }

      if (action === "add") {
        const url = String(rawArgs.url ?? "").trim();
        const title =
          typeof rawArgs.title === "string" ? rawArgs.title.trim() : undefined;
        const playNow = Boolean(rawArgs.play_now);
        const saved = await upsertYoutubeTrack(url, title);
        if (!saved) {
          return { result: { error: "Invalid YouTube URL." }, mutated: [] };
        }
        return {
          result: {
            track: compactTrack(saved.track),
            alreadyExisted: !saved.created,
            playingNow: playNow,
          },
          mutated: saved.created ? ["youtube"] : [],
          ...(playNow
            ? {
                clientAction: {
                  type: "play_youtube" as const,
                  trackId: saved.track.id,
                  videoId: saved.track.video_id,
                  title: saved.track.title,
                  autoplay: true,
                },
              }
            : {}),
        };
      }

      if (action === "delete") {
        const id = String(rawArgs.id ?? "").trim();
        if (!id) {
          return { result: { error: "Missing track id." }, mutated: [] };
        }
        await runMutation("DELETE FROM youtube_tracks WHERE id = ?", [id]);
        return { result: { ok: true, id }, mutated: ["youtube"] };
      }

      if (action === "play") {
        const trackId =
          typeof rawArgs.track_id === "string" ? rawArgs.track_id.trim() : "";
        const url = typeof rawArgs.url === "string" ? rawArgs.url.trim() : "";
        const titleHint =
          typeof rawArgs.title === "string" ? rawArgs.title.trim() : "";
        const query =
          typeof rawArgs.query === "string" ? rawArgs.query.trim() : "";
        // Default FALSE: only save to playlist when explicitly requested
        const saveToPlaylist = rawArgs.save_to_playlist === true;

        if (trackId) {
          const track = await queryOne<YoutubeTrack>(
            "SELECT * FROM youtube_tracks WHERE id = ?",
            [trackId]
          );
          if (!track) {
            return { result: { error: "Track not found." }, mutated: [] };
          }
          return {
            result: { playing: compactTrack(track), source: "playlist" },
            mutated: [],
            clientAction: {
              type: "play_youtube",
              trackId: track.id,
              videoId: track.video_id,
              title: track.title,
              autoplay: true,
            },
          };
        }

        if (url) {
          const yt = parseYoutubeUrl(url);
          if (!yt) {
            return { result: { error: "Invalid YouTube URL." }, mutated: [] };
          }
          if (saveToPlaylist) {
            const saved = await upsertYoutubeTrack(url, titleHint);
            if (saved) {
              return {
                result: {
                  playing: compactTrack(saved.track),
                  saved: true,
                },
                mutated: saved.created ? ["youtube"] : [],
                clientAction: {
                  type: "play_youtube",
                  trackId: saved.track.id,
                  videoId: saved.track.video_id,
                  title: saved.track.title,
                  autoplay: true,
                },
              };
            }
          }
          const finalTitle = titleHint || `YouTube • ${yt.videoId}`;
          return {
            result: {
              playing: { title: finalTitle, videoId: yt.videoId },
              saved: false,
            },
            mutated: [],
            clientAction: {
              type: "play_youtube",
              videoId: yt.videoId,
              title: finalTitle,
              autoplay: true,
            },
          };
        }

        if (query) {
          const tracks = await queryAll<YoutubeTrack>(
            "SELECT * FROM youtube_tracks ORDER BY sort_order ASC, created_at ASC"
          );
          const qLower = query.toLowerCase();
          const savedMatch = tracks.find((t) =>
            t.title.toLowerCase().includes(qLower)
          );
          if (savedMatch) {
            return {
              result: { playing: compactTrack(savedMatch), source: "playlist" },
              mutated: [],
              clientAction: {
                type: "play_youtube",
                trackId: savedMatch.id,
                videoId: savedMatch.video_id,
                title: savedMatch.title,
                autoplay: true,
              },
            };
          }

          try {
            const results = await searchYoutubeVideos(query, 3);
            const top = results[0];
            if (!top) {
              return {
                result: { error: `No YouTube results for "${query}".` },
                mutated: [],
              };
            }
            if (saveToPlaylist) {
              const saved = await upsertYoutubeTrack(top.url, top.title);
              if (saved) {
                return {
                  result: {
                    playing: compactTrack(saved.track),
                    channel: top.channel,
                    saved: true,
                  },
                  mutated: saved.created ? ["youtube"] : [],
                  clientAction: {
                    type: "play_youtube",
                    trackId: saved.track.id,
                    videoId: saved.track.video_id,
                    title: saved.track.title,
                    autoplay: true,
                  },
                };
              }
            }
            return {
              result: {
                playing: {
                  videoId: top.videoId,
                  title: top.title,
                  channel: top.channel,
                },
                saved: false,
              },
              mutated: [],
              clientAction: {
                type: "play_youtube",
                videoId: top.videoId,
                title: top.title,
                autoplay: true,
              },
            };
          } catch (err) {
            return {
              result: {
                error: `YouTube search failed: ${
                  err instanceof Error ? err.message : "network error"
                }`,
              },
              mutated: [],
            };
          }
        }

        return {
          result: { error: "Provide track_id, url, or query." },
          mutated: [],
        };
      }

      return {
        result: { error: `Invalid youtube action: ${action}` },
        mutated: [],
      };
    }

    default:
      return { result: { error: `Unknown tool: ${name}` }, mutated: [] };
  }
}
