import fs from "node:fs";
import path from "node:path";
import { drizzle, type SQLJsDatabase } from "drizzle-orm/sql-js";
import { migrate } from "drizzle-orm/sql-js/migrator";
import initSqlJs, { type Database } from "sql.js";
import { logger } from "@/lib/logger";
import * as schema from "./schema";

export * from "./schema";

export type AppDb = SQLJsDatabase<typeof schema>;

interface DbSingleton {
  sqlite: Database;
  db: AppDb;
  dbFilePath: string;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), "data", "focus-center.db");

function getDbFilePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (!configured) return DEFAULT_DB_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

function getMigrationsFolder(): string {
  return path.resolve(process.cwd(), "drizzle");
}

declare global {
  // eslint-disable-next-line no-var
  var __focusCenterDbPromise: Promise<DbSingleton> | undefined;
}

function saveDatabaseSync(sqlite: Database, dbFilePath: string): void {
  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
  const data = sqlite.export();
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, dbFilePath);
}

function backupInvalidDb(dbFilePath: string, reason: string): void {
  if (!fs.existsSync(dbFilePath)) return;
  const backupPath = `${dbFilePath}.error-${Date.now()}.bak`;
  try {
    fs.copyFileSync(dbFilePath, backupPath);
    logger.error("db", "invalid_db_backed_up", {
      reason,
      backupPath,
      dbFilePath,
    });
  } catch (err) {
    logger.error("db", "invalid_db_backup_failed", {
      reason,
      dbFilePath,
      error: err,
    });
  }
}

function hasTablesWithoutDrizzleMigrations(sqlite: Database): boolean {
  const res = sqlite.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
  );
  const tableNames = new Set(
    (res[0]?.values ?? []).map((row) => String(row[0]))
  );
  return tableNames.size > 0 && !tableNames.has("__drizzle_migrations");
}

async function openDatabase(): Promise<DbSingleton> {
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
  const migrationsFolder = getMigrationsFolder();
  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

  let sqlite: Database | null = null;
  let db: AppDb | null = null;

  if (fs.existsSync(dbFilePath)) {
    try {
      const fileBuffer = fs.readFileSync(dbFilePath);
      const candidate = new SQL.Database(new Uint8Array(fileBuffer));
      if (hasTablesWithoutDrizzleMigrations(candidate)) {
        candidate.close();
        backupInvalidDb(dbFilePath, "missing __drizzle_migrations table");
        // Strict mode: the app must not keep running on a fresh empty
        // database while the old data sits unused in the .bak file. Throw so
        // the health check fails and the updater rolls back.
        if (process.env.DB_STRICT_MIGRATIONS === "1") {
          throw new Error(
            "Database is invalid (missing __drizzle_migrations table)"
          );
        }
      } else {
        const candidateDb = drizzle(candidate, { schema });
        migrate(candidateDb, { migrationsFolder });
        sqlite = candidate;
        db = candidateDb;
      }
    } catch (err) {
      backupInvalidDb(
        dbFilePath,
        err instanceof Error ? err.message : "corrupt or migration failure"
      );
      // The Termux/PM2 deployment sets DB_STRICT_MIGRATIONS=1 so that a failed
      // migration surfaces as a health-check failure and the updater rolls
      // back. Without this, a broken migration would silently replace the
      // database with a fresh empty one and the health check would still pass.
      if (process.env.DB_STRICT_MIGRATIONS === "1") {
        throw err instanceof Error
          ? err
          : new Error("Database migration failed");
      }
    }
  }

  if (!sqlite || !db) {
    sqlite = new SQL.Database();
    db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder });
  }

  saveDatabaseSync(sqlite, dbFilePath);
  logger.info("db", "database_ready", { dbFilePath });
  return { sqlite, db, dbFilePath };
}

async function getSingleton(): Promise<DbSingleton> {
  if (!globalThis.__focusCenterDbPromise) {
    globalThis.__focusCenterDbPromise = openDatabase();
  }
  return globalThis.__focusCenterDbPromise;
}

/**
 * Returns the singleton Drizzle ORM database instance, running any pending migrations on first access.
 */
export async function getDb(): Promise<AppDb> {
  const { db } = await getSingleton();
  return db;
}

/**
 * Flushes the in-memory sql.js database buffer atomically to disk.
 */
export async function persistDb(): Promise<void> {
  const { sqlite, dbFilePath } = await getSingleton();
  saveDatabaseSync(sqlite, dbFilePath);
}

/**
 * Executes a write operation against the Drizzle database and persists the result atomically to disk.
 */
export async function withWrite<T>(
  fn: (db: AppDb) => Promise<T> | T
): Promise<T> {
  const { sqlite, db, dbFilePath } = await getSingleton();
  const result = await fn(db);
  saveDatabaseSync(sqlite, dbFilePath);
  return result;
}
