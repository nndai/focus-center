import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeAnalytics } from "@/lib/analytics";
import { runMutation } from "@/lib/db";
import {
  awardPomodoroCompletion,
  awardTaskCompletion,
  getFarmState,
} from "@/lib/farm";
import { getSetting, setSetting } from "@/lib/settings";

describe("Farm, Analytics & Settings services", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-services-test-"));
  const testDbPath = path.join(tmpDir, "services.db");

  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    globalThis.__focusCenterDbPromise = undefined;
  });

  afterAll(() => {
    globalThis.__focusCenterDbPromise = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("persists and reads JSON settings", async () => {
    await setSetting("owner_name", "Đại Dev");
    const name = await getSetting("owner_name", "Fallback");
    expect(name).toBe("Đại Dev");
  });

  it("awards weighted random task and pomodoro rewards", async () => {
    const initial = await getFarmState();
    const { farm: afterTask, reward: taskReward } = await awardTaskCompletion("wheat");
    expect(afterTask.seeds).toBe(initial.seeds + (taskReward.seeds?.amount ?? 0));
    expect(afterTask.wood).toBe(initial.wood + (taskReward.wood ?? 0));

    const { farm: afterPomo, reward: pomoReward } = await awardPomodoroCompletion();
    expect(afterPomo.feed).toBe(afterTask.feed + (pomoReward.feed ?? 0));
    expect(afterPomo.energy).toBe(
      Math.min(100, afterTask.energy + (pomoReward.energy ?? 15))
    );
  });

  it("computes accurate weekly and monthly analytics", async () => {
    const now = new Date().toISOString();
    await runMutation(
      `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, sort_order, is_deleted, created_at)
       VALUES
       ('t1', 'Task Mon Done', '2026-11-30', NULL, 'done', 1, 1, 0, ?),
       ('t2', 'Task Mon Todo', '2026-11-30', '10:00', 'todo', 0, 2, 0, ?),
       ('t3', 'Task Thu Done', '2026-12-03', NULL, 'done', 1, 1, 0, ?)`,
      [now, now, now]
    );
    await runMutation(
      `INSERT INTO focus_sessions (id, session_date, mode, duration_sec, completed, started_at, ended_at)
       VALUES ('fs1', '2026-12-03', 'focus', 1500, 1, ?, ?)`,
      [now, now]
    );

    const weekReport = await computeAnalytics("week", "2026-12-03");
    expect(weekReport.from).toBe("2026-11-30");
    expect(weekReport.to).toBe("2026-12-06");
    expect(weekReport.totalTasks).toBe(3);
    expect(weekReport.completedTasks).toBe(2);
    expect(weekReport.unfinishedTasks).toBe(1);
    expect(weekReport.completionRate).toBe(67);
    expect(weekReport.focusSessionsCount).toBe(1);
    expect(weekReport.focusMinutesTotal).toBe(25);
    expect(weekReport.bestDay?.date).toBe("2026-12-03");

    const monthReport = await computeAnalytics("month", "2026-12-03");
    expect(monthReport.from).toBe("2026-12-01");
    expect(monthReport.to).toBe("2026-12-31");
    expect(monthReport.totalTasks).toBe(1);
    expect(monthReport.completedTasks).toBe(1);
    expect(monthReport.completionRate).toBe(100);
  });
});
