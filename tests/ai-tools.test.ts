import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executeAiTool, getToolStatusLabel } from "@/lib/ai/tools";

interface CompactTask {
  id: string;
  title: string;
  date: string;
  time?: string;
  status: string;
}

describe("Consolidated AI Tools (5 compact English tools)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-ai-tools-"));
  const testDbPath = path.join(tmpDir, "ai-tools.db");

  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    globalThis.__focusCenterDbPromise = undefined;
  });

  afterAll(() => {
    globalThis.__focusCenterDbPromise = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("creates, lists (with status filter), updates, and batch-deletes tasks", async () => {
    const createRes = await executeAiTool("tasks", {
      action: "create",
      tasks: [
        { title: "Học System Design", task_date: "2026-12-01", scheduled_time: "09:00" },
        { title: "Code Focus Center", task_date: "2026-12-03", scheduled_time: "14:00" },
        { title: "Tổng kết tuần", task_date: "2026-12-06" },
      ],
    });
    expect(createRes.mutated).toContain("tasks");
    const created = (createRes.result as { tasks: CompactTask[] }).tasks;
    expect(created).toHaveLength(3);

    const readRes = await executeAiTool("tasks", {
      action: "list",
      from: "2026-11-30",
      to: "2026-12-06",
    });
    const list = (readRes.result as { tasks: CompactTask[] }).tasks;
    expect(list).toHaveLength(3);

    const taskId = list[1].id;
    const updateRes = await executeAiTool("tasks", {
      action: "update",
      id: taskId,
      status: "done",
    });
    expect(updateRes.mutated).toContain("tasks");
    expect((updateRes.result as { task: CompactTask }).task.status).toBe("done");

    const todoOnly = await executeAiTool("tasks", {
      action: "list",
      from: "2026-11-30",
      to: "2026-12-06",
      status: "todo",
    });
    expect((todoOnly.result as { tasks: CompactTask[] }).tasks).toHaveLength(2);

    const delRes = await executeAiTool("tasks", {
      action: "delete",
      ids: [taskId],
    });
    expect(delRes.mutated).toContain("tasks");

    const afterDel = await executeAiTool("tasks", {
      action: "list",
      date: "2026-12-03",
    });
    expect((afterDel.result as { tasks: CompactTask[] }).tasks).toHaveLength(0);
  });

  it("saves/reads notes, full memory CRUD (save/list/update/delete), and analytics", async () => {
    await executeAiTool("notes", {
      action: "save",
      date: "2026-12-03",
      content: "Ý tưởng 1",
      mode: "replace",
    });
    const noteAppend = await executeAiTool("notes", {
      action: "save",
      date: "2026-12-03",
      content: "Ý tưởng 2",
      mode: "append",
    });
    expect(noteAppend.mutated).toContain("notes");
    expect((noteAppend.result as { content: string }).content).toBe(
      "Ý tưởng 1\nÝ tưởng 2"
    );

    const mem = await executeAiTool("memory", {
      action: "save",
      content: "Thích làm việc sâu vào buổi sáng",
      category: "habit",
    });
    const memId = (mem.result as { id: string }).id;
    expect(memId).toBeTruthy();

    const updatedMem = await executeAiTool("memory", {
      action: "update",
      id: memId,
      content: "Thích làm việc sâu từ 8h đến 11h sáng",
      category: "habit",
    });
    expect(updatedMem.mutated).toContain("memories");

    const memList = await executeAiTool("memory", {
      action: "list",
      category: "habit",
    });
    expect(
      (memList.result as { memories: Array<{ id: string; content: string }> }).memories[0].content
    ).toContain("8h đến 11h");

    const stats = await executeAiTool("analytics", {
      period: "week",
      date: "2026-12-03",
    });
    expect((stats.result as { totalTasks: number }).totalTasks).toBeGreaterThanOrEqual(2);

    await executeAiTool("memory", { action: "delete", id: memId });
  });

  it("plays YouTube without saving by default, and supports explicit add/list/delete", async () => {
    // Playing a URL without save_to_playlist should NOT mutate youtube_tracks
    const playOnly = await executeAiTool("youtube", {
      action: "play",
      url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
      title: "Synthwave Test",
    });
    expect(playOnly.mutated).toHaveLength(0);
    expect(playOnly.clientAction?.type).toBe("play_youtube");
    expect(playOnly.clientAction?.videoId).toBe("4xDzrJKXOOY");
    expect((playOnly.result as { saved: boolean }).saved).toBe(false);

    const listedEmpty = await executeAiTool("youtube", { action: "list" });
    expect((listedEmpty.result as { count: number }).count).toBe(0);

    // Explicit add saves to playlist
    const added = await executeAiTool("youtube", {
      action: "add",
      url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
      title: "Synthwave Saved",
      play_now: true,
    });
    expect(added.mutated).toContain("youtube");
    expect(added.clientAction?.videoId).toBe("4xDzrJKXOOY");

    const listed = await executeAiTool("youtube", { action: "list" });
    const tracks = (listed.result as { tracks: Array<{ id: string; videoId: string }> }).tracks;
    expect(tracks).toHaveLength(1);

    const deleted = await executeAiTool("youtube", {
      action: "delete",
      id: tracks[0].id,
    });
    expect(deleted.mutated).toContain("youtube");
  });

  it("returns accurate Vietnamese SSE labels for tool + action pairs", () => {
    expect(getToolStatusLabel("tasks", { action: "create" }, "vi")).toBe("Đang tạo nhiệm vụ");
    expect(getToolStatusLabel("youtube", { action: "play" }, "vi")).toBe("Đang phát nhạc YouTube");
    expect(getToolStatusLabel("memory", { action: "update" }, "vi")).toBe("Đang cập nhật ghi nhớ");
    expect(getToolStatusLabel("analytics", { period: "week" }, "vi")).toBe("Đang xem thống kê");
  });

  it("enforces memory cap (auto-prunes oldest), memory char limit, and note date range limit", async () => {
    process.env.AI_MAX_MEMORIES = "2";
    const m1 = await executeAiTool("memory", {
      action: "save",
      content: "Memory 1",
      category: "habit",
    });
    const m2 = await executeAiTool("memory", {
      action: "save",
      content: "Memory 2",
      category: "habit",
    });
    const m3 = await executeAiTool("memory", {
      action: "save",
      content: "A".repeat(250),
      category: "goal",
    });
    expect((m1.result as { ok: boolean }).ok).toBe(true);
    expect((m2.result as { ok: boolean }).ok).toBe(true);
    expect((m3.result as { content: string }).content).toHaveLength(200);

    const listed = await executeAiTool("memory", { action: "list" });
    expect((listed.result as { count: number }).count).toBe(2);

    const longRange = await executeAiTool("notes", {
      action: "get",
      from: "2026-01-01",
      to: "2026-03-01",
    });
    expect((longRange.result as { error: string }).error).toContain("31");
  });
});
