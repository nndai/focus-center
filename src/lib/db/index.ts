import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database, type SqlValue } from "sql.js";
import {
  createInitialFarmAnimals,
  createInitialFarmEggs,
  createInitialFarmPlots,
  createInitialSeedBag,
  SCHEMA_SQL,
} from "./schema";

const DEFAULT_DB_PATH = path.resolve(process.cwd(), "data", "focus-center.db");

function getDbFilePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (!configured) return DEFAULT_DB_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

declare global {
  // eslint-disable-next-line no-var
  var __focusCenterDbPromise: Promise<Database> | undefined;
}

async function openDatabase(): Promise<Database> {
  const wasmPath = path.resolve(
    process.cwd(),
    "node_modules",
    "sql.js",
    "dist",
    "sql-wasm.wasm"
  );

  const SQL = await initSqlJs({
    locateFile: () => wasmPath,
  });

  const dbFilePath = getDbFilePath();
  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

  let db: Database;
  if (fs.existsSync(dbFilePath)) {
    const fileBuffer = fs.readFileSync(dbFilePath);
    db = new SQL.Database(new Uint8Array(fileBuffer));
  } else {
    db = new SQL.Database();
  }

  db.run(SCHEMA_SQL);
  migrateFarmColumns(db);
  ensureInitialSeed(db);
  saveDatabaseSync(db);
  return db;
}

function migrateFarmColumns(db: Database): void {
  const info = db.exec("PRAGMA table_info(farm_state)");
  const cols = new Set<string>(
    (info[0]?.values ?? []).map((row) => String(row[1]))
  );
  if (!cols.has("feed")) {
    db.run("ALTER TABLE farm_state ADD COLUMN feed INTEGER NOT NULL DEFAULT 3");
  }
  if (!cols.has("fertilizer")) {
    db.run("ALTER TABLE farm_state ADD COLUMN fertilizer INTEGER NOT NULL DEFAULT 2");
  }
  if (!cols.has("animals_json")) {
    db.run(
      `ALTER TABLE farm_state ADD COLUMN animals_json TEXT NOT NULL DEFAULT '${JSON.stringify(
        createInitialFarmAnimals()
      )}'`
    );
  }
  if (!cols.has("eggs_json")) {
    db.run("ALTER TABLE farm_state ADD COLUMN eggs_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!cols.has("seed_bag_json")) {
    db.run(
      `ALTER TABLE farm_state ADD COLUMN seed_bag_json TEXT NOT NULL DEFAULT '${JSON.stringify(
        createInitialSeedBag()
      )}'`
    );
  }
  if (!cols.has("compost_progress")) {
    db.run("ALTER TABLE farm_state ADD COLUMN compost_progress REAL NOT NULL DEFAULT 0");
  }
  if (!cols.has("last_tick_at")) {
    db.run(
      `ALTER TABLE farm_state ADD COLUMN last_tick_at TEXT NOT NULL DEFAULT '${new Date().toISOString()}'`
    );
  }
}

function ensureInitialSeed(db: Database): void {
  const farmRows = db.exec("SELECT id FROM farm_state WHERE id = 'main'");
  if (farmRows.length === 0 || farmRows[0].values.length === 0) {
    const now = new Date().toISOString();
    const plotsJson = JSON.stringify(createInitialFarmPlots());
    const animalsJson = JSON.stringify(createInitialFarmAnimals());
    const eggsJson = JSON.stringify(createInitialFarmEggs());
    const seedBagJson = JSON.stringify(createInitialSeedBag());
    db.run(
      `INSERT INTO farm_state (id, name, level, seeds, water, feed, fertilizer, wood, food, energy, plots_json, animals_json, eggs_json, seed_bag_json, compost_progress, last_tick_at, updated_at)
       VALUES ('main', 'Milo', 1, 14, 0, 3, 2, 2, 2, 80, ?, ?, ?, ?, 0, ?, ?)`,
      [plotsJson, animalsJson, eggsJson, seedBagJson, now, now]
    );
  }
}

/**
 * Persists the in-memory sql.js database buffer atomically to disk.
 */
export function saveDatabaseSync(db: Database): void {
  const dbFilePath = getDbFilePath();
  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
  const data = db.export();
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, dbFilePath);
}

/**
 * Returns the singleton sql.js database instance, initializing schema and migrations on first access.
 */
export async function getDb(): Promise<Database> {
  if (!globalThis.__focusCenterDbPromise) {
    globalThis.__focusCenterDbPromise = openDatabase();
  }
  return globalThis.__focusCenterDbPromise;
}

/**
 * Executes a parameterized SELECT query and returns all matching rows.
 */
export async function queryAll<T extends object>(
  sql: string,
  params: SqlValue[] = []
): Promise<T[]> {
  const db = await getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

/**
 * Executes a parameterized SELECT query and returns the first matching row or null.
 */
export async function queryOne<T extends object>(
  sql: string,
  params: SqlValue[] = []
): Promise<T | null> {
  const rows = await queryAll<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Executes a write statement (INSERT/UPDATE/DELETE) and flushes the database to disk.
 */
export async function runMutation(
  sql: string,
  params: SqlValue[] = []
): Promise<void> {
  const db = await getDb();
  db.run(sql, params);
  saveDatabaseSync(db);
}
