export type LogLevel = "info" | "warn" | "error";

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  info: 1,
  warn: 2,
  error: 3,
};

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "secret",
  "apikey",
  "api_key",
  "authorization",
  "cookie",
  "cookies",
  "session",
  "prompt",
  "message",
  "content",
]);

function getMinLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.trim().toLowerCase();
  if (raw === "warn" || raw === "error" || raw === "info") return raw;
  return "info";
}

function isJsonFormat(): boolean {
  const raw = process.env.LOG_FORMAT?.trim().toLowerCase();
  if (raw === "json") return true;
  if (raw === "pretty") return false;
  return process.env.NODE_ENV === "production";
}

function sanitizeValue(key: string, value: unknown, depth = 0): unknown {
  if (REDACTED_KEYS.has(key.toLowerCase())) {
    return "[REDACTED]";
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(process.env.NODE_ENV !== "production" && value.stack
        ? { stack: value.stack }
        : {}),
    };
  }
  if (depth >= 3 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue("", item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeValue(k, v, depth + 1);
    }
    return out;
  }
  return value;
}

function emit(
  level: LogLevel,
  scope: string,
  msg: string,
  meta?: Record<string, unknown>
): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[getMinLevel()]) return;

  const ts = new Date().toISOString();
  const cleanMeta = meta
    ? (sanitizeValue("", meta) as Record<string, unknown>)
    : undefined;

  let line: string;
  if (isJsonFormat()) {
    line = JSON.stringify({
      ts,
      level,
      scope,
      msg,
      ...(cleanMeta ?? {}),
    });
  } else {
    const metaStr =
      cleanMeta && Object.keys(cleanMeta).length > 0
        ? ` ${JSON.stringify(cleanMeta)}`
        : "";
    line = `[${ts}] ${level.toUpperCase()} [${scope}] ${msg}${metaStr}`;
  }

  if (level === "error") {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info(scope: string, msg: string, meta?: Record<string, unknown>): void {
    emit("info", scope, msg, meta);
  },
  warn(scope: string, msg: string, meta?: Record<string, unknown>): void {
    emit("warn", scope, msg, meta);
  },
  error(scope: string, msg: string, meta?: Record<string, unknown>): void {
    emit("error", scope, msg, meta);
  },
};
