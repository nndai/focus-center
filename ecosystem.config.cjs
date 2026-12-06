// One PM2 file for everything Focus Center runs on the phone.
//
// Apps defined here:
//   focus-center  Next.js server, runs the release pointed to by ./current
//   fc-updater    one-shot GitHub release updater (runs on UPDATE_CRON)
//   fc-tunnel     Cloudflare Tunnel (dashboard-managed token)
//
// Common commands:
//   pm2 start ecosystem.config.cjs                    # start all three
//   pm2 start ecosystem.config.cjs --only focus-center
//   pm2 start ecosystem.config.cjs --only fc-updater
//   pm2 start ecosystem.config.cjs --only fc-tunnel
//   pm2 startOrReload ecosystem.config.cjs --only focus-center --update-env
//   pm2 logs focus-center
//
// Everything is read from .env at startup; edit .env then re-run one of the
// commands above with --update-env.
const fs = require("node:fs");
const path = require("node:path");

/** Minimal .env parser (no external dependency). */
function loadEnvFile(file) {
  const out = {};
  try {
    for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      out[key] = parseEnvValue(line.slice(eq + 1));
    }
  } catch {
    // Missing .env is fine; shell/PM2 env still applies.
  }
  return out;
}

/**
 * Parse the value part of a .env line.
 *
 *   PORT=3000            -> "3000"
 *   PORT=3000 # dev      -> "3000"      (inline comment after space or tab)
 *   PORT="3000" # dev    -> "3000"      (quoted value + comment)
 *   PASSWORD="a # b"     -> "a # b"     (# inside quotes is not a comment)
 *   KEY=abc#nospace      -> "abc#nospace"
 *
 * The shell scripts implement the exact same rules so the app and deploy
 * scripts never disagree about a value.
 */
function parseEnvValue(raw) {
  const value = raw.trim();
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.indexOf(quote, 1);
    // A quoted value may be followed by a comment: PORT="3000" # dev
    return end > 0 ? value.slice(1, end) : value.slice(1);
  }
  // Strip an inline comment after space or tab: PORT=3000 # dev
  const comment = value.search(/[ \t]#/);
  if (comment >= 0) return value.slice(0, comment).trim();
  return value;
}

const ROOT = __dirname;

/**
 * The directory that holds releases/, current, .env and data/.
 *
 * The shared ecosystem file lives in that directory; the copy inside
 * releases/<tag>/ is release-local and lives one level deeper. Both must read
 * the same .env, resolve the same database, and write logs to the shared dir.
 */
const IS_RELEASE_LOCAL = path.basename(path.dirname(ROOT)) === "releases";
const IS_SHARED = !IS_RELEASE_LOCAL;
const APP_ROOT = IS_RELEASE_LOCAL ? path.dirname(path.dirname(ROOT)) : ROOT;

// Always read .env from APP_ROOT (never from releases/<tag>/, which has no .env).
const fileEnv = loadEnvFile(path.join(APP_ROOT, ".env"));

// PM2 needs the log and data directories to exist before opening log files.
for (const dir of ["logs", "data"]) {
  try {
    fs.mkdirSync(path.join(APP_ROOT, dir), { recursive: true });
  } catch {
    // Best effort.
  }
}

/** Resolve a binary from PATH so PM2 does not look for ./cloudflared in cwd. */
function resolveExecutable(name) {
  if (!name) return "";
  if (path.isAbsolute(name)) return name;
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, name);
    try {
      if (!fs.statSync(candidate).isFile()) continue;
      // Only a runnable file is useful.
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Not a file, or not executable: keep looking.
    }
  }
  return "";
}

// Shared config (run from ~/focus-center): app runs through ./current.
// Release-local config (run from inside releases/<tag>): app runs in place and
// updater/tunnel are not defined, to avoid duplicate tunnel processes.
const CURRENT_LINK = path.join(APP_ROOT, "current");
const APP_DIR = IS_SHARED ? CURRENT_LINK : ROOT;

if (IS_SHARED && !fs.existsSync(CURRENT_LINK)) {
  console.warn("[ecosystem] no release installed yet (./current is missing).");
  console.warn(
    "[ecosystem] install the first release with: bash scripts/auto-update.sh"
  );
}

/** Release name used by /api/health verification. */
function resolveRelease() {
  if (IS_RELEASE_LOCAL) {
    try {
      const tag = fs
        .readFileSync(path.join(ROOT, "RELEASE_TAG"), "utf8")
        .trim()
        .replace(/\//g, "-");
      if (tag) return tag;
    } catch {
      // Fall through to directory name.
    }
    return path.basename(ROOT);
  }
  try {
    return path.basename(fs.readlinkSync(CURRENT_LINK));
  } catch {
    // Not a symlink (or missing current): try a RELEASE_TAG inside current/.
  }
  try {
    const tag = fs
      .readFileSync(path.join(CURRENT_LINK, "RELEASE_TAG"), "utf8")
      .trim()
      .replace(/\//g, "-");
    if (tag) return tag;
  } catch {
    // Nothing to report.
  }
  return "dev";
}

// The database must live outside releases/ so it survives updates/rollbacks.
// A relative DATABASE_PATH is resolved against APP_ROOT, never against the
// release directory (Next standalone resolves relative paths against cwd).
const configuredDb = (fileEnv.DATABASE_PATH || "").trim();
const databasePath =
  configuredDb && path.isAbsolute(configuredDb)
    ? configuredDb
    : path.resolve(APP_ROOT, configuredDb || "data/focus-center.db");

const port = fileEnv.PORT || "3000";
// The tunnel is created in the Cloudflare dashboard (remotely-managed), so its
// ingress rules live there and cloudflared only needs the token. cloudflared
// reads TUNNEL_TOKEN from the environment, so the secret is not in its argv.
const tunnelToken = (fileEnv.TUNNEL_TOKEN || "").trim();
const tunnelArgs = ["tunnel", "--no-autoupdate", "run"];

// Give cloudflared only its token, not the app's other .env secrets.
const tunnelEnv = { TUNNEL_TOKEN: tunnelToken };

// Keep deploy/tunnel/GitHub settings out of the Next.js server process.
const appEnv = { ...fileEnv };
for (const key of [
  "TUNNEL_TOKEN",
  "TUNNEL_APP_NAME",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
  "UPDATE_CRON",
  "KEEP_RELEASES",
  "KEEP_BACKUPS",
  "PM2_APP_NAME",
  "PM2_NAMESPACE",
  "UPDATER_APP_NAME",
]) {
  delete appEnv[key];
}

const pm2Namespace =
  (fileEnv.PM2_NAMESPACE || "").trim() ||
  "focus-center";

// PM2 merges the environment of the CLI that starts the process with the
// ecosystem env. filter_env removes the listed variables from the inherited
// environment so a shell that exports secrets does not leak them into a
// process that does not need them.
const APP_SECRET_VARS = [
  "OWNER_PASSWORD",
  "SESSION_SECRET",
  "AI_API_KEY",
  "GUEST_AI_API_KEY",
];
// The updater reads PORT, GITHUB_REPO, GITHUB_TOKEN, etc. fresh from .env on
// every run instead of receiving static copies from PM2. That way .env edits
// (e.g. changing PORT or rotating GITHUB_TOKEN) take effect on the next tick,
// and GITHUB_TOKEN is never persisted in ~/.pm2/dump.pm2 or inherited by child
// PM2 commands.
const UPDATER_FILTER_ENV = [...APP_SECRET_VARS, "TUNNEL_TOKEN", "GITHUB_TOKEN"];
// The tunnel needs nothing but its own token.
const TUNNEL_FILTER_ENV = [...APP_SECRET_VARS, "GITHUB_TOKEN"];

const app = {
  name: fileEnv.PM2_APP_NAME || "focus-center",
  namespace: pm2Namespace,
  cwd: APP_DIR,
  script: path.join(APP_DIR, "server.js"),
  instances: 1,
  exec_mode: "fork",
  filter_env: ["GITHUB_TOKEN", "TUNNEL_TOKEN"],
  autorestart: true,
  watch: false,
  max_memory_restart: fileEnv.MAX_MEMORY || "300M",
  out_file: path.join(APP_ROOT, "logs", "out.log"),
  error_file: path.join(APP_ROOT, "logs", "error.log"),
  merge_logs: true,
  kill_timeout: 5000,
  exp_backoff_restart_delay: 100,
  env: {
    ...appEnv,
    NODE_ENV: "production",
    PORT: port,
    // Bind to loopback by default: only cloudflared (same device) can reach it.
    // Set HOSTNAME=0.0.0.0 in .env if you want LAN access.
    HOSTNAME: fileEnv.HOSTNAME || "127.0.0.1",
    DATABASE_PATH: databasePath,
    LOG_LEVEL: fileEnv.LOG_LEVEL || "info",
    LOG_FORMAT: fileEnv.LOG_FORMAT || "json",
    // A failed Drizzle migration must be fatal so the updater can roll back,
    // instead of silently recreating an empty database.
    DB_STRICT_MIGRATIONS: fileEnv.DB_STRICT_MIGRATIONS || "1",
    APP_RELEASE: resolveRelease(),
  },
};

const apps = [app];

if (IS_SHARED) {
  apps.push({
    name: fileEnv.UPDATER_APP_NAME || "fc-updater",
    namespace: pm2Namespace,
    script: path.join(APP_ROOT, "scripts", "auto-update.sh"),
    interpreter: "bash",
    cwd: APP_ROOT,
    autorestart: false,
    cron_restart: fileEnv.UPDATE_CRON || "*/30 * * * *",
    kill_timeout: 10000,
    filter_env: UPDATER_FILTER_ENV,
    out_file: path.join(APP_ROOT, "logs", "updater.log"),
    error_file: path.join(APP_ROOT, "logs", "updater-error.log"),
    merge_logs: true,
    env: {
      APP_DIR: APP_ROOT,
    },
  });

  // The tunnel needs a token: without one cloudflared exits immediately and
  // PM2 would restart it 50 times before giving up.
  const cloudflared = resolveExecutable("cloudflared");
  if (!tunnelToken) {
    console.warn("[ecosystem] set TUNNEL_TOKEN in .env to start the tunnel");
  } else if (!cloudflared) {
    console.warn(
      "[ecosystem] cloudflared not found in PATH: the tunnel is not started"
    );
  } else {
    apps.push({
      name: fileEnv.TUNNEL_APP_NAME || "fc-tunnel",
      namespace: pm2Namespace,
      script: cloudflared,
      args: tunnelArgs,
      interpreter: "none",
      cwd: APP_ROOT,
      autorestart: true,
      watch: false,
      max_restarts: 50,
      restart_delay: 5000,
      filter_env: TUNNEL_FILTER_ENV,
      out_file: path.join(APP_ROOT, "logs", "tunnel.log"),
      error_file: path.join(APP_ROOT, "logs", "tunnel-error.log"),
      merge_logs: true,
      env: tunnelEnv,
    });
  }
}

module.exports = { apps };
