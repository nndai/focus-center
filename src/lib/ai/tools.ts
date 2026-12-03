import crypto from "node:crypto";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { computeAnalytics } from "@/lib/analytics";
import { getTodayDateStr } from "@/lib/date";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import { awardTaskCompletion, getFarmState } from "@/lib/farm";
import type { DailyNote, MemoryItem, Task, YoutubeTrack } from "@/lib/types";
import { parseYoutubeUrl, searchYoutubeVideos } from "@/lib/youtube";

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
      name: "get_tasks",
      description:
        "Đọc danh sách nhiệm vụ trong cơ sở dữ liệu theo một ngày cụ thể hoặc khoảng ngày (VD: cả tuần hoặc cả tháng).",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Ngày cụ thể YYYY-MM-DD (mặc định là hôm nay).",
          },
          from: {
            type: "string",
            description: "Ngày bắt đầu khoảng YYYY-MM-DD.",
          },
          to: {
            type: "string",
            description: "Ngày kết thúc khoảng YYYY-MM-DD.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_tasks",
      description:
        "Tạo một hoặc nhiều nhiệm vụ mới (hỗ trợ lên lịch nhiệm vụ cho cả tuần cùng lúc).",
      parameters: {
        type: "object",
        properties: {
          tasks: {
            type: "array",
            description: "Danh sách nhiệm vụ cần tạo.",
            items: {
              type: "object",
              properties: {
                title: { type: "string", description: "Tên nhiệm vụ." },
                task_date: {
                  type: "string",
                  description: "Ngày thực hiện YYYY-MM-DD.",
                },
                scheduled_time: {
                  type: ["string", "null"],
                  description: "Giờ hẹn HH:mm (tùy chọn, hoặc null).",
                },
              },
              required: ["title", "task_date"],
            },
          },
        },
        required: ["tasks"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_task",
      description:
        "Cập nhật tiêu đề, ngày, giờ hẹn hoặc trạng thái hoàn thành của một nhiệm vụ theo id.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "ID của nhiệm vụ." },
          title: { type: "string" },
          task_date: { type: "string", description: "YYYY-MM-DD" },
          scheduled_time: { type: ["string", "null"] },
          status: { type: "string", enum: ["todo", "done"] },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_task",
      description: "Xóa mềm một nhiệm vụ theo id.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "ID của nhiệm vụ cần xóa." },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "carry_unfinished_tasks",
      description:
        "Dời các nhiệm vụ chưa hoàn thành từ một ngày cũ sang ngày mới (mặc định sang hôm nay), giữ nguyên lịch sử ngày cũ.",
      parameters: {
        type: "object",
        properties: {
          from_date: { type: "string", description: "YYYY-MM-DD" },
          to_date: {
            type: "string",
            description: "YYYY-MM-DD (mặc định là hôm nay).",
          },
        },
        required: ["from_date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_daily_note",
      description: "Đọc nội dung ghi chú của một ngày cụ thể (mặc định hôm nay).",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_daily_note",
      description: "Ghi thêm hoặc cập nhật ghi chú cho một ngày.",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "YYYY-MM-DD (mặc định hôm nay).",
          },
          content: { type: "string", description: "Nội dung cần lưu." },
          mode: {
            type: "string",
            enum: ["append", "replace"],
            description: "append để nối thêm vào cuối, replace để ghi đè.",
          },
        },
        required: ["content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_memory",
      description:
        "Lưu thông tin cá nhân dài hạn, thói quen, sở thích hoặc ghi nhớ quan trọng của người dùng.",
      parameters: {
        type: "object",
        properties: {
          content: { type: "string" },
          category: { type: "string" },
        },
        required: ["content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_memory",
      description: "Xóa một ghi nhớ dài hạn theo id khi người dùng muốn quên.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_analytics_and_farm",
      description:
        "Lấy báo cáo thống kê hiệu quả công việc (tuần/tháng), số phiên Pomodoro và trạng thái nông trại Milo.",
      parameters: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["week", "month"] },
          date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["period"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_youtube_tracks",
      description:
        "Đọc danh sách các link nhạc YouTube đã lưu trong Focus Center.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_youtube_music",
      description:
        "Tìm kiếm bài hát, playlist hoặc kênh nhạc thật trên YouTube theo từ khóa. Luôn dùng tool này để tìm link thật thay vì tự bịa link YouTube.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Tên bài hát, ca sĩ hoặc thể loại nhạc cần tìm.",
          },
          limit: {
            type: "number",
            description: "Số lượng kết quả tối đa (1-8, mặc định 5).",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_youtube_track",
      description:
        "Thêm một link nhạc YouTube vào danh sách nhạc đã lưu. Có thể bật phát ngay nếu play_now = true.",
      parameters: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "Link YouTube hợp lệ (watch, youtu.be, live, hoặc videoId).",
          },
          title: {
            type: "string",
            description: "Tên bài nhạc / kênh nhạc gợi nhớ.",
          },
          play_now: {
            type: "boolean",
            description: "Nếu true sẽ phát ngay bài vừa thêm trên trình phát YouTube.",
          },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_youtube_track",
      description: "Xóa một bài nhạc khỏi danh sách nhạc YouTube đã lưu theo id.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "ID của bài nhạc cần xóa." },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "play_youtube_music",
      description:
        "Bật phát nhạc ngay trên trình phát YouTube của Focus Center. Có thể truyền track_id (bài có sẵn), url (link YouTube cụ thể), hoặc query (tên bài/thể loại để tự tìm link YouTube thật rồi phát).",
      parameters: {
        type: "object",
        properties: {
          track_id: {
            type: "string",
            description: "ID của bài nhạc đã lưu trong danh sách.",
          },
          url: {
            type: "string",
            description: "Link YouTube cụ thể muốn phát ngay.",
          },
          title: {
            type: "string",
            description: "Tên bài nhạc (khi truyền url).",
          },
          query: {
            type: "string",
            description:
              "Từ khóa tìm nhạc (VD: 'lofi mưa đêm', 'Sơn Tùng', 'piano tập trung'). Tool sẽ tự tìm bài khớp hoặc search YouTube thật.",
          },
          save_to_playlist: {
            type: "boolean",
            description:
              "Lưu bài vừa tìm/chọn vào danh sách nhạc (mặc định true).",
          },
        },
      },
    },
  },
];

/**
 * Inserts a YouTube track if its `video_id` is not already saved.
 */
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
  const created = await queryOne<YoutubeTrack>(
    "SELECT * FROM youtube_tracks WHERE id = ?",
    [id]
  );
  return created ? { track: created, created: true } : null;
}

/**
 * Executes an AI DB/YouTube tool call and returns mutated tables plus optional client actions.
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

  switch (name) {
    case "get_tasks": {
      const from = typeof rawArgs.from === "string" ? rawArgs.from : null;
      const to = typeof rawArgs.to === "string" ? rawArgs.to : null;
      if (from && to) {
        const tasks = await queryAll<Task>(
          `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date >= ? AND task_date <= ?
           ORDER BY task_date ASC, sort_order ASC`,
          [from, to]
        );
        return { result: { tasks }, mutated: [] };
      }
      const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
      const tasks = await queryAll<Task>(
        `SELECT * FROM tasks WHERE is_deleted = 0 AND task_date = ?
         ORDER BY sort_order ASC, created_at ASC`,
        [date]
      );
      return { result: { date, tasks }, mutated: [] };
    }

    case "create_tasks": {
      const items = Array.isArray(rawArgs.tasks)
        ? (rawArgs.tasks as Array<{
            title: string;
            task_date?: string;
            scheduled_time?: string | null;
          }>)
        : [];
      const created: Task[] = [];
      for (const item of items) {
        if (!item?.title?.trim()) continue;
        const taskDate = item.task_date || today;
        const maxRow = await queryOne<{ max_order: number | null }>(
          "SELECT MAX(sort_order) AS max_order FROM tasks WHERE task_date = ?",
          [taskDate]
        );
        const id = crypto.randomUUID();
        await runMutation(
          `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
           VALUES (?, ?, ?, ?, 'todo', 0, NULL, ?, 0, ?, NULL)`,
          [
            id,
            item.title.trim(),
            taskDate,
            item.scheduled_time ?? null,
            (maxRow?.max_order ?? 0) + 1,
            now,
          ]
        );
        const row = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
          id,
        ]);
        if (row) created.push(row);
      }
      return { result: { createdCount: created.length, tasks: created }, mutated: ["tasks"] };
    }

    case "update_task": {
      const id = String(rawArgs.id ?? "");
      const existing = await queryOne<Task>(
        "SELECT * FROM tasks WHERE id = ? AND is_deleted = 0",
        [id]
      );
      if (!existing) {
        return { result: { error: "Không tìm thấy nhiệm vụ." }, mutated: [] };
      }

      const nextTitle =
        typeof rawArgs.title === "string" ? rawArgs.title.trim() : existing.title;
      const nextDate =
        typeof rawArgs.task_date === "string"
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

      let rewardClaimed = existing.reward_claimed;
      let completedAt = existing.completed_at;
      const mutated = ["tasks"];

      if (nextStatus === "done" && existing.status !== "done") {
        completedAt = now;
        if (existing.reward_claimed === 0) {
          rewardClaimed = 1;
          await awardTaskCompletion();
          mutated.push("farm");
        }
      } else if (nextStatus === "todo") {
        completedAt = null;
      }

      await runMutation(
        `UPDATE tasks
         SET title = ?, task_date = ?, scheduled_time = ?, status = ?, reward_claimed = ?, completed_at = ?
         WHERE id = ?`,
        [
          nextTitle,
          nextDate,
          nextTime,
          nextStatus,
          rewardClaimed,
          completedAt,
          id,
        ]
      );
      const updated = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
        id,
      ]);
      return { result: { task: updated }, mutated };
    }

    case "delete_task": {
      const id = String(rawArgs.id ?? "");
      await runMutation("UPDATE tasks SET is_deleted = 1 WHERE id = ?", [id]);
      return { result: { ok: true, id }, mutated: ["tasks"] };
    }

    case "carry_unfinished_tasks": {
      const fromDate = String(rawArgs.from_date ?? "");
      const toDate =
        typeof rawArgs.to_date === "string" ? rawArgs.to_date : today;
      const unfinished = await queryAll<Task>(
        `SELECT y.* FROM tasks y
         WHERE y.is_deleted = 0 AND y.task_date = ? AND y.status = 'todo'
           AND NOT EXISTS (
             SELECT 1 FROM tasks c WHERE c.carried_from_id = y.id AND c.is_deleted = 0
           )`,
        [fromDate]
      );
      const carried: Task[] = [];
      for (const item of unfinished) {
        const id = crypto.randomUUID();
        await runMutation(
          `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, carried_from_id, sort_order, is_deleted, created_at, completed_at)
           VALUES (?, ?, ?, ?, 'todo', 0, ?, ?, 0, ?, NULL)`,
          [
            id,
            item.title,
            toDate,
            item.scheduled_time,
            item.id,
            item.sort_order,
            now,
          ]
        );
        const row = await queryOne<Task>("SELECT * FROM tasks WHERE id = ?", [
          id,
        ]);
        if (row) carried.push(row);
      }
      return {
        result: { carriedCount: carried.length, tasks: carried },
        mutated: carried.length > 0 ? ["tasks"] : [],
      };
    }

    case "get_daily_note": {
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

    case "save_daily_note": {
      const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
      const content = String(rawArgs.content ?? "");
      const mode = rawArgs.mode === "replace" ? "replace" : "append";
      const existing = await queryOne<DailyNote>(
        "SELECT * FROM daily_notes WHERE note_date = ?",
        [date]
      );
      const finalContent =
        mode === "append" && existing?.content
          ? `${existing.content}\n${content}`
          : content;

      await runMutation(
        `INSERT INTO daily_notes (id, note_date, content, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(note_date) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
        [crypto.randomUUID(), date, finalContent, now]
      );
      return {
        result: { date, content: finalContent },
        mutated: ["notes"],
      };
    }

    case "save_memory": {
      const content = String(rawArgs.content ?? "").trim();
      const category =
        typeof rawArgs.category === "string" ? rawArgs.category : "general";
      if (!content) {
        return { result: { error: "Nội dung rỗng." }, mutated: [] };
      }
      const id = crypto.randomUUID();
      await runMutation(
        `INSERT INTO memories (id, content, category, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [id, content, category, now, now]
      );
      return { result: { id, content, category }, mutated: ["memories"] };
    }

    case "delete_memory": {
      const id = String(rawArgs.id ?? "");
      await runMutation("DELETE FROM memories WHERE id = ?", [id]);
      return { result: { ok: true, id }, mutated: ["memories"] };
    }

    case "get_analytics_and_farm": {
      const period = rawArgs.period === "month" ? "month" : "week";
      const date = typeof rawArgs.date === "string" ? rawArgs.date : today;
      const [report, farm] = await Promise.all([
        computeAnalytics(period, date),
        getFarmState(),
      ]);
      return { result: { report, farm }, mutated: [] };
    }

    case "get_youtube_tracks": {
      const tracks = await queryAll<YoutubeTrack>(
        "SELECT * FROM youtube_tracks ORDER BY sort_order ASC, created_at ASC"
      );
      return { result: { count: tracks.length, tracks }, mutated: [] };
    }

    case "search_youtube_music": {
      const query = String(rawArgs.query ?? "").trim();
      const limit =
        typeof rawArgs.limit === "number" && Number.isFinite(rawArgs.limit)
          ? rawArgs.limit
          : 5;
      if (!query) {
        return { result: { error: "Vui lòng nhập từ khóa tìm nhạc." }, mutated: [] };
      }
      try {
        const results = await searchYoutubeVideos(query, limit);
        return {
          result: { query, count: results.length, results },
          mutated: [],
        };
      } catch (err) {
        return {
          result: {
            error: `Không tìm được nhạc trên YouTube: ${
              err instanceof Error ? err.message : "Lỗi mạng"
            }`,
          },
          mutated: [],
        };
      }
    }

    case "add_youtube_track": {
      const url = String(rawArgs.url ?? "").trim();
      const title =
        typeof rawArgs.title === "string" ? rawArgs.title.trim() : undefined;
      const playNow = Boolean(rawArgs.play_now);
      const saved = await upsertYoutubeTrack(url, title);
      if (!saved) {
        return {
          result: { error: "Link YouTube không đúng định dạng." },
          mutated: [],
        };
      }
      return {
        result: {
          track: saved.track,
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

    case "delete_youtube_track": {
      const id = String(rawArgs.id ?? "").trim();
      if (!id) {
        return { result: { error: "Thiếu ID bài nhạc." }, mutated: [] };
      }
      await runMutation("DELETE FROM youtube_tracks WHERE id = ?", [id]);
      return { result: { ok: true, id }, mutated: ["youtube"] };
    }

    case "play_youtube_music": {
      const trackId =
        typeof rawArgs.track_id === "string" ? rawArgs.track_id.trim() : "";
      const url = typeof rawArgs.url === "string" ? rawArgs.url.trim() : "";
      const titleHint =
        typeof rawArgs.title === "string" ? rawArgs.title.trim() : "";
      const query =
        typeof rawArgs.query === "string" ? rawArgs.query.trim() : "";
      const saveToPlaylist = rawArgs.save_to_playlist !== false;

      // 1. Play existing track by ID
      if (trackId) {
        const track = await queryOne<YoutubeTrack>(
          "SELECT * FROM youtube_tracks WHERE id = ?",
          [trackId]
        );
        if (!track) {
          return {
            result: { error: "Không tìm thấy bài nhạc trong danh sách." },
            mutated: [],
          };
        }
        return {
          result: { playing: track, source: "playlist" },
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

      // 2. Play by direct URL
      if (url) {
        const yt = parseYoutubeUrl(url);
        if (!yt) {
          return {
            result: { error: "Link YouTube không hợp lệ." },
            mutated: [],
          };
        }
        if (saveToPlaylist) {
          const saved = await upsertYoutubeTrack(url, titleHint);
          if (saved) {
            return {
              result: {
                playing: saved.track,
                savedToPlaylist: true,
                alreadyExisted: !saved.created,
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
            playing: {
              title: finalTitle,
              video_id: yt.videoId,
              youtube_url: yt.normalizedUrl,
            },
            savedToPlaylist: false,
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

      // 3. Play by search query: check saved tracks first, then search YouTube live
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
            result: { playing: savedMatch, source: "playlist" },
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
              result: {
                error: `Không tìm thấy video YouTube nào cho "${query}".`,
              },
              mutated: [],
            };
          }
          if (saveToPlaylist) {
            const saved = await upsertYoutubeTrack(top.url, top.title);
            if (saved) {
              return {
                result: {
                  playing: saved.track,
                  channel: top.channel,
                  duration: top.duration,
                  source: "youtube_search",
                  savedToPlaylist: true,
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
              playing: top,
              source: "youtube_search",
              savedToPlaylist: false,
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
              error: `Không thể tìm nhạc trên YouTube: ${
                err instanceof Error ? err.message : "Lỗi mạng"
              }`,
            },
            mutated: [],
          };
        }
      }

      return {
        result: {
          error: "Cần truyền track_id, url hoặc query để bật nhạc.",
        },
        mutated: [],
      };
    }

    default:
      return { result: { error: `Unknown tool: ${name}` }, mutated: [] };
  }
}
