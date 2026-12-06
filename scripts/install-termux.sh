#!/usr/bin/env bash
# =============================================================================
# Focus Center — first install from an extracted release bundle.
#
# Two ways to use it:
#
#   A) Extract the bundle flat into the app directory, then run it:
#        mkdir -p ~/focus-center
#        tar -xzf focus-center-standalone.tar.gz -C ~/focus-center
#        cd ~/focus-center && bash scripts/install-termux.sh
#
#   B) Extract somewhere else and point APP_DIR at the destination:
#        APP_DIR=~/focus-center bash /tmp/bundle/scripts/install-termux.sh
#
# Options:
#   --force   allow installing a bundle without MANIFEST.sha256
#
# It moves/copies the app payload into releases/<tag>/ and points ./current at
# it, so later updates can be atomic and rolled back. .env and data/ are never
# touched.
# =============================================================================
set -uo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
if [ "$(basename "${SELF_DIR}")" = "scripts" ] && [ -f "${SELF_DIR}/../server.js" ]; then
  SRC_DIR="$(cd "${SELF_DIR}/.." && pwd -P)"
else
  SRC_DIR="${SELF_DIR}"
fi
APP_DIR="${APP_DIR:-${SRC_DIR}}"
PM2_BIN="${PM2_BIN:-pm2}"
FORCE=0

log() { printf '[install] %s\n' "$*"; }
die() { log "ERROR: $*"; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1; shift ;;
    -h|--help) sed -n '2,22p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

# ---------------------------------------------------------------------------
# Helpers (.env parsing matches ecosystem.config.cjs exactly)
# ---------------------------------------------------------------------------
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

resolve_db_path() {
  local root="${1:-${APP_DIR}}" configured
  configured="$(trim "$(env_get DATABASE_PATH "${root}/.env")")"
  case "${configured}" in
    /*) printf '%s' "${configured}" ;;
    "") printf '%s' "${root}/data/focus-center.db" ;;
    *)  printf '%s' "${root}/${configured#./}" ;;
  esac
}

resolve_health_host() {
  local h
  h="$(trim "$(env_get HOSTNAME "${APP_DIR}/.env")")"
  case "${h}" in
    ""|"0.0.0.0"|"127.0.0.1"|"::") printf '%s' "127.0.0.1" ;;
    \[*\]) printf '%s' "${h}" ;;
    *:*) printf '[%s]' "${h}" ;;
    *) printf '%s' "${h}" ;;
  esac
}

valid_tag() {
  [[ "${1-}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]
}

valid_port() {
  case "${1-}" in
    ''|*[!0-9]*) return 1 ;;
  esac
  [ "$1" -ge 1 ] && [ "$1" -le 65535 ]
}

save_pm2() {
  (umask 077 && "${PM2_BIN}" save >/dev/null 2>&1) || true
  chmod 600 "${HOME}/.pm2/dump.pm2" 2>/dev/null || true
}

# ---------------------------------------------------------------------------
# Single-instance lock (shared with auto-update.sh)
#
# Uses kernel flock(1) when available (zero TOCTOU, auto-released by the
# kernel even on SIGKILL). Falls back to an atomic mkdir lock with post-rename
# ownership verification when flock is not installed.
# ---------------------------------------------------------------------------
LOCK_MODE=""
LOCK_FILE=""
LOCK_DIR=""

acquire_lock() {
  LOCK_FILE="${APP_DIR}/.update.lock"
  LOCK_DIR="${APP_DIR}/.update.lock.d"

  if command -v flock >/dev/null 2>&1; then
    # Clean up a legacy lock directory left by an older version if its owner is dead.
    if [ -d "${LOCK_FILE}" ]; then
      local legacy_pid=""
      [ -f "${LOCK_FILE}/pid" ] && legacy_pid="$(cat "${LOCK_FILE}/pid" 2>/dev/null || true)"
      if [ -n "${legacy_pid}" ] && kill -0 "${legacy_pid}" 2>/dev/null; then
        log "another update is already running (pid ${legacy_pid})."
        return 1
      fi
      rm -rf "${LOCK_FILE}" 2>/dev/null || return 1
    fi
    exec 9>>"${LOCK_FILE}" 2>/dev/null || return 1
    if ! flock -n 9; then
      exec 9>&- 2>/dev/null || true
      return 1
    fi
    printf '%s\n' "$$" > "${LOCK_FILE}" 2>/dev/null || true
    LOCK_MODE="flock"
    return 0
  fi

  # Fallback when flock is unavailable.
  if mkdir "${LOCK_DIR}" 2>/dev/null; then
    printf '%s\n' "$$" > "${LOCK_DIR}/pid.tmp" 2>/dev/null \
      && mv -f "${LOCK_DIR}/pid.tmp" "${LOCK_DIR}/pid" 2>/dev/null || true
    LOCK_MODE="mkdir"
    return 0
  fi
  local waited=0 other="" stale="" moved_pid=""
  while [ ! -f "${LOCK_DIR}/pid" ] && [ "${waited}" -lt 50 ]; do
    sleep 0.1
    waited=$((waited + 1))
  done
  [ -f "${LOCK_DIR}/pid" ] && other="$(cat "${LOCK_DIR}/pid" 2>/dev/null || true)"
  if [ -n "${other}" ] && kill -0 "${other}" 2>/dev/null; then
    if ! find "${LOCK_DIR}" -maxdepth 0 -mmin +120 2>/dev/null | grep -q .; then
      return 1
    fi
    log "lock is older than 2 hours; treating it as stale."
  fi
  stale="${LOCK_DIR}.stale.$$"
  if ! mv "${LOCK_DIR}" "${stale}" 2>/dev/null; then
    return 1
  fi
  # Guard against TOCTOU: if a new live process acquired the lock between our
  # check and mv (or is mid-writing pid.tmp), put its lock back and yield.
  [ -f "${stale}/pid" ] && moved_pid="$(cat "${stale}/pid" 2>/dev/null || true)"
  if [ -f "${stale}/pid.tmp" ] \
    || { [ -n "${moved_pid}" ] && [ "${moved_pid}" != "${other}" ] && kill -0 "${moved_pid}" 2>/dev/null; }; then
    mv "${stale}" "${LOCK_DIR}" 2>/dev/null || true
    return 1
  fi
  rm -rf "${stale}" 2>/dev/null || true
  if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
    return 1
  fi
  printf '%s\n' "$$" > "${LOCK_DIR}/pid.tmp" 2>/dev/null \
    && mv -f "${LOCK_DIR}/pid.tmp" "${LOCK_DIR}/pid" 2>/dev/null || true
  LOCK_MODE="mkdir"
  return 0
}

release_lock() {
  if [ "${LOCK_MODE}" = "flock" ]; then
    # Never unlink a flock file: closing fd 9 releases the lock cleanly.
    exec 9>&- 2>/dev/null || true
    LOCK_MODE=""
  elif [ "${LOCK_MODE}" = "mkdir" ]; then
    local pid=""
    [ -f "${LOCK_DIR}/pid" ] && pid="$(cat "${LOCK_DIR}/pid" 2>/dev/null || true)"
    if [ "${pid}" = "$$" ]; then
      rm -rf "${LOCK_DIR}" 2>/dev/null || true
    fi
    LOCK_MODE=""
  fi
}

# ---------------------------------------------------------------------------
# Verify MANIFEST.sha256 (supports sha256sum, shasum, openssl)
# ---------------------------------------------------------------------------
verify_manifest() {
  local dir="$1"
  local manifest="${dir}/MANIFEST.sha256"
  if [ ! -f "${manifest}" ]; then
    if [ "${FORCE}" -eq 1 ]; then
      log "WARNING: no MANIFEST.sha256 in the bundle; continuing because --force was set."
      return 0
    fi
    die "bundle has no MANIFEST.sha256; refusing to install an unverified bundle (use --force to override)"
  fi

  if command -v sha256sum >/dev/null 2>&1; then
    (cd "${dir}" && sha256sum -c MANIFEST.sha256 >/dev/null 2>&1) \
      || die "bundle does not match MANIFEST.sha256 (corrupted or tampered download)"
  elif command -v shasum >/dev/null 2>&1; then
    (cd "${dir}" && shasum -a 256 -c MANIFEST.sha256 >/dev/null 2>&1) \
      || die "bundle does not match MANIFEST.sha256 (corrupted or tampered download)"
  elif command -v openssl >/dev/null 2>&1; then
    local line expected rel actual
    while IFS= read -r line || [ -n "${line}" ]; do
      line="${line%$'\r'}"
      [ -n "${line}" ] || continue
      expected="${line%% *}"
      rel="${line#* }"
      rel="${rel# }"
      rel="${rel#\*}"
      [ -f "${dir}/${rel}" ] || die "MANIFEST.sha256 missing file: ${rel}"
      actual="$(openssl dgst -sha256 "${dir}/${rel}" | awk '{print $NF}')"
      [ "${expected}" = "${actual}" ] || die "MANIFEST.sha256 mismatch for ${rel}"
    done < "${manifest}"
  else
    die "no sha256 tool found (sha256sum, shasum or openssl); refusing to install an unverified bundle"
  fi
  log "bundle verified against MANIFEST.sha256"
}

# Parse status, release, uptimeSec from /api/health in one call.
# Never falls back to sed when node is present (fail-closed).
read_health_fields() {
  local body="${1-}"
  if command -v node >/dev/null 2>&1; then
    printf '%s' "${body}" | node -e '
      let s = "";
      process.stdin.on("data", (d) => (s += d));
      process.stdin.on("end", () => {
        try {
          const o = JSON.parse(s);
          const pick = (k) => {
            const v = o && o[k];
            return v === undefined || v === null ? "" : String(v).replace(/[\r\n]/g, "");
          };
          process.stdout.write([pick("status"), pick("release"), pick("uptimeSec")].join("\n") + "\n");
        } catch {
          process.stdout.write("\n\n\n");
        }
      });
    ' 2>/dev/null || printf '\n\n\n'
  else
    local f val
    for f in status release uptimeSec; do
      val="$(printf '%s' "${body}" | sed -n "s/.*\"${f}\":[[:space:]]*\\([^,}]*\\).*/\\1/p" | tr -d '"' | tr -d ' ' | head -n 1)"
      printf '%s\n' "${val}"
    done
  fi
}

health_ok() {
  local tag="$1" body st rel up elapsed
  body="$(curl -fsS --max-time 3 "http://${HEALTH_HOST}:${PORT}/api/health" 2>/dev/null || true)"
  [ -n "${body}" ] || return 1
  {
    IFS= read -r st
    IFS= read -r rel
    IFS= read -r up
  } < <(read_health_fields "${body}")
  [ "${st}" = "ok" ] || return 1
  [ -n "${rel}" ] && [ "${rel}" = "${tag}" ] || return 1
  case "${up}" in
    ''|*[!0-9]*) return 1 ;;
  esac
  elapsed=$((SECONDS - RESTART_SEC))
  [ "${up}" -le $((elapsed + 15)) ]
}

# ---------------------------------------------------------------------------
# Release tag & pre-flight checks (before mutating APP_DIR or stopping PM2)
# ---------------------------------------------------------------------------
TAG=""
if [ -f "${SRC_DIR}/RELEASE_TAG" ]; then
  TAG="$(tr -d '\r' < "${SRC_DIR}/RELEASE_TAG" | head -n 1 | tr -d '[:space:]')"
fi
TAG="${TAG:-local-$(date '+%Y%m%d-%H%M%S')}"
TAG="${TAG//\//-}"
valid_tag "${TAG}" || die "invalid release tag '${TAG}'"

# Create APP_DIR layout BEFORE acquiring the lock (required for Option B when
# APP_DIR does not exist yet).
mkdir -p "${APP_DIR}/releases" "${APP_DIR}/data" "${APP_DIR}/logs" "${APP_DIR}/backups" \
  || die "cannot create app directories under ${APP_DIR}"
APP_DIR_REAL="$(cd "${APP_DIR}" && pwd -P)"

RELEASE_DIR="${APP_DIR}/releases/${TAG}"
BACKUP_DIR="${APP_DIR}/backups"
ENV_FILE="${APP_DIR}/.env"
ECOSYSTEM="${APP_DIR}/ecosystem.config.cjs"

log "app dir: ${APP_DIR}"
log "release: ${TAG}"

IN_SWAP=0
PREV_TARGET=""
BACKUP_FILE=""
OLD_RELEASE_DIR=""
NEW_RELEASE_DIR=""
RESTART_SEC=0

cleanup() {
  release_lock
}
on_signal() {
  local code="$1"
  if [ "${IN_SWAP}" -eq 1 ]; then
    log "interrupted during install; rolling back..."
    rollback
  fi
  exit "${code}"
}
trap cleanup EXIT
trap 'on_signal 130' INT
trap 'on_signal 143' TERM

if ! acquire_lock; then
  die "another update is running; aborting the install."
fi

# Verify bundle integrity and completeness BEFORE touching any file in APP_DIR
# or stopping the running app.
verify_manifest "${SRC_DIR}"
for required in server.js .next .next/static node_modules node_modules/sql.js/dist/sql-wasm.wasm drizzle; do
  [ -e "${SRC_DIR}/${required}" ] || die "bundle is incomplete (missing ${required})"
done
command -v "${PM2_BIN}" >/dev/null 2>&1 || die "${PM2_BIN} not found. Run scripts/bootstrap-termux.sh first."

# Shared control files: install only after verification passes.
if [ "${SRC_DIR}" != "${APP_DIR_REAL}" ]; then
  for f in ecosystem.config.cjs .env.example; do
    if [ -f "${SRC_DIR}/${f}" ] && [ ! -f "${APP_DIR}/${f}" ]; then
      cp -a "${SRC_DIR}/${f}" "${APP_DIR}/${f}" || die "cannot copy ${f}"
    fi
  done
  mkdir -p "${APP_DIR}/scripts"
  if [ -d "${SRC_DIR}/scripts" ]; then
    for s in "${SRC_DIR}/scripts"/*.sh; do
      [ -f "${s}" ] || continue
      base="$(basename "${s}")"
      cp -f "${s}" "${APP_DIR}/scripts/${base}.new" \
        && chmod +x "${APP_DIR}/scripts/${base}.new" \
        && mv -f "${APP_DIR}/scripts/${base}.new" "${APP_DIR}/scripts/${base}" \
        || die "cannot install scripts/${base}"
    done
  fi
fi
chmod +x "${APP_DIR}/scripts/"*.sh 2>/dev/null || true

[ -f "${ECOSYSTEM}" ] || die "missing ${ECOSYSTEM}; run scripts/bootstrap-termux.sh first"

# First run: seed .env from the example so the user only has to edit secrets.
if [ ! -f "${ENV_FILE}" ] && [ -f "${APP_DIR}/.env.example" ]; then
  cp "${APP_DIR}/.env.example" "${ENV_FILE}" || die "cannot create ${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  log "created ${ENV_FILE} from .env.example — edit it before exposing the app!"
  if grep -q 'change-me-strong-password\|change-me-random-32-char-secret-key' "${ENV_FILE}" 2>/dev/null; then
    log "WARNING: .env still uses the example secrets."
    log "WARNING: the app refuses them in production: set OWNER_PASSWORD and SESSION_SECRET."
  fi
fi

APP_NAME="$(env_get PM2_APP_NAME "${ENV_FILE}")"; APP_NAME="${APP_NAME:-focus-center}"
PORT="$(env_get PORT "${ENV_FILE}")"; PORT="${PORT:-3000}"
valid_port "${PORT}" || die "PORT must be a number between 1 and 65535 (got '${PORT}')"
HEALTH_HOST="$(resolve_health_host)"
DB_FILE="$(resolve_db_path "${APP_DIR}")"

# ---------------------------------------------------------------------------
# Rollback helper (stops PM2 FIRST, restores release + symlink + DB atomically)
# ---------------------------------------------------------------------------
rollback() {
  IN_SWAP=0
  log "rolling back to ${PREV_TARGET:-<none>}..."

  # 0. Stop the app BEFORE touching any release files or the database.
  "${PM2_BIN}" stop "${APP_NAME}" >/dev/null 2>&1 || true

  # 1. Restore previous content of releases/<tag> if we replaced the same tag.
  if [ -n "${OLD_RELEASE_DIR}" ] && [ -d "${OLD_RELEASE_DIR}" ]; then
    if [ -e "${RELEASE_DIR}" ]; then
      NEW_RELEASE_DIR="${APP_DIR}/releases/.failed-${TAG}-$(date '+%s')-$$"
      mv "${RELEASE_DIR}" "${NEW_RELEASE_DIR}" 2>/dev/null || rm -rf "${RELEASE_DIR}"
    fi
    if mv "${OLD_RELEASE_DIR}" "${RELEASE_DIR}" 2>/dev/null; then
      OLD_RELEASE_DIR=""
      log "previous content of releases/${TAG} restored."
    else
      log "ERROR: could not restore releases/${TAG} from ${OLD_RELEASE_DIR}"
    fi
  fi

  # 2. Restore ./current symlink (or remove it if there was no previous release).
  if [ -n "${PREV_TARGET}" ]; then
    ln -sfn "${PREV_TARGET}" "${APP_DIR}/current"
  else
    rm -f "${APP_DIR}/current"
  fi

  # 3. Restore the database backup atomically.
  if [ -n "${BACKUP_FILE}" ] && [ -f "${BACKUP_FILE}" ]; then
    local restore_tmp="${DB_FILE}.restore.$$"
    if (cp --preserve=mode "${BACKUP_FILE}" "${restore_tmp}" 2>/dev/null || cp "${BACKUP_FILE}" "${restore_tmp}") \
      && mv -f "${restore_tmp}" "${DB_FILE}"; then
      log "database restored from ${BACKUP_FILE}"
    else
      rm -f "${restore_tmp}" 2>/dev/null || true
      log "ERROR: failed to restore database from ${BACKUP_FILE}"
    fi
  fi

  # 4. Restart the previous release (or keep app deleted if first install).
  local ok=0
  if [ -n "${PREV_TARGET}" ]; then
    RESTART_SEC="${SECONDS}"
    "${PM2_BIN}" delete "${APP_NAME}" >/dev/null 2>&1 || true
    "${PM2_BIN}" start "${ECOSYSTEM}" --only "${APP_NAME}" --update-env >/dev/null 2>&1 || true
    local i
    for i in $(seq 1 30); do
      if health_ok "$(basename "${PREV_TARGET}")"; then
        ok=1
        break
      fi
      sleep 2
    done
  else
    "${PM2_BIN}" delete "${APP_NAME}" >/dev/null 2>&1 || true
    log "no previous release; application stopped."
  fi

  save_pm2

  if [ "${ok}" -eq 1 ]; then
    log "rollback healthy on $(basename "${PREV_TARGET}")."
  elif [ -n "${PREV_TARGET}" ]; then
    log "ERROR: the previous release is not healthy either — check 'pm2 logs ${APP_NAME}'."
  fi
  exit 1
}

# ---------------------------------------------------------------------------
# Stop -> backup DB -> install release -> switch symlink -> start -> verify
# ---------------------------------------------------------------------------
PREV_TARGET="$(readlink "${APP_DIR}/current" 2>/dev/null || true)"
IN_SWAP=1

if "${PM2_BIN}" describe "${APP_NAME}" >/dev/null 2>&1; then
  log "stopping PM2 app '${APP_NAME}'..."
  "${PM2_BIN}" stop "${APP_NAME}" >/dev/null 2>&1 || true
fi

# Migrate a pre-symlink layout (current as a real directory) AFTER stopping the app.
if [ -e "${APP_DIR}/current" ] && [ ! -L "${APP_DIR}/current" ]; then
  LEGACY_NAME="current.legacy.$(date '+%s')-$$"
  mv "${APP_DIR}/current" "${APP_DIR}/${LEGACY_NAME}" || rollback
  PREV_TARGET="${LEGACY_NAME}"
fi

if [ -f "${DB_FILE}" ]; then
  BACKUP_FILE="${BACKUP_DIR}/focus-center-$(date '+%Y%m%d-%H%M%S')-$$.db"
  if ! (cp --preserve=mode "${DB_FILE}" "${BACKUP_FILE}" 2>/dev/null || cp "${DB_FILE}" "${BACKUP_FILE}"); then
    BACKUP_FILE=""
    log "ERROR: cannot back up the database"
    rollback
  fi
  log "database backed up to ${BACKUP_FILE}"
fi

# Move an existing release with the same tag aside (never deleted) for rollback.
if [ -e "${RELEASE_DIR}" ]; then
  OLD_RELEASE_DIR="${APP_DIR}/releases/.old-${TAG}-$(date '+%s')-$$"
  if ! mv "${RELEASE_DIR}" "${OLD_RELEASE_DIR}"; then
    OLD_RELEASE_DIR=""
    log "ERROR: cannot move existing releases/${TAG} aside"
    rollback
  fi
  log "existing releases/${TAG} moved aside to ${OLD_RELEASE_DIR}"
fi

mkdir -p "${RELEASE_DIR}" || rollback

for item in server.js .next node_modules drizzle; do
  if [ "${SRC_DIR}" = "${APP_DIR_REAL}" ]; then
    mv "${SRC_DIR}/${item}" "${RELEASE_DIR}/" || rollback
  else
    cp -a "${SRC_DIR}/${item}" "${RELEASE_DIR}/" || rollback
  fi
done

for item in RELEASE_TAG package.json public MANIFEST.sha256; do
  if [ -e "${SRC_DIR}/${item}" ]; then
    if [ "${SRC_DIR}" = "${APP_DIR_REAL}" ]; then
      mv "${SRC_DIR}/${item}" "${RELEASE_DIR}/" || rollback
    else
      cp -a "${SRC_DIR}/${item}" "${RELEASE_DIR}/" || rollback
    fi
  fi
done
touch "${RELEASE_DIR}" 2>/dev/null || true

ln -sfn "releases/${TAG}" "${APP_DIR}/current" || rollback

log "starting PM2 app '${APP_NAME}'..."
RESTART_SEC="${SECONDS}"
"${PM2_BIN}" delete "${APP_NAME}" >/dev/null 2>&1 || true
if ! "${PM2_BIN}" start "${ECOSYSTEM}" --only "${APP_NAME}" --update-env; then
  log "ERROR: pm2 start failed"
  rollback
fi

log "waiting for health of ${TAG} on ${HEALTH_HOST}:${PORT}..."
OK=0
for _ in $(seq 1 45); do
  if health_ok "${TAG}"; then
    OK=1
    break
  fi
  sleep 2
done

if [ "${OK}" -ne 1 ]; then
  log "health check failed; recent logs:"
  "${PM2_BIN}" logs "${APP_NAME}" --lines 40 --nostream 2>/dev/null || true
  rollback
fi

IN_SWAP=0
save_pm2

UPDATER_NAME="$(env_get UPDATER_APP_NAME "${ENV_FILE}")"; UPDATER_NAME="${UPDATER_NAME:-fc-updater}"
TUNNEL_NAME="$(env_get TUNNEL_APP_NAME "${ENV_FILE}")"; TUNNEL_NAME="${TUNNEL_NAME:-fc-tunnel}"

log "installed ${TAG} and it is healthy."
log "next: edit ${ENV_FILE}, then enable auto-update + tunnel with:"
log "  pm2 start ${ECOSYSTEM} --only ${UPDATER_NAME} --update-env"
log "  pm2 start ${ECOSYSTEM} --only ${TUNNEL_NAME} --update-env"
log "  pm2 save"
