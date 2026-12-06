# Deploying Focus Center on a phone (Termux + PM2 + Cloudflare Tunnel)

This document explains how to run Focus Center on Android with Termux, update it
automatically from GitHub Releases, migrate the DB automatically, roll back on
failure, and expose it to the Internet through Cloudflare Tunnel.

## 1. Directory layout

```
~/focus-center/
├── .env                         # shared secrets (NEVER overwritten by updates)
├── ecosystem.config.cjs         # single PM2 file for app + updater + tunnel
├── scripts/
│   ├── bootstrap-termux.sh
│   ├── install-termux.sh
│   └── auto-update.sh
├── current -> releases/<tag>       # symlink flipped by the updater
├── releases/
│   ├── <tag>/                     # server.js, .next, drizzle, node_modules
│   ├── .old-<tag>-<ts>/           # previous copy of a tag (kept for rollback)
│   └── .failed-<tag>-<ts>/        # release that failed its health check
├── data/focus-center.db         # shared DB (absolute path)
├── logs/
└── backups/                     # DB copy taken before each update
```

`ecosystem.config.cjs` defines three apps:

| App | Role |
|---|---|
| `focus-center` | Next.js server, runs through `./current` |
| `fc-updater` | cron job running `scripts/auto-update.sh` |
| `fc-tunnel` | Cloudflare Tunnel (named/quick) |

Control commands:

```bash
pm2 start ecosystem.config.cjs                      # start all three
pm2 start ecosystem.config.cjs --only focus-center  # app only
pm2 start ecosystem.config.cjs --only fc-updater
pm2 start ecosystem.config.cjs --only fc-tunnel
pm2 status
```

Key points:

- Each build lives in an immutable `releases/<tag>/` directory. Updates never
  overwrite the code that is currently running.
- `current` is a symlink. Update = switch the symlink + restart; rollback =
  point the symlink back to the old release + restore the DB.
- `.env` and `data/` live outside `releases/`, so they survive every update.
- PM2 reads `.env` and injects the environment variables (Next standalone does
  not read a parent-directory `.env`), and forces `DATABASE_PATH` to the
  absolute path `~/focus-center/data/focus-center.db`.

## 2. One-time setup

```bash
pkg update && pkg upgrade -y
pkg install -y git
git clone -b main https://github.com/<owner>/focus-center.git ~/focus-center
cd ~/focus-center
bash scripts/bootstrap-termux.sh
```

> CI publishes a release on every push to `main`. There is a single release
> stream: `main` is the only source of truth, and the phone always follows it.

> The scripts are called through `bash scripts/<name>.sh` so a fresh clone
> works even if the executable bit was lost. `git update-index --chmod=+x
> scripts/*.sh` keeps the bit set in Git as well.

`bootstrap-termux.sh` installs `nodejs-lts`, `cloudflared`, `pm2`, and
`pm2-logrotate`, creates the directories, creates `.env` from `.env.example`,
enables `termux-wake-lock`, and installs the Termux:Boot hook.

Then edit `~/focus-center/.env`:

```dotenv
OWNER_PASSWORD=<strong password>
SESSION_SECRET=<random string >= 32 chars>
GITHUB_REPO=<owner>/focus-center
GITHUB_TOKEN=

AI_API_KEY=...
GUEST_AI_API_KEY=...

HOSTNAME=127.0.0.1
TUNNEL_TOKEN=eyJhIjoi...
UPDATE_CRON=*/30 * * * *
```

Leave `GITHUB_TOKEN` empty for a public repository. Use `127.0.0.1` for
`HOSTNAME` so the app is reachable only through its tunnel.

> `OWNER_PASSWORD` and `SESSION_SECRET` must be changed: the app refuses the
> example values in production, so it would start but the owner login would
> never work. The bootstrap, the installer and the updater all print a warning
> while `.env` still carries them.

Keep the token private:

```bash
chmod 600 ~/focus-center/.env
```

Generate `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

After editing `.env` (and once the app is installed), apply it — PM2 reads
`.env` through `ecosystem.config.cjs`:

```bash
pm2 startOrReload ecosystem.config.cjs --only focus-center --update-env
```

## 3. Install the latest release

Option A — download directly from GitHub Releases (recommended):

```bash
cd ~/focus-center
bash scripts/auto-update.sh
```

Option B — install from a downloaded file:

```bash
cd ~/focus-center
bash scripts/auto-update.sh --file ~/storage/downloads/focus-center-standalone.tar.gz
```

Option C — machine only has the tarball, no git clone (first install):

```bash
mkdir -p ~/focus-center
tar -xzf ~/storage/downloads/focus-center-standalone.tar.gz -C ~/focus-center
cd ~/focus-center
bash scripts/bootstrap-termux.sh   # if node/cloudflared/pm2 are missing
bash scripts/install-termux.sh     # move the payload into releases/ + start PM2
nano .env                          # fill in secrets + GITHUB_REPO
pm2 startOrReload ecosystem.config.cjs --only focus-center --update-env
```

All three paths do the same thing: validate the archive → extract into a
**staging directory** (nothing in `releases/` is touched while the app is
still running) → **stop the app → back up the DB → swap the staged release
into `releases/<tag>` → switch the symlink → restart PM2** → wait until
`/api/health` returns the correct `"release":"<tag>"`.

If any step fails, the script restores the previous release content (the old
copy of `releases/<tag>` is kept aside as `.old-<tag>-<ts>`, never
deleted), points the symlink back, restores the DB and restarts the old
release. The app is down only for a few seconds while the DB is copied.

The health check is strict: the answer must report the expected release
tag and the process uptime, otherwise the update is rolled back. A remote
release that is **older** than the running one is skipped (CalVer tags compare
the monotonic build run number first, so `…-0043-10` is newer than `…-0043-9`
and re-running an older CI job cannot downgrade the phone). `--force` overrides
that guard when a manual downgrade is really needed.

Every release also publishes `focus-center-standalone.tar.gz.sha256`. The
updater verifies the downloaded archive against it **before** installing
anything; a mismatch aborts the update and leaves the running release
untouched. The check is **fail-closed**: a release that publishes no
checksum is refused, and a tarball installed by hand needs its `.sha256`
file next to it (or an explicit `--force`).

The bundle itself ships `MANIFEST.sha256`: `scripts/install-termux.sh` verifies the files
it is about to move into `releases/<tag>/`, so a corrupted download never
becomes a running app.

Only one update runs at a time: the updater and the installer share the
`~/focus-center/.update.lock` file lock (`flock`), automatically released by the
kernel if a process crashes.

Verify:

```bash
pm2 status
curl -s http://127.0.0.1:${PORT:-3000}/api/health
```

> The app listens on `PORT` from `.env` (default `3000`) and binds to
> `HOSTNAME` (default `127.0.0.1`, loopback only — the Cloudflare tunnel
> reaches it there). Replace `3000` above if you changed `PORT`.

## 4. Auto-update with PM2

```bash
cd ~/focus-center
pm2 start ecosystem.config.cjs --only fc-updater
pm2 save
pm2 logs fc-updater --lines 20
```

`fc-updater` is a one-shot job that runs `scripts/auto-update.sh` according to
`UPDATE_CRON`. On each run it compares the tag currently running (read from the
`current` symlink) with `releases/latest` on GitHub; if they match, it exits
immediately.

Expected behaviour: because the job is one-shot, `pm2 status` shows
`fc-updater` as `stopped` between two cron runs. That is normal — PM2 starts
it again on the next `UPDATE_CRON` tick. Use `pm2 logs fc-updater` to see the
result of the last run.

If the app is not answering (killed during an update, crashed after a
reboot, ...), the next run detects it and restarts the release that is already
installed instead of reporting "nothing to do".

Check manually without updating:

```bash
bash scripts/auto-update.sh --check     # exit 0 = up to date, exit 10 = update available
```

## 5. Cloudflare Tunnel

### 5.1 Token tunnel (created in the Cloudflare dashboard)

The tunnel is created and configured in the dashboard, so the phone only stores
the token. Nothing else is needed: no `cloudflared tunnel login`, no
`config.yml`, no credentials JSON.

1. **Networking → Tunnels → Create a tunnel → Cloudflared**, name it
   `focus-center`.
2. Add a **Public Hostname**, e.g. `focus.your-domain.com`, with service
   `http://127.0.0.1:3000` (the app's `PORT`).
3. Copy the token (`eyJ...`) from the connector install screen.

```dotenv
# .env
TUNNEL_TOKEN=eyJhIjoi...
```

```bash
cd ~/focus-center
pm2 start ecosystem.config.cjs --only fc-tunnel
pm2 save
pm2 logs fc-tunnel
```

`ecosystem.config.cjs` runs `cloudflared tunnel --no-autoupdate run` and passes
the token through the environment, so it is not included in cloudflared's
command-line arguments.

`bootstrap-termux.sh` installs the Termux `cloudflared` package and the PM2
config resolves it from `PATH`. Use that package rather than the upstream
static binary, which fails DNS resolution on Android.

Do not run `cloudflared service install` as well: the Termux build would add a
second connector (runit/`termux-services`) for the same tunnel outside PM2.
This project uses PM2 as the only supervisor.

### 5.2 Several projects (several tunnels) on one phone

Cloudflare Tunnels scale by process: **one `cloudflared` process per tunnel
token**. There is no single process that hosts multiple tokens.

For every extra project on the phone:

1. Give it its own directory and its own local port (`PORT` in its `.env`).
   Only one process can listen on a port, so ports must differ.
2. Create a separate tunnel in the dashboard and point its public hostname at
   that project's port.
3. Keep the PM2 app names unique when all projects share one PM2 daemon:

```dotenv
# project 1: ~/focus-center/.env
PM2_APP_NAME=focus-center
TUNNEL_APP_NAME=fc-tunnel
UPDATER_APP_NAME=fc-updater
```

```dotenv
# project 2: ~/blog/.env
PORT=3200
PM2_APP_NAME=blog
TUNNEL_APP_NAME=blog-tunnel
UPDATER_APP_NAME=blog-updater
TUNNEL_TOKEN=<project-2-token>
```

Then start each tunnel from its own project directory:

```bash
cd ~/focus-center && pm2 startOrReload ecosystem.config.cjs --only fc-tunnel --update-env
cd ~/blog        && pm2 startOrReload ecosystem.config.cjs --only blog-tunnel --update-env
pm2 save
```

Each project costs roughly one Node process (~100 MB) plus one `cloudflared`
(~45 MB), so watch free RAM with `pm2 list` / `free -m`.

## 6. Autostart after reboot

1. Install the **Termux:Boot** app from F-Droid.
2. Open Termux:Boot once.
3. `bootstrap-termux.sh` already created `~/.termux/boot/focus-center.sh`.
   It starts the app, the updater and the tunnel straight from
   `ecosystem.config.cjs` with `--update-env`, so a changed `PORT` or a
   changed secret in `.env` is applied on every boot. The app names are read
   from `.env` too, so a custom `PM2_APP_NAME` keeps working.
   (`pm2 resurrect` is deliberately not used: it restores the environment of
   the last dump, and it would also start the apps of other projects that
   share the PM2 daemon.)
4. Make sure you ran `pm2 save` after starting the app/updater/tunnel.
5. Disable battery optimization for Termux (Settings → Apps → Termux →
   Battery → Unrestricted).

## 7. Manual update / rollback

Release tags are generated by CI as `<UTC date>.<UTC hour><minute>-<run number>`,
for example `2026.12.05-1930-42`. They sort chronologically, so `ls -1 releases`
is already ordered oldest → newest and `releases/<tag>` is readable at a glance.

```bash
# update
bash scripts/auto-update.sh

# reinstall the current tag (force)
bash scripts/auto-update.sh --force

# roll back to the previous release
ls -1dt releases/*
ln -sfn releases/<old-tag> current

# if the bad release already ran migrations, restore the DB backed up earlier:
# cp -a backups/<latest-file>.db data/focus-center.db

pm2 delete focus-center
pm2 start ecosystem.config.cjs --only focus-center --update-env
```

`--force` reinstalls the tag that is currently running. The old copy of that
release is moved aside to `releases/.old-<tag>-<ts>` (never deleted), so a
failed reinstall is still rolled back to the previous content automatically.

The script keeps the 3 most recent releases (`KEEP_RELEASES`), 5 DB backups
(`KEEP_BACKUPS`) and the 2 newest `.old-*` / `.failed-*` copies.

### Git clone layout vs. tarball layout

- **Git clone** (recommended): `~/focus-center` is a checkout of `main`. The
  updater replaces only the app release inside `releases/`; the scripts and
  `ecosystem.config.cjs` stay as they are in the checkout. Run
  `git pull` to refresh them after CI published a new version of them.
- **Tarball** (no git): the updater refreshes `scripts/*.sh` and
  `ecosystem.config.cjs` from the release itself. The PM2 config is swapped
  **before** the new release is started (and restored if the health check
  fails), so a release that adds a variable is never started with the old
  configuration. All local settings live in `.env`, which is never overwritten.

## 8. Troubleshooting

| Symptom | Check |
|---|---|
| Update reports a health failure | `pm2 logs focus-center --lines 80`, inspect the Drizzle migration log |
| App does not read `.env` | `pm2 env <id>` must show `OWNER_PASSWORD`, `SESSION_SECRET` |
| DB lost after update | Check `data/focus-center.db` and `backups/`; `DATABASE_PATH` must be absolute |
| Tunnel returns 502 | `curl -s http://127.0.0.1:<PORT>/api/health`; check `HOSTNAME`/`PORT` |
| Updater not running | `pm2 logs fc-updater`, check `GITHUB_REPO`, GitHub rate limit |
| Out of disk space | Each release is ~35 MB extracted (sharp + typescript are stripped from the bundle). Lower `KEEP_RELEASES`, run `pm2 flush`, delete old `releases/` |
| "checksum mismatch" | The downloaded archive is corrupt or was tampered with. The update was aborted on purpose — check your network, then re-run |
| App starts but the data is gone | The DB was invalid and was replaced by an empty one; the old file is kept as `data/focus-center.db.error-<ts>.bak`. In strict mode the app refuses to start, so this can only happen with `DB_STRICT_MIGRATIONS=0` |
| `fc-updater` shows "stopped" | Normal: it is a one-shot job, PM2 restarts it on the next `UPDATE_CRON` tick |
| `Permission denied` running a script | Call it as `bash scripts/<name>.sh` (the exec bit can be lost on clone) |

## 9. Security

- Keep `HOSTNAME=127.0.0.1` so the app is not exposed to the LAN; only
  cloudflared can reach it.
- Use a strong `OWNER_PASSWORD` and a random `SESSION_SECRET`.
- Optionally add **Cloudflare Access** in front of the hostname to require
  authentication at the edge.
- Never commit `.env`; `data/`, `logs/`, and `releases/` are already in
  `.gitignore`.
