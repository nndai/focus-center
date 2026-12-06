import crypto from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  max,
  notInArray,
} from "drizzle-orm";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { computeAnalytics } from "@/lib/analytics";
import { getTodayDateStr } from "@/lib/date";
import {
  dailyNotes,
  getDb,
  memories,
  tasks,
  withWrite,
  youtubeTracks,
} from "@/lib/db";
import { getAppConfig } from "@/lib/settings";
import type { MemoryItem, Task, YoutubeTrack } from "@/lib/types";
import type { Locale } from "@/lib/i18n/types";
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
  args: Record<string, unknown>,
  locale: Locale = "en"
): string {
  const action = typeof args.action === "string" ? args.action : "";
  if (locale === "vi") {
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

  switch (name) {
    case "tasks":
      if (action === "create") return "Creating tasks";
      if (action === "update") return "Updating task";
      if (action === "delete") return "Deleting tasks";
      if (action === "carry") return "Moving tasks";
      return "Reading tasks";
    case "notes":
      return action === "save" ? "Saving notes" : "Reading notes";
    case "memory":
      if (action === "save") return "Saving memory";
      if (action === "update") return "Updating memory";
      if (action === "delete") return "Deleting memory";
      return "Reading memories";
    case "analytics":
      return "Checking analytics";
    case "youtube":
      if (action === "search") return "Searching YouTube";
      if (action === "play") return "Playing YouTube track";
      if (action === "add") return "Adding YouTube track";
      if (action === "delete") return "Removing YouTube track";
      return "Reading playlist";
    default:
      return `Running ${name}`;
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

  const db = await getDb();
  const existing = db
    .select()
    .from(youtubeTracks)
    .where(eq(youtubeTracks.video_id, yt.videoId))
    .get();
  if (existing) {
    return { track: existing, created: false };
  }

  const maxRow = db
    .select({ maxOrder: max(youtubeTracks.sort_order) })
    .from(youtubeTracks)
    .get();
  const id = crypto.randomUUID();
  const title = (titleHint?.trim() || `YouTube • ${yt.videoId}`).slice(0, 120);
  const now = new Date().toISOString();

  const track = await withWrite((writeDb) => {
    writeDb
      .insert(youtubeTracks)
      .values({
        id,
        title,
        youtube_url: yt.normalizedUrl,
        video_id: yt.videoId,
        sort_order: (maxRow?.maxOrder ?? 0) + 1,
        created_at: now,
      })
      .run();
    return writeDb
      .select()
      .from(youtubeTracks)
      .where(eq(youtubeTracks.id, id))
      .get();
  });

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
  const appConfig = await getAppConfig();
  const today = getTodayDateStr(new Date(), appConfig.dayResetHour);
  const now = new Date().toISOString();
  const action = typeof rawArgs.action === "string" ? rawArgs.action : "";
  const db = await getDb();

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

        const conditions = [eq(tasks.is_deleted, 0)];
        if (from && to) {
          conditions.push(gte(tasks.task_date, from), lte(tasks.task_date, to));
        } else {
          conditions.push(eq(tasks.task_date, date));
        }
        if (statusFilter) {
          conditions.push(eq(tasks.status, statusFilter));
        }

        const taskList = db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(asc(tasks.task_date), asc(tasks.sort_order), asc(tasks.created_at))
          .all();

        return {
          result: { count: taskList.length, tasks: taskList.map(compactTask) },
          mutated: [],
        };
      }

      if (action === "create") {
        const inputTasks = (Array.isArray(rawArgs.tasks) ? rawArgs.tasks : []).slice(
          0,
          MAX_TASKS_CREATE_BATCH
        );
        const created = await withWrite((writeDb) => {
          const rows: Task[] = [];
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
            const maxRow = writeDb
              .select({ maxOrder: max(tasks.sort_order) })
              .from(tasks)
              .where(eq(tasks.task_date, taskDate))
              .get();
            const sortOrder = (maxRow?.maxOrder ?? 0) + 1;
            writeDb
              .insert(tasks)
              .values({
                id,
                title,
                task_date: taskDate,
                scheduled_time: scheduledTime,
                status: "todo",
                reward_claimed: 0,
                carried_from_id: null,
                sort_order: sortOrder,
                is_deleted: 0,
                created_at: now,
                completed_at: null,
              })
              .run();
            const row = writeDb
              .select()
              .from(tasks)
              .where(eq(tasks.id, id))
              .get();
            if (row) rows.push(row);
          }
          return rows;
        });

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
        const existing = db
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, id), eq(tasks.is_deleted, 0)))
          .get();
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

        const updated = await withWrite((writeDb) => {
          writeDb
            .update(tasks)
            .set({
              title: nextTitle,
              task_date: nextDate,
              scheduled_time: nextTime,
              status: nextStatus,
              completed_at: completedAt,
            })
            .where(eq(tasks.id, id))
            .run();
          return writeDb.select().from(tasks).where(eq(tasks.id, id)).get();
        });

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
        await withWrite((writeDb) => {
          writeDb
            .update(tasks)
            .set({ is_deleted: 1 })
            .where(inArray(tasks.id, ids))
            .run();
        });
        return { result: { ok: true, deleted: ids.length }, mutated: ["tasks"] };
      }

      if (action === "carry") {
        const fromDate = String(rawArgs.from_date ?? "");
        const toDate =
          typeof rawArgs.to_date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.to_date)
            ? rawArgs.to_date
            : today;

        const carriedRows = db
          .select({ carriedFromId: tasks.carried_from_id })
          .from(tasks)
          .where(and(isNotNull(tasks.carried_from_id), eq(tasks.is_deleted, 0)))
          .all()
          .map((r) => r.carriedFromId)
          .filter((v): v is string => Boolean(v));

        const carryConditions = [
          eq(tasks.task_date, fromDate),
          eq(tasks.status, "todo"),
          eq(tasks.is_deleted, 0),
        ];
        if (carriedRows.length > 0) {
          carryConditions.push(notInArray(tasks.id, carriedRows));
        }

        const unfinished = db
          .select()
          .from(tasks)
          .where(and(...carryConditions))
          .all();

        const carried = await withWrite((writeDb) => {
          const rows: Task[] = [];
          for (const item of unfinished) {
            const newId = crypto.randomUUID();
            writeDb
              .insert(tasks)
              .values({
                id: newId,
                title: item.title,
                task_date: toDate,
                scheduled_time: item.scheduled_time,
                status: "todo",
                reward_claimed: 0,
                carried_from_id: item.id,
                sort_order: item.sort_order,
                is_deleted: 0,
                created_at: now,
                completed_at: null,
              })
              .run();
            const row = writeDb
              .select()
              .from(tasks)
              .where(eq(tasks.id, newId))
              .get();
            if (row) rows.push(row);
          }
          return rows;
        });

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
          const rows = db
            .select()
            .from(dailyNotes)
            .where(and(gte(dailyNotes.note_date, from), lte(dailyNotes.note_date, to)))
            .orderBy(asc(dailyNotes.note_date))
            .all();
          return {
            result: {
              notes: rows.map((n) => ({ date: n.note_date, content: n.content })),
            },
            mutated: [],
          };
        }
        const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
        const note = db
          .select()
          .from(dailyNotes)
          .where(eq(dailyNotes.note_date, date))
          .get();
        return {
          result: { date, content: note?.content ?? "" },
          mutated: [],
        };
      }

      if (action === "save") {
        const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
        const content = String(rawArgs.content ?? "").slice(0, MAX_NOTE_SAVE_CHARS);
        const mode = rawArgs.mode === "replace" ? "replace" : "append";
        const existing = db
          .select()
          .from(dailyNotes)
          .where(eq(dailyNotes.note_date, date))
          .get();
        const nextContent =
          mode === "append" && existing?.content
            ? `${existing.content}\n${content}`
            : content;

        await withWrite((writeDb) => {
          writeDb
            .insert(dailyNotes)
            .values({
              id: crypto.randomUUID(),
              note_date: date,
              content: nextContent,
              updated_at: now,
            })
            .onConflictDoUpdate({
              target: dailyNotes.note_date,
              set: { content: nextContent, updated_at: now },
            })
            .run();
        });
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
          ? db
              .select()
              .from(memories)
              .where(eq(memories.category, category))
              .orderBy(desc(memories.updated_at))
              .limit(40)
              .all()
          : db
              .select()
              .from(memories)
              .orderBy(desc(memories.updated_at))
              .limit(40)
              .all();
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
        const countRow = db.select({ cnt: count() }).from(memories).get();
        const currentCount = countRow?.cnt ?? 0;

        const id = crypto.randomUUID();
        await withWrite((writeDb) => {
          if (currentCount >= limits.maxMemories) {
            const excess = currentCount - limits.maxMemories + 1;
            const oldest = writeDb
              .select({ id: memories.id })
              .from(memories)
              .orderBy(asc(memories.updated_at), asc(memories.created_at))
              .limit(excess)
              .all();
            if (oldest.length > 0) {
              writeDb
                .delete(memories)
                .where(inArray(memories.id, oldest.map((r) => r.id)))
                .run();
            }
          }
          writeDb
            .insert(memories)
            .values({
              id,
              content,
              category,
              created_at: now,
              updated_at: now,
            })
            .run();
        });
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
        const existing = db
          .select()
          .from(memories)
          .where(eq(memories.id, id))
          .get();
        if (!existing) {
          return { result: { error: "Memory not found." }, mutated: [] };
        }
        const nextCategory =
          typeof rawArgs.category === "string" && rawArgs.category.trim()
            ? rawArgs.category.trim()
            : existing.category;
        const nextContent = content || existing.content;
        await withWrite((writeDb) => {
          writeDb
            .update(memories)
            .set({ content: nextContent, category: nextCategory, updated_at: now })
            .where(eq(memories.id, id))
            .run();
        });
        return {
          result: { ok: true, id, category: nextCategory, content: nextContent },
          mutated: ["memories"],
        };
      }

      if (action === "delete") {
        const id = String(rawArgs.id ?? "").trim();
        await withWrite((writeDb) => {
          writeDb.delete(memories).where(eq(memories.id, id)).run();
        });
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
        const tracks = db
          .select()
          .from(youtubeTracks)
          .orderBy(asc(youtubeTracks.sort_order), asc(youtubeTracks.created_at))
          .all();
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
        await withWrite((writeDb) => {
          writeDb.delete(youtubeTracks).where(eq(youtubeTracks.id, id)).run();
        });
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
          const track = db
            .select()
            .from(youtubeTracks)
            .where(eq(youtubeTracks.id, trackId))
            .get();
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
          const tracks = db
            .select()
            .from(youtubeTracks)
            .orderBy(asc(youtubeTracks.sort_order), asc(youtubeTracks.created_at))
            .all();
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
