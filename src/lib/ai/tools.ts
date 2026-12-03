import crypto from "node:crypto";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { computeAnalytics } from "@/lib/analytics";
import { getTodayDateStr } from "@/lib/date";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import { awardTaskCompletion, getFarmState } from "@/lib/farm";
import type { DailyNote, MemoryItem, Task } from "@/lib/types";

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
        "Lấy báo cáo thống kê hiệu quả công việc (tuần/tháng), số phiên Pomodoro và trạng thái nông trại Đại-01.",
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
];

export async function executeAiTool(
  name: string,
  rawArgs: Record<string, unknown>
): Promise<{ result: unknown; mutated: string[] }> {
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

    default:
      return { result: { error: `Unknown tool: ${name}` }, mutated: [] };
  }
}
