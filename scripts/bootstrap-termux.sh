#!/usr/bin/env bash
# =============================================================================
# Focus Center — Termux bootstrap (run once on the phone).
#
# Installs the runtime, PM2, log rotation, creates the directory layout and a
# Termux:Boot script. It does NOT install the app itself; use auto-update.sh.
#
# Usage:
#   bash scripts/bootstrap-termux.sh
# =============================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-${HOME}/focus-center}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '[bootstrap] %s\n' "$*"; }

if ! command -v pkg >/dev/null 2>&1; then
  log "ERROR: this script is meant for Termux (pkg not found)."
  exit 1
fi

log "installing packages..."
pkg update -y
pkg install -y nodejs-lts cloudflared tar curl git coreutils findutils nano

log "installing PM2 + log rotation..."
npm install -g pm2
pm2 install pm2-logrotate >/dev/null 2>&1 || true
pm2 set pm2-logrotate:max_size 10M >/dev/null
pm2 set pm2-logrotate:retain 7 >/dev/null
pm2 set pm2-logrotate:compress true >/dev/null

log "creating ${APP_DIR} layout..."
mkdir -p "${APP_DIR}"/{data,logs,backups,releases,scripts}

# Find the .env template: in APP_DIR, or next to the repo/bundle root.
ENV_TEMPLATE=""
for candidate in "${APP_DIR}/.env.example" "${SCRIPT_DIR}/../.env.example"; do
  if [ -f "${candidate}" ]; then
    ENV_TEMPLATE="${candidate}"
    break
  fi
done
if [ -n "${ENV_TEMPLATE}" ] && [ ! -f "${APP_DIR}/.env" ]; then
  cp "${ENV_TEMPLATE}" "${APP_DIR}/.env"
  chmod 600 "${APP_DIR}/.env"
  log "created ${APP_DIR}/.env from ${ENV_TEMPLATE} — edit it and set OWNER_PASSWORD, SESSION_SECRET, GITHUB_REPO."
fi

# Keep Termux alive while the screen is off.
termux-wake-lock 2>/dev/null || log "termux-wake-lock unavailable (install termux-api if needed)."

# Optional autostart on boot (requires the Termux:Boot app).
if [ -d "${HOME}/.termux" ]; then
  mkdir -p "${HOME}/.termux/boot"
  cat > "${HOME}/.termux/boot/focus-center.sh" <<'EOF'
#!/data/data/com.termux/files/usr/bin/sh
export PATH="$PREFIX/bin:$PATH"
termux-wake-lock
sleep 10
pm2 resurrect
EOF
  chmod +x "${HOME}/.termux/boot/focus-center.sh"
  log "installed Termux:Boot hook (${HOME}/.termux/boot/focus-center.sh)."
fi

# The app's HTTP port is PORT in .env (default 3000). Read it back so the
# health-check hint below points at the port the app really listens on.
APP_PORT="$(sed -n 's/^PORT=//p' "${APP_DIR}/.env" 2>/dev/null | tail -n 1 | tr -d "\"'")"
APP_PORT="${APP_PORT:-3000}"

cat <<EOF

[bootstrap] done.

Next steps:
  1. Edit ${APP_DIR}/.env
       OWNER_PASSWORD=<strong password>
       SESSION_SECRET=<32+ random chars>
       GITHUB_REPO=<owner>/focus-center
       (optional) GITHUB_TOKEN=<token>   # private repo
  2. Install the latest release:
       cd ${APP_DIR} && bash scripts/auto-update.sh
  3. Start the updater + tunnel:
       pm2 start ecosystem.config.cjs --only fc-updater
       pm2 start ecosystem.config.cjs --only fc-tunnel
       pm2 save
  4. Check:
       pm2 status
       curl -s http://127.0.0.1:${APP_PORT}/api/health
EOF
