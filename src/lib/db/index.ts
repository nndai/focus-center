import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database, type SqlValue } from "sql.js";
import { SCHEMA_SQL } from "./schema";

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
  saveDatabaseSync(db);
  return db;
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
