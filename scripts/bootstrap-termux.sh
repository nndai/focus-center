#!/usr/bin/env bash
# =============================================================================
# Focus Center — Termux bootstrap (run once on the phone).
#
# Installs the runtime, PM2, log rotation, creates the directory layout and a
# Termux:Boot script. It does NOT install the app itself; use
# auto-update.sh (or scripts/install-termux.sh from a release bundle).
#
# Usage:
#   bash scripts/bootstrap-termux.sh
# =============================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-${HOME}/focus-center}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SRC_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"

log() { printf '[bootstrap] %s\n' "$*"; }

# .env reader matching parseEnvValue() in ecosystem.config.cjs.
trim() {
  local s="${1-}"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "${s}"
}

env_get() {
  local key="${1-}" file="${2:-${APP_DIR}/.env}" raw
  [ -n "${key}" ] && [ -f "${file}" ] || return 0
  raw="$(sed -n "s/^[[:space:]]*${key}[[:space:]]*=//p" "${file}" 2>/dev/null | tail -n 1 | tr -d '\r')"
  raw="$(trim "${raw}")"
  case "${raw}" in
    \"*)
      raw="${raw#\"}"
      if [ "${raw%%\"*}" != "${raw}" ]; then raw="${raw%%\"*}"; fi
      ;;
    \'*)
      raw="${raw#\'}"
      if [ "${raw%%\'*}" != "${raw}" ]; then raw="${raw%%\'*}"; fi
      ;;
    *)
      raw="${raw%%[[:blank:]]#*}"
      raw="$(trim "${raw}")"
      ;;
  esac
  printf '%s' "${raw}"
}

if ! command -v pkg >/dev/null 2>&1; then
  log "ERROR: this script is meant for Termux (pkg not found)."
  exit 1
fi

log "installing packages..."
pkg update -y
pkg install -y cloudflared tar curl git coreutils findutils util-linux resolv-conf nano
# Only install nodejs-lts if node is not already present (avoids conflicting
# with an existing Termux `nodejs` package).
if ! command -v node >/dev/null 2>&1; then
  pkg install -y nodejs-lts
fi

# cloudflared's Go DNS resolver reads $PREFIX/etc/resolv.conf on Termux; if it
# is missing or empty, Go falls back to [::1]:53 and tunnel startup fails.
if [ -n "${PREFIX-}" ] && [ ! -s "${PREFIX}/etc/resolv.conf" ]; then
  mkdir -p "${PREFIX}/etc"
  printf 'nameserver 1.1.1.1\nnameserver 8.8.8.8\n' > "${PREFIX}/etc/resolv.conf"
  log "created ${PREFIX}/etc/resolv.conf (1.1.1.1 / 8.8.8.8) for cloudflared DNS."
fi

log "installing PM2 + log rotation..."
npm install -g pm2
pm2 install pm2-logrotate >/dev/null 2>&1 || true
pm2 set pm2-logrotate:max_size 10M >/dev/null 2>&1 || true
pm2 set pm2-logrotate:retain 7 >/dev/null 2>&1 || true
pm2 set pm2-logrotate:compress true >/dev/null 2>&1 || true

log "creating ${APP_DIR} layout..."
mkdir -p "${APP_DIR}"/{data,logs,backups,releases,scripts}
APP_DIR_REAL="$(cd "${APP_DIR}" && pwd -P)"

# ---------------------------------------------------------------------------
# Shared control files
#
# Copy ecosystem.config.cjs, .env.example and scripts/*.sh into APP_DIR when
# bootstrapping from a separate directory. Never copy a directory onto itself
# (GNU cp fails with "are the same file" under set -e), and never overwrite
# an existing ecosystem.config.cjs or .env.
# ---------------------------------------------------------------------------
log "installing the shared control files in ${APP_DIR}..."
if [ "${SRC_ROOT}" != "${APP_DIR_REAL}" ]; then
  if [ -f "${SRC_ROOT}/ecosystem.config.cjs" ] && [ ! -f "${APP_DIR}/ecosystem.config.cjs" ]; then
    cp "${SRC_ROOT}/ecosystem.config.cjs" "${APP_DIR}/ecosystem.config.cjs"
  fi
  if [ -f "${SRC_ROOT}/.env.example" ] && [ ! -f "${APP_DIR}/.env.example" ]; then
    cp "${SRC_ROOT}/.env.example" "${APP_DIR}/.env.example"
  fi
fi
if [ "${SCRIPT_DIR}" != "${APP_DIR_REAL}/scripts" ]; then
  for f in "${SCRIPT_DIR}"/*.sh; do
    [ -f "${f}" ] || continue
    cp -f "${f}" "${APP_DIR}/scripts/"
  done
fi
chmod +x "${APP_DIR}/scripts/"*.sh 2>/dev/null || true

# Find the .env template: in APP_DIR, or next to the repo/bundle root.
ENV_TEMPLATE=""
for candidate in "${APP_DIR}/.env.example" "${SRC_ROOT}/.env.example"; do
  if [ -f "${candidate}" ]; then
    ENV_TEMPLATE="${candidate}"
    break
  fi
done
if [ -n "${ENV_TEMPLATE}" ] && [ ! -f "${APP_DIR}/.env" ]; then
  cp "${ENV_TEMPLATE}" "${APP_DIR}/.env"
  chmod 600 "${APP_DIR}/.env"
  log "created ${APP_DIR}/.env from ${ENV_TEMPLATE} — edit it and set OWNER_PASSWORD, SESSION_SECRET, GITHUB_REPO."
  if grep -q 'change-me-strong-password\|change-me-random-32-char-secret-key' "${APP_DIR}/.env" 2>/dev/null; then
    log "WARNING: .env still uses the example secrets."
    log "WARNING: the app refuses them in production: set OWNER_PASSWORD and SESSION_SECRET."
  fi
fi

# Keep Termux alive while the screen is off.
termux-wake-lock 2>/dev/null || log "termux-wake-lock unavailable (install termux-api if needed)."

# Read configured names & port for the boot script and final instructions.
APP_NAME="$(env_get PM2_APP_NAME "${APP_DIR}/.env")"; APP_NAME="${APP_NAME:-focus-center}"
UPDATER_NAME="$(env_get UPDATER_APP_NAME "${APP_DIR}/.env")"; UPDATER_NAME="${UPDATER_NAME:-fc-updater}"
TUNNEL_NAME="$(env_get TUNNEL_APP_NAME "${APP_DIR}/.env")"; TUNNEL_NAME="${TUNNEL_NAME:-fc-tunnel}"
APP_PORT="$(env_get PORT "${APP_DIR}/.env")"; APP_PORT="${APP_PORT:-3000}"

# Derive a safe per-project boot filename so multiple projects on one phone
# do not overwrite each other's Termux:Boot hook. If ~/.termux/boot.d exists
# (sequential boot orchestrator setup), install as <priority>-<name>.sh inside
# boot.d/ and remove any legacy un-prefixed duplicate.
BOOT_NAME="${APP_NAME}"
if ! [[ "${BOOT_NAME}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
  BOOT_NAME="focus-center"
fi
BOOT_PRIORITY="$(env_get BOOT_PRIORITY "${APP_DIR}/.env")"; BOOT_PRIORITY="${BOOT_PRIORITY:-10}"
if ! [[ "${BOOT_PRIORITY}" =~ ^[0-9]{1,3}$ ]]; then
  BOOT_PRIORITY="10"
fi
if [ -d "${HOME}/.termux/boot.d" ]; then
  BOOT_DIR="${HOME}/.termux/boot.d"
  BOOT_SCRIPT="${BOOT_DIR}/${BOOT_PRIORITY}-${BOOT_NAME}.sh"
  rm -f "${BOOT_DIR}/${BOOT_NAME}.sh" "${HOME}/.termux/boot/${BOOT_NAME}.sh"
else
  BOOT_DIR="${HOME}/.termux/boot"
  BOOT_SCRIPT="${BOOT_DIR}/${BOOT_NAME}.sh"
fi

# ---------------------------------------------------------------------------
# Autostart on boot (requires the Termux:Boot app)
#
# APP_DIR is POSIX single-quote escaped; the rest of the boot script is
# emitted with a single-quoted heredoc so no variable is expanded prematurely.
# ---------------------------------------------------------------------------
mkdir -p "${BOOT_DIR}"
APP_DIR_ESCAPED="'$(printf '%s' "${APP_DIR}" | sed "s/'/'\\\\''/g")'"
{
  printf '%s\n' '#!/data/data/com.termux/files/usr/bin/sh'
  printf 'APP_DIR=%s\n' "${APP_DIR_ESCAPED}"
  cat <<'EOF'
export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
export TMPDIR="${TMPDIR:-${PREFIX}/tmp}"
export LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-${PREFIX}/lib}"
export PATH="${PREFIX}/bin:${PATH}"
if [ -z "${LD_PRELOAD:-}" ] && [ -r "${PREFIX}/lib/libtermux-exec.so" ]; then
  export LD_PRELOAD="${PREFIX}/lib/libtermux-exec.so"
fi

# Termux:Boot runs sh without termux-exec preloaded in the parent shell, so
# `#!/usr/bin/env node` inside `pm2` fails with "pm2: not found".
run_pm2() {
  if command -v node >/dev/null 2>&1 && [ -f "${PREFIX}/bin/pm2" ]; then
    node "${PREFIX}/bin/pm2" "$@"
  else
    pm2 "$@"
  fi
}

if [ "${BOOT_SEQ:-0}" != "1" ]; then
  exec >> "${HOME}/boot-seq.log" 2>&1
  termux-wake-lock 2>/dev/null || true
  sleep 20
fi

cd "${APP_DIR}" || exit 0

# POSIX sh .env parser matching parseEnvValue() in ecosystem.config.cjs.
read_env() {
  _raw="$(sed -n "s/^[[:space:]]*$1[[:space:]]*=//p" .env 2>/dev/null | tail -n 1 | tr -d '\r')"
  _raw="${_raw#"${_raw%%[![:space:]]*}"}"
  _raw="${_raw%"${_raw##*[![:space:]]}"}"
  case "${_raw}" in
    \"*)
      _raw="${_raw#\"}"
      if [ "${_raw%%\"*}" != "${_raw}" ]; then _raw="${_raw%%\"*}"; fi
      ;;
    \'*)
      _raw="${_raw#\'}"
      if [ "${_raw%%\'*}" != "${_raw}" ]; then _raw="${_raw%%\'*}"; fi
      ;;
    *)
      _raw="${_raw%%[[:blank:]]#*}"
      _raw="${_raw%"${_raw##*[![:space:]]}"}"
      ;;
  esac
  printf '%s' "${_raw}"
}

APP_NAME="$(read_env PM2_APP_NAME)"
APP_NAME="${APP_NAME:-focus-center}"
UPDATER_NAME="$(read_env UPDATER_APP_NAME)"
UPDATER_NAME="${UPDATER_NAME:-fc-updater}"
TUNNEL_NAME="$(read_env TUNNEL_APP_NAME)"
TUNNEL_NAME="${TUNNEL_NAME:-fc-tunnel}"
TUNNEL_TOKEN="$(read_env TUNNEL_TOKEN)"
APP_PORT="$(read_env PORT)"
APP_PORT="${APP_PORT:-3000}"
APP_HOST="$(read_env HOSTNAME)"
case "${APP_HOST}" in
  ""|"0.0.0.0"|"127.0.0.1"|"::") HEALTH_HOST="127.0.0.1" ;;
  \[*\]) HEALTH_HOST="${APP_HOST}" ;;
  *:*) HEALTH_HOST="[${APP_HOST}]" ;;
  *) HEALTH_HOST="${APP_HOST}" ;;
esac

if [ -d current ]; then
  # Start from ecosystem.config.cjs with --update-env instead of `pm2 resurrect`:
  # .env changes apply on every boot and other projects on the daemon are untouched.
  run_pm2 startOrReload ecosystem.config.cjs --only "${APP_NAME}" --update-env
  if [ -n "${TUNNEL_TOKEN}" ]; then
    run_pm2 startOrReload ecosystem.config.cjs --only "${TUNNEL_NAME}" --update-env
  fi

  # Wait briefly for the app to listen before launching the updater, so the
  # updater's boot tick does not mistake a starting app for a dead one.
  _i=0
  while [ "${_i}" -lt 15 ]; do
    if curl -fsS --max-time 2 "http://${HEALTH_HOST}:${APP_PORT}/api/health" >/dev/null 2>&1; then
      break
    fi
    sleep 2
    _i=$((_i + 1))
  done

  run_pm2 startOrReload ecosystem.config.cjs --only "${UPDATER_NAME}" --update-env
  (umask 077 && run_pm2 save >/dev/null 2>&1) || true
  chmod 600 "${HOME}/.pm2/dump.pm2" 2>/dev/null || true
fi
EOF
} > "${BOOT_SCRIPT}"
chmod +x "${BOOT_SCRIPT}"
log "installed Termux:Boot hook (${BOOT_SCRIPT})."
log "install the Termux:Boot app from F-Droid to actually run it at boot."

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
       pm2 start ecosystem.config.cjs --only ${UPDATER_NAME}
       pm2 start ecosystem.config.cjs --only ${TUNNEL_NAME}
       pm2 save
  4. Check:
       pm2 status
       curl -s http://127.0.0.1:${APP_PORT}/api/health
EOF
