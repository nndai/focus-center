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
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      out[key] = value;
    }
  } catch {
    // Missing .env is fine; shell/PM2 env still applies.
  }
  return out;
}

const ROOT = __dirname;
const fileEnv = loadEnvFile(path.join(ROOT, ".env"));

// PM2 needs the log directory to exist before it can open the log files.
for (const dir of ["logs", "data"]) {
  try {
    fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
  } catch {
    // Best effort.
  }
}

/** Resolve a binary from PATH so PM2 does not look for ./cloudflared in cwd. */
function resolveExecutable(name) {
  if (!name || path.isAbsolute(name)) return name;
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
  return name;
}

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

// Shared config (run from ~/focus-center): app runs through ./current.
// Release-local config (run from inside releases/<tag>): app runs in place and
// updater/tunnel are not defined, to avoid duplicate tunnel processes.
const CURRENT_LINK = path.join(ROOT, "current");
const IS_SHARED = isDirectory(CURRENT_LINK);
const APP_DIR = IS_SHARED ? CURRENT_LINK : ROOT;

/** Release name used by /api/health verification. */
function resolveRelease() {
  try {
    return path.basename(fs.readlinkSync(CURRENT_LINK));
  } catch {
    // Not a symlink (or no current): fall back to the release marker.
  }
  try {
    return fs.readFileSync(path.join(ROOT, "RELEASE_TAG"), "utf8").trim() || "dev";
  } catch {
    return "dev";
  }
}

// The database must live outside releases/ so it survives updates/rollbacks.
// A relative DATABASE_PATH would be resolved against the release directory by
// Next standalone, which is exactly the bug we are avoiding.
const configuredDb = (fileEnv.DATABASE_PATH || "").trim();
const databasePath =
  configuredDb && path.isAbsolute(configuredDb)
    ? configuredDb
    : path.join(ROOT, "data", "focus-center.db");

const port = fileEnv.PORT || "3000";
// The tunnel is created in the Cloudflare dashboard (remotely-managed), so its
// ingress rules live there and cloudflared only needs the token. cloudflared
// reads TUNNEL_TOKEN from the environment, so the secret is not in its argv.
const tunnelToken = (fileEnv.TUNNEL_TOKEN || "").trim();
const tunnelArgs = "tunnel --no-autoupdate run";

// Give cloudflared only its token, not the app's other .env secrets.
const tunnelEnv = { TUNNEL_TOKEN: tunnelToken };

// The app and updater do not need Cloudflare tunnel settings or credentials.
const appEnv = { ...fileEnv };
delete appEnv.TUNNEL_TOKEN;
delete appEnv.TUNNEL_APP_NAME;
// The app never talks to GitHub: keep the release token out of its process.
delete appEnv.GITHUB_TOKEN;

// The updater only needs the release coordinates, not the app secrets
// (OWNER_PASSWORD, SESSION_SECRET, AI keys). It falls back to reading .env
// itself for anything missing.
const updaterEnv = {
  GITHUB_REPO: fileEnv.GITHUB_REPO || "",
  GITHUB_TOKEN: fileEnv.GITHUB_TOKEN || "",
  KEEP_RELEASES: fileEnv.KEEP_RELEASES || "3",
  KEEP_BACKUPS: fileEnv.KEEP_BACKUPS || "5",
};

if (IS_SHARED && !tunnelToken) {
  console.warn("[ecosystem] set TUNNEL_TOKEN in .env to start the tunnel");
}

const app = {
  name: fileEnv.PM2_APP_NAME || "focus-center",
  cwd: APP_DIR,
  script: path.join(APP_DIR, "server.js"),
  instances: 1,
  exec_mode: "fork",
  // PM2 injects the environment of the CLI that starts the process, and the
  // ecosystem env only wins for the keys it declares. Without this filter the
  // app would inherit GITHUB_TOKEN from the updater process that starts it.
  filter_env: ["GITHUB_TOKEN", "TUNNEL_TOKEN"],
  autorestart: true,
  watch: false,
  max_memory_restart: fileEnv.MAX_MEMORY || "300M",
  out_file: path.join(ROOT, "logs", "out.log"),
  error_file: path.join(ROOT, "logs", "error.log"),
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
    script: path.join(ROOT, "scripts", "auto-update.sh"),
    interpreter: "bash",
    cwd: ROOT,
    autorestart: false,
    cron_restart: fileEnv.UPDATE_CRON || "*/30 * * * *",
    kill_timeout: 10000,
    out_file: path.join(ROOT, "logs", "updater.log"),
    error_file: path.join(ROOT, "logs", "updater-error.log"),
    merge_logs: true,
    env: {
      ...updaterEnv,
      APP_DIR: ROOT,
      PM2_APP_NAME: fileEnv.PM2_APP_NAME || "focus-center",
      PORT: port,
    },
  });

  apps.push({
    name: fileEnv.TUNNEL_APP_NAME || "fc-tunnel",
    script: resolveExecutable("cloudflared"),
    args: tunnelArgs,
    interpreter: "none",
    cwd: ROOT,
    autorestart: true,
    watch: false,
    max_restarts: 50,
    restart_delay: 5000,
    out_file: path.join(ROOT, "logs", "tunnel.log"),
    error_file: path.join(ROOT, "logs", "tunnel-error.log"),
    merge_logs: true,
    env: tunnelEnv,
  });
}

module.exports = { apps };
