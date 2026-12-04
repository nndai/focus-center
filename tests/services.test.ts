import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeAnalytics } from "@/lib/analytics";
import { focusSessions, tasks, withWrite } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";

describe("Analytics & Settings services", () => {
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

  it("computes accurate weekly and monthly analytics", async () => {
    const now = new Date().toISOString();
    await withWrite((db) => {
      db.insert(tasks)
        .values([
          {
            id: "t1",
            title: "Task Mon Done",
            task_date: "2026-11-30",
            scheduled_time: null,
            status: "done",
            reward_claimed: 1,
            sort_order: 1,
            is_deleted: 0,
            created_at: now,
          },
          {
            id: "t2",
            title: "Task Mon Todo",
            task_date: "2026-11-30",
            scheduled_time: "10:00",
            status: "todo",
            reward_claimed: 0,
            sort_order: 2,
            is_deleted: 0,
            created_at: now,
          },
          {
            id: "t3",
            title: "Task Thu Done",
            task_date: "2026-12-03",
            scheduled_time: null,
            status: "done",
            reward_claimed: 1,
            sort_order: 1,
            is_deleted: 0,
            created_at: now,
          },
        ])
        .run();

      db.insert(focusSessions)
        .values({
          id: "fs1",
          session_date: "2026-12-03",
          mode: "focus",
          duration_sec: 1500,
          completed: 1,
          started_at: now,
          ended_at: now,
        })
        .run();
    });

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
