import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { queryAll, queryOne, runMutation } from "@/lib/db";
import type { FarmState, Task } from "@/lib/types";

describe("Portable SQLite (sql.js) layer", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "focus-center-test-"));
  const testDbPath = path.join(tmpDir, "test.db");

  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    globalThis.__focusCenterDbPromise = undefined;
  });

  afterAll(() => {
    globalThis.__focusCenterDbPromise = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("initializes schema and seeds farm_state", async () => {
    const farm = await queryOne<FarmState>(
      "SELECT * FROM farm_state WHERE id = 'main'"
    );
    expect(farm).not.toBeNull();
    expect(farm?.name).toBe("Đại-01");
    expect(farm?.level).toBe(1);
    expect(fs.existsSync(testDbPath)).toBe(true);
  });

  it("supports CRUD operations on tasks", async () => {
    const now = new Date().toISOString();
    await runMutation(
      `INSERT INTO tasks (id, title, task_date, scheduled_time, status, reward_claimed, sort_order, is_deleted, created_at)
       VALUES (?, ?, ?, ?, 'todo', 0, 1, 0, ?)`,
      ["task-1", "Ôn System Design", "2026-12-03", "09:00", now]
    );

    const tasks = await queryAll<Task>(
      "SELECT * FROM tasks WHERE task_date = ? AND is_deleted = 0",
      ["2026-12-03"]
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe("Ôn System Design");
    expect(tasks[0].scheduled_time).toBe("09:00");
  });

  it("enforces one daily_note record per note_date", async () => {
    const now = new Date().toISOString();
    await runMutation(
      `INSERT INTO daily_notes (id, note_date, content, updated_at)
       VALUES (?, ?, ?, ?)`,
      ["note-1", "2026-12-03", "Ghi chú hôm nay", now]
    );

    await expect(
      runMutation(
        `INSERT INTO daily_notes (id, note_date, content, updated_at)
         VALUES (?, ?, ?, ?)`,
        ["note-2", "2026-12-03", "Ghi chú trùng ngày", now]
      )
    ).rejects.toThrow();
  });
});
