# Focus Center

A pure Bento personal workspace (no header, no sidebar, no footer): day/week task management, a hover calendar for the current week's tasks, daily notes persisted to the DB, embedded YouTube music, a Pomodoro timer with inline duration editing, an autonomous mini farm game (`Dai-01`), and a personal AI assistant with direct DB access.

## Local development

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.
- Defaults to **Guest mode** using sample data (`localStorage`).
- Open **Settings** (`Ctrl + ,` or the icon in the top corner) and enter `OWNER_PASSWORD` from `.env` to unlock **Owner mode**.

## Docker deployment

```bash
cp .env.example .env
docker compose up -d --build
```

## Phone deployment (Termux + PM2, no Docker)

Full walkthrough (bootstrap, tunnel, auto-update, rollback, autostart):
see [`docs/deploy-termux.md`](docs/deploy-termux.md).

Summary:

```bash
pkg install -y git
git clone -b main https://github.com/<owner>/focus-center.git ~/focus-center
cd ~/focus-center
bash scripts/bootstrap-termux.sh      # installs node/cloudflared/pm2 + creates .env
nano .env                             # OWNER_PASSWORD, SESSION_SECRET, GITHUB_REPO
bash scripts/auto-update.sh           # install the latest release (atomic + rollback)
pm2 start ecosystem.config.cjs --only fc-updater
pm2 start ecosystem.config.cjs --only fc-tunnel    # dashboard tunnel, token in .env (see docs)
pm2 save
```

On every push to `main`, GitHub Actions builds and publishes
`focus-center-standalone.tar.gz` (plus its `.sha256`) as a GitHub Release;
`fc-updater` periodically checks for updates, verifies the checksum, runs
migrations, and rolls back if the health check fails.

## Design docs

See `.brainstorm/system-analysis.md` for the full feature, business, and database analysis.
