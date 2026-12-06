# Focus Center

A pure Bento personal workspace (no header, no sidebar, no footer): day/week task management, a hover calendar for the current week's tasks, daily notes persisted to SQLite, embedded YouTube music, a Pomodoro timer with inline duration editing, weather & moon-phase telemetry, review analytics, dark/light themes with custom accent colors, English/Vietnamese i18n, and a personal AI assistant with direct DB access.

## Tech Stack

- **Framework:** Next.js 15 (App Router, `standalone` output), React 19, TypeScript, Tailwind CSS
- **Database:** SQLite via `sql.js` (WASM) + Drizzle ORM with automatic migrations on boot
- **AI:** OpenAI-compatible chat completions with tool calling and Owner/Guest rate limits
- **Testing:** Vitest

## Local Development

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.
- Defaults to **Guest mode** using sample data (`localStorage`).
- Open **Settings** (`Ctrl + ,` or the top-corner icon) and enter `OWNER_PASSWORD` from `.env` to unlock **Owner mode**.

Common scripts:

```bash
npm run typecheck     # TypeScript check
npm test              # Run Vitest suite
npm run build         # Production standalone build
npm run db:generate   # Generate Drizzle SQL migrations
```

## Docker Deployment

```bash
cp .env.example .env
# Edit .env and set OWNER_PASSWORD and SESSION_SECRET before exposing the app
docker compose up -d --build
```

## Phone Deployment (Termux + PM2 + Cloudflare Tunnel)

Full walkthrough (bootstrap, tunnel, auto-update, rollback, autostart, multi-project setup):
see [`docs/deploy-termux.md`](docs/deploy-termux.md).

Quick start:

```bash
pkg install -y git
git clone -b main https://github.com/<owner>/focus-center.git ~/focus-center
cd ~/focus-center
bash scripts/bootstrap-termux.sh      # installs node/cloudflared/pm2/flock + creates .env
nano .env                             # set OWNER_PASSWORD, SESSION_SECRET, GITHUB_REPO, TUNNEL_TOKEN
bash scripts/auto-update.sh           # install the latest release (atomic + rollback)
pm2 start ecosystem.config.cjs --only fc-updater
pm2 start ecosystem.config.cjs --only fc-tunnel
pm2 save
```

On every push to `main`, GitHub Actions builds, smoke-tests, and atomically publishes `focus-center-standalone.tar.gz` (with `.sha256` checksum and `MANIFEST.sha256`) as a GitHub Release. `fc-updater` periodically checks for updates, verifies checksums, runs Drizzle migrations, and rolls back automatically if `/api/health` fails.
