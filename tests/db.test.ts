import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import initSqlJs from "sql.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dailyNotes, getDb, tasks, withWrite } from "@/lib/db";

describe("Drizzle ORM + sql.js auto-migration layer", () => {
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

  it("runs Drizzle migrations on startup and persists database file", async () => {
    const db = await getDb();
    const check = db.get<{ ok: number }>(sql`SELECT 1 AS ok`);
    expect(check?.ok).toBe(1);

    const migTable = db.get<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'`
    );
    expect(migTable?.name).toBe("__drizzle_migrations");
    expect(fs.existsSync(testDbPath)).toBe(true);
  });

  it("supports CRUD operations on tasks via Drizzle", async () => {
    const now = new Date().toISOString();
    await withWrite((db) => {
      db.insert(tasks)
        .values({
          id: "task-1",
          title: "Ôn System Design",
          task_date: "2026-12-03",
          scheduled_time: "09:00",
          status: "todo",
          reward_claimed: 0,
          sort_order: 1,
          is_deleted: 0,
          created_at: now,
        })
        .run();
    });

    const db = await getDb();
    const rows = db
      .select()
      .from(tasks)
      .where(and(eq(tasks.task_date, "2026-12-03"), eq(tasks.is_deleted, 0)))
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Ôn System Design");
    expect(rows[0].scheduled_time).toBe("09:00");
  });

  it("enforces one daily_note record per note_date", async () => {
    const now = new Date().toISOString();
    await withWrite((db) => {
      db.insert(dailyNotes)
        .values({
          id: "note-1",
          note_date: "2026-12-03",
          content: "Ghi chú hôm nay",
          updated_at: now,
        })
        .run();
    });

    await expect(
      withWrite((db) => {
        db.insert(dailyNotes)
          .values({
            id: "note-2",
            note_date: "2026-12-03",
            content: "Ghi chú trùng ngày",
            updated_at: now,
          })
          .run();
      })
    ).rejects.toThrow();
  });

  it("backs up non-Drizzle legacy DB as .error-*.bak and recreates a clean DB", async () => {
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-legacy-"));
    const legacyDbPath = path.join(legacyDir, "legacy.db");

    try {
      const SQL = await initSqlJs({
        locateFile: () =>
          path.resolve(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
      });
      const legacySqlite = new SQL.Database();
      legacySqlite.run("CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT);");
      legacySqlite.run("INSERT INTO tasks (id, title) VALUES ('old-1', 'Old task');");
      fs.writeFileSync(legacyDbPath, Buffer.from(legacySqlite.export()));
      legacySqlite.close();

      process.env.DATABASE_PATH = legacyDbPath;
      globalThis.__focusCenterDbPromise = undefined;

      const db = await getDb();
      const files = fs.readdirSync(legacyDir);
      expect(files.some((f) => f.startsWith("legacy.db.error-") && f.endsWith(".bak"))).toBe(
        true
      );

      // Fresh DB has no old data and has Drizzle migrations table
      const allTasks = db.select().from(tasks).all();
      expect(allTasks).toHaveLength(0);
    } finally {
      process.env.DATABASE_PATH = testDbPath;
      globalThis.__focusCenterDbPromise = undefined;
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
  });
});
