import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executeAiTool } from "@/lib/ai/tools";
import type { Task } from "@/lib/types";

describe("AI Silent DB CRUD Tools", () => {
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

  it("creates weekly batch tasks and reads them by date range", async () => {
    const createRes = await executeAiTool("create_tasks", {
      tasks: [
        { title: "Học System Design", task_date: "2026-12-01", scheduled_time: "09:00" },
        { title: "Code Focus Center", task_date: "2026-12-03", scheduled_time: "14:00" },
        { title: "Tổng kết tuần", task_date: "2026-12-06" },
      ],
    });
    expect(createRes.mutated).toContain("tasks");
    const created = (createRes.result as { tasks: Task[] }).tasks;
    expect(created).toHaveLength(3);

    const readRes = await executeAiTool("get_tasks", {
      from: "2026-11-30",
      to: "2026-12-06",
    });
    const list = (readRes.result as { tasks: Task[] }).tasks;
    expect(list).toHaveLength(3);
  });

  it("updates task status to done with farm reward and soft-deletes task", async () => {
    const readRes = await executeAiTool("get_tasks", { date: "2026-12-03" });
    const list = (readRes.result as { tasks: Task[] }).tasks;
    const taskId = list[0].id;

    const updateRes = await executeAiTool("update_task", {
      id: taskId,
      status: "done",
    });
    expect(updateRes.mutated).toEqual(expect.arrayContaining(["tasks", "farm"]));
    const updatedTask = (updateRes.result as { task: Task }).task;
    expect(updatedTask.status).toBe("done");
    expect(updatedTask.reward_claimed).toBe(1);

    const delRes = await executeAiTool("delete_task", { id: taskId });
    expect(delRes.mutated).toContain("tasks");

    const afterDel = await executeAiTool("get_tasks", { date: "2026-12-03" });
    expect((afterDel.result as { tasks: Task[] }).tasks).toHaveLength(0);
  });

  it("saves and appends daily notes, memories, and reads analytics+farm", async () => {
    await executeAiTool("save_daily_note", {
      date: "2026-12-03",
      content: "Ý tưởng 1",
      mode: "replace",
    });
    const noteAppend = await executeAiTool("save_daily_note", {
      date: "2026-12-03",
      content: "Ý tưởng 2",
      mode: "append",
    });
    expect(noteAppend.mutated).toContain("notes");
    expect((noteAppend.result as { content: string }).content).toBe(
      "Ý tưởng 1\nÝ tưởng 2"
    );

    const mem = await executeAiTool("save_memory", {
      content: "Thích làm việc sâu vào buổi sáng",
      category: "habit",
    });
    const memId = (mem.result as { id: string }).id;
    expect(memId).toBeTruthy();

    const stats = await executeAiTool("get_analytics_and_farm", {
      period: "week",
      date: "2026-12-03",
    });
    const resObj = stats.result as {
      report: { totalTasks: number };
      farm: { seeds: number };
    };
    expect(resObj.report.totalTasks).toBeGreaterThanOrEqual(2);
    expect(resObj.farm.seeds).toBeGreaterThanOrEqual(4);

    await executeAiTool("delete_memory", { id: memId });
  });

  it("adds, lists, plays, and deletes YouTube tracks via AI tools", async () => {
    const added = await executeAiTool("add_youtube_track", {
      url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
      title: "Lofi Chill Night",
      play_now: true,
    });
    expect(added.mutated).toContain("youtube");
    expect(added.clientAction?.type).toBe("play_youtube");
    expect(added.clientAction?.videoId).toBe("jfKfPfyJRdk");

    const listed = await executeAiTool("get_youtube_tracks", {});
    const tracks = (listed.result as { tracks: Array<{ id: string; video_id: string }> }).tracks;
    expect(tracks.some((t) => t.video_id === "jfKfPfyJRdk")).toBe(true);

    const played = await executeAiTool("play_youtube_music", {
      query: "Lofi Chill",
    });
    expect(played.clientAction?.type).toBe("play_youtube");
    expect(played.clientAction?.videoId).toBe("jfKfPfyJRdk");
    expect(played.clientAction?.autoplay).toBe(true);

    const trackId = tracks.find((t) => t.video_id === "jfKfPfyJRdk")!.id;
    const deleted = await executeAiTool("delete_youtube_track", { id: trackId });
    expect(deleted.mutated).toContain("youtube");
  });
});
