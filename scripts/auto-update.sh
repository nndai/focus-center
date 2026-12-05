#!/usr/bin/env bash
# =============================================================================
# Focus Center — atomic auto-update with migration, health check and rollback.
#
# What it does:
#   1. Asks GitHub for the latest release (or takes a local tarball).
#   2. Downloads focus-center-standalone.tar.gz and validates it.
#   3. Extracts it into a STAGING directory. The running release is never
#      touched while the app is still up.
#   4. Stops the app, backs up data/focus-center.db, then swaps the staged
#      release into releases/<tag>/ (the previous copy is kept aside, never
#      deleted, so a rollback can restore it).
#   5. Flips the ./current symlink and restarts PM2.
#   6. Drizzle runs pending migrations on boot.
#   7. Polls /api/health until the NEW release answers.
#   8. On any failure: restores the previous release + symlink + database and
#      restarts it.
#
# Usage:
#   bash scripts/auto-update.sh                      # check GitHub + update
#   bash scripts/auto-update.sh --check              # only report (exit 10 = update available)
#   bash scripts/auto-update.sh --file build.tar.gz  # install a local archive
#   bash scripts/auto-update.sh --force              # reinstall even if tag is current
#
# Env (usually from .env or PM2):
#   APP_DIR        default: parent of this script
#   GITHUB_REPO    owner/focus-center (required for GitHub mode)
#   GITHUB_TOKEN   only for private repos
#   PORT           default 3000
#   PM2_APP_NAME   default focus-center
#   KEEP_RELEASES  default 3
#   KEEP_BACKUPS   default 5
# =============================================================================
set -uo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The script normally lives in <app>/scripts/. The release bundle also ships a
# copy at the app root: there the app dir is the script's own directory, not
# its parent (otherwise APP_DIR would point at $HOME).
if [ "$(basename "${SELF_DIR}")" = "scripts" ]; then
  DEFAULT_APP_DIR="$(cd "${SELF_DIR}/.." && pwd)"
else
  DEFAULT_APP_DIR="${SELF_DIR}"
fi
APP_DIR="${APP_DIR:-${DEFAULT_APP_DIR}}"

ASSET_NAME="focus-center-standalone.tar.gz"
TMP_DIR="${APP_DIR}/.update-tmp"
RELEASES_DIR="${APP_DIR}/releases"
BACKUP_DIR="${APP_DIR}/backups"
DB_FILE="${APP_DIR}/data/focus-center.db"
LOCK_DIR="${APP_DIR}/.update.lock"
ECOSYSTEM="${APP_DIR}/ecosystem.config.cjs"
PM2_BIN="${PM2_BIN:-pm2}"

MODE="github"      # github | file | check
TAR_FILE=""
TAG_OVERRIDE=""
FORCE=0
# Epoch of our last app restart. The health check compares the answering
# process uptime against it, to tell a fresh process from a stale one.
RESTART_EPOCH=0

log() { printf '[%s] [auto-update] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "ERROR: $*"; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --file) MODE="file"; TAR_FILE="${2:-}"; shift 2 ;;
    --tag) TAG_OVERRIDE="${2:-}"; shift 2 ;;
    --check) MODE="check"; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) sed -n '2,40p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

# ---------------------------------------------------------------------------
# Config helpers
# ---------------------------------------------------------------------------
env_get() {
  local key="$1" file="${APP_DIR}/.env"
  [ -f "${file}" ] || return 0
  sed -n "s/^${key}=//p" "${file}" | tail -n 1 | tr -d '\r' \
    | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

GITHUB_REPO="${GITHUB_REPO:-$(env_get GITHUB_REPO)}"
GITHUB_TOKEN="${GITHUB_TOKEN:-$(env_get GITHUB_TOKEN)}"
PORT="${PORT:-$(env_get PORT)}"; PORT="${PORT:-3000}"
PM2_APP_NAME="${PM2_APP_NAME:-$(env_get PM2_APP_NAME)}"; PM2_APP_NAME="${PM2_APP_NAME:-focus-center}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
KEEP_BACKUPS="${KEEP_BACKUPS:-5}"

mkdir -p "${RELEASES_DIR}" "${APP_DIR}/data" "${APP_DIR}/logs" "${BACKUP_DIR}" "${TMP_DIR}" || die "cannot create app directories"

# ---------------------------------------------------------------------------
# Single-instance lock (stale locks are reclaimed by PID)
# ---------------------------------------------------------------------------
if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
  # The other instance may have created the lock a moment ago and not written
  # its pid yet: wait for the pid file instead of treating the lock as stale.
  waited=0
  while [ ! -f "${LOCK_DIR}/pid" ] && [ "${waited}" -lt 20 ]; do
    sleep 0.1
    waited=$((waited + 1))
  done
  if [ -f "${LOCK_DIR}/pid" ] && kill -0 "$(cat "${LOCK_DIR}/pid" 2>/dev/null)" 2>/dev/null; then
    # Android recycles PIDs quickly, so an old PID may still look alive: a lock
    # older than 2 hours is stale no matter what its PID says.
    if ! find "${LOCK_DIR}" -maxdepth 0 -mmin +120 2>/dev/null | grep -q .; then
      log "another update is already running (pid $(cat "${LOCK_DIR}/pid")); skipping."
      exit 0
    fi
    log "lock is older than 2 hours; treating it as stale."
  fi
  log "removing stale lock."
  rm -rf "${LOCK_DIR}"
  mkdir "${LOCK_DIR}" 2>/dev/null || die "cannot acquire update lock"
fi
echo "$$" > "${LOCK_DIR}/pid"
cleanup() { rm -rf "${LOCK_DIR}" "${TMP_DIR}"; }
trap cleanup EXIT

current_tag() {
  local link="${APP_DIR}/current"
  if [ -L "${link}" ]; then
    basename "$(readlink "${link}")"
  fi
}

# ---------------------------------------------------------------------------
# GitHub release discovery
# ---------------------------------------------------------------------------
github_json() {
  local url="https://api.github.com/repos/${GITHUB_REPO}/releases/latest"
  local attempt code
  local headers=(
    -H "Accept: application/vnd.github+json"
    -H "User-Agent: focus-center-updater"
  )
  for attempt in 1 2 3; do
    if [ -n "${GITHUB_TOKEN}" ]; then
      # The token is piped in through stdin: it must never show up in the
      # process list of the device (ps / /proc/<pid>/cmdline).
      code="$(printf '%s\n' "Authorization: Bearer ${GITHUB_TOKEN}" \
        | curl -sSL --max-time 30 -o "${TMP_DIR}/release.json" \
            -w '%{http_code}' "${headers[@]}" --header @- "${url}" 2>/dev/null || echo 000)"
    else
      code="$(curl -sSL --max-time 30 -o "${TMP_DIR}/release.json" \
        -w '%{http_code}' "${headers[@]}" "${url}" 2>/dev/null || echo 000)"
    fi
    case "${code}" in
      200)
        JSON="$(cat "${TMP_DIR}/release.json")"
        return 0
        ;;
      404)
        # The repository exists but has no published release yet.
        return 2
        ;;
    esac
    log "GitHub API attempt ${attempt} failed (HTTP ${code}); retrying in 5s..."
    sleep 5
  done
  return 1
}

parse_release() {
  printf '%s' "$1" | ASSET_NAME="${ASSET_NAME}" node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => {
      const asset = process.env.ASSET_NAME || "";
      try {
        const d = JSON.parse(s);
        const a = (d.assets || []).find((x) => x.name === asset);
        const c = (d.assets || []).find((x) => x.name === asset + ".sha256");
        process.stdout.write(
          (d.tag_name || "") + "\t" +
          (a ? a.browser_download_url : "") + "\t" +
          (c ? c.browser_download_url : "") + "\n"
        );
      } catch {
        process.stdout.write("\t\t\n");
      }
    });
  '
}

# Verify the downloaded archive against the sha256 published with the
# release. A mismatch means the artifact was tampered with or corrupted: the
# install must stop instead of running unknown code on the phone.
verify_checksum() {
  local file="$1" sum_file="$2" expected actual
  expected="$(awk '{print $1; exit}' "${sum_file}" 2>/dev/null | tr -d '\r')"
  if [ -z "${expected}" ]; then
    log "ERROR: checksum file is empty or unreadable: ${sum_file}"
    return 1
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "${file}" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "${file}" | awk '{print $1}')"
  else
    log "WARNING: no sha256 tool found; cannot verify $(basename "${file}")."
    return 0
  fi
  if [ "${expected}" != "${actual}" ]; then
    log "ERROR: checksum mismatch for $(basename "${file}")"
    log "  expected: ${expected}"
    log "  actual:   ${actual}"
    return 1
  fi
  log "checksum verified: sha256 ${actual}"
  return 0
}

download() {
  local url="$1" out="$2" attempt
  for attempt in 1 2 3; do
    if [ -n "${GITHUB_TOKEN}" ]; then
      if printf '%s\n' "Authorization: Bearer ${GITHUB_TOKEN}" \
        | curl -fL --max-time 120 --retry 1 --header @- -o "${out}" "${url}"; then
        return 0
      fi
    else
      if curl -fL --max-time 120 --retry 1 -o "${out}" "${url}"; then
        return 0
      fi
    fi
    log "download attempt ${attempt} failed; retrying in 5s..."
    sleep 5
  done
  return 1
}

# Delete + start instead of reload: PM2 caches the resolved script path, and
# --only keeps fc-updater/fc-tunnel untouched (same file defines all three).
restart_app() {
  "${PM2_BIN}" delete "${PM2_APP_NAME}" >/dev/null 2>&1 || true
  "${PM2_BIN}" start "${ECOSYSTEM}" --only "${PM2_APP_NAME}" --update-env
}

# Liveness only, no freshness rule: a long-running healthy app must never be
# mistaken for a stale process.
app_alive() {
  local body
  body="$(curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" 2>/dev/null || true)"
  [ -n "${body}" ] || return 1
  printf '%s' "${body}" | grep -q '"status":"ok"'
}

# Strict check for a freshly started release: the answering process must be
# the one we started.
health_ok() {
  local tag="$1" body rel up elapsed
  body="$(curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" 2>/dev/null || true)"
  [ -n "${body}" ] || return 1
  printf '%s' "${body}" | grep -q '"status":"ok"' || return 1

  # Fail closed: the health endpoint of the current release always reports
  # "release" and "uptimeSec". If they are missing we cannot prove that the
  # answering process is the release we just started.
  rel="$(printf '%s' "${body}" | sed -n 's/.*"release":"\([^"]*\)".*/\1/p')"
  if [ -z "${rel}" ] || [ "${rel}" != "${tag}" ]; then
    log "health did not report the expected release (got '${rel:-<none>}', want '${tag}')."
    return 1
  fi
  # The answering process must be the one we started. Compare its uptime
  # with the time elapsed since our own restart instead of a fixed threshold:
  # a slow boot (heavy migration) is legitimate, a stale process is not.
  up="$(printf '%s' "${body}" | sed -n 's/.*"uptimeSec":\([0-9][0-9]*\).*/\1/p')"
  if [ -z "${up}" ]; then
    log "health did not report uptimeSec; cannot prove the process was restarted."
    return 1
  fi
  if [ "${RESTART_EPOCH}" -gt 0 ]; then
    elapsed=$(( $(date +%s) - RESTART_EPOCH ))
    if [ "${up}" -gt $((elapsed + 15)) ]; then
      log "health answered by a stale process (uptime ${up}s > ${elapsed}s since restart)."
      return 1
    fi
  elif [ "${up}" -gt 180 ]; then
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------------------
# Resolve which release we are installing
# ---------------------------------------------------------------------------
CURRENT_TAG="$(current_tag)"
LATEST_TAG=""
DOWNLOAD_URL=""
TAR_PATH=""

if [ "${MODE}" = "file" ]; then
  [ -n "${TAR_FILE}" ] || die "--file needs a path"
  [ -f "${TAR_FILE}" ] || die "archive not found: ${TAR_FILE}"
  TAR_PATH="$(cd "$(dirname "${TAR_FILE}")" && pwd)/$(basename "${TAR_FILE}")"
  if [ -f "${TAR_PATH}.sha256" ]; then
    verify_checksum "${TAR_PATH}" "${TAR_PATH}.sha256" || die "checksum verification failed; refusing to install"
  fi
  LATEST_TAG="${TAG_OVERRIDE:-$(tar -xzOf "${TAR_PATH}" ./RELEASE_TAG 2>/dev/null | head -n 1 | tr -d '\r')}"
  [ -n "${LATEST_TAG}" ] || LATEST_TAG="local-$(date '+%Y%m%d-%H%M%S')"
  LATEST_TAG="${LATEST_TAG//\//-}"
elif [ "${MODE}" = "check" ] || [ "${MODE}" = "github" ]; then
  [ -n "${GITHUB_REPO}" ] || die "GITHUB_REPO is required (set it in .env or the environment)"
  log "checking latest release of ${GITHUB_REPO}..."
  github_json
  case $? in
    0) ;;
    2)
      log "no release published for ${GITHUB_REPO} yet; nothing to do."
      exit 0
      ;;
    *) die "could not reach the GitHub API" ;;
  esac
  IFS=$'\t' read -r LATEST_TAG DOWNLOAD_URL CHECKSUM_URL < <(parse_release "${JSON}")
  [ -n "${LATEST_TAG}" ] || die "latest release has no tag"
  [ -n "${DOWNLOAD_URL}" ] || die "release ${LATEST_TAG} has no asset named ${ASSET_NAME}"
  LATEST_TAG="${LATEST_TAG//\//-}"
fi

if [ "${MODE}" = "check" ]; then
  log "current=${CURRENT_TAG:-none} latest=${LATEST_TAG}"
  if [ "${CURRENT_TAG}" = "${LATEST_TAG}" ]; then
    exit 0
  fi
  exit 10
fi

# Only CalVer tags (2026.12.06-0003-5) can be compared; local-... and
# legacy build-... tags are always installed.
is_calver() {
  [[ "$1" =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9]{4}-[0-9]+$ ]]
}

if [ -n "${CURRENT_TAG}" ] && is_calver "${CURRENT_TAG}" && is_calver "${LATEST_TAG}" \
   && [[ "${LATEST_TAG}" < "${CURRENT_TAG}" ]]; then
  log "remote ${LATEST_TAG} is older than the running ${CURRENT_TAG}; skipping."
  exit 0
fi

if [ "${CURRENT_TAG}" = "${LATEST_TAG}" ] && [ "${FORCE}" -ne 1 ]; then
  # The tag is current, but the app may be dead (killed mid-update, crashed
  # after a reboot, ...). Restart it instead of leaving the phone offline.
  if app_alive; then
    log "already on ${LATEST_TAG}; nothing to do."
    exit 0
  fi
  log "already on ${LATEST_TAG} but the app is not answering; restarting it..."
  RESTART_EPOCH="$(date +%s)"
  restart_app || die "cannot restart ${PM2_APP_NAME}"
  for _ in $(seq 1 45); do
    if health_ok "${CURRENT_TAG}"; then
      "${PM2_BIN}" save >/dev/null 2>&1 || true
      log "${CURRENT_TAG} is healthy again."
      exit 0
    fi
    sleep 2
  done
  die "app did not come back up on ${CURRENT_TAG}"
fi

log "current=${CURRENT_TAG:-none} target=${LATEST_TAG}"

# ---------------------------------------------------------------------------
# Fetch + validate archive
# ---------------------------------------------------------------------------
if [ "${MODE}" = "github" ]; then
  TAR_PATH="${TMP_DIR}/${ASSET_NAME}"
  rm -f "${TAR_PATH}"
  log "downloading ${ASSET_NAME}..."
  download "${DOWNLOAD_URL}" "${TAR_PATH}" || die "download failed"

  if [ -n "${CHECKSUM_URL}" ]; then
    SUM_PATH="${TMP_DIR}/${ASSET_NAME}.sha256"
    log "downloading checksum..."
    download "${CHECKSUM_URL}" "${SUM_PATH}" || die "cannot download the checksum file"
    verify_checksum "${TAR_PATH}" "${SUM_PATH}" || die "checksum verification failed; refusing to install"
  else
    log "WARNING: this release publishes no ${ASSET_NAME}.sha256; skipping integrity verification."
  fi
fi

log "validating archive..."
tar -tzf "${TAR_PATH}" >/dev/null 2>&1 || die "archive is corrupt: ${TAR_PATH}"

# ---------------------------------------------------------------------------
# Stage the new release OUTSIDE releases/
#
# The extraction happens while the app is still running, into a staging
# directory. Nothing in releases/ and nothing the running app uses is touched
# until the new content is complete and verified.
# ---------------------------------------------------------------------------
STAGE_DIR="${TMP_DIR}/stage-${LATEST_TAG}"
RELEASE_DIR="${RELEASES_DIR}/${LATEST_TAG}"

rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}"
log "staging release into ${STAGE_DIR}..."
if ! tar -xzf "${TAR_PATH}" -C "${STAGE_DIR}"; then
  rm -rf "${STAGE_DIR}"
  die "extraction failed"
fi

for required in server.js .next/static drizzle node_modules/sql.js/dist/sql-wasm.wasm; do
  if [ ! -e "${STAGE_DIR}/${required}" ]; then
    rm -rf "${STAGE_DIR}"
    die "release is incomplete (missing ${required})"
  fi
done
if [ ! -f "${ECOSYSTEM}" ]; then
  rm -rf "${STAGE_DIR}"
  die "missing ${ECOSYSTEM}; run scripts/bootstrap-termux.sh first"
fi

# ---------------------------------------------------------------------------
# Stop -> backup DB -> swap release -> switch symlink -> start
# ---------------------------------------------------------------------------
PREV_TARGET="$(readlink "${APP_DIR}/current" 2>/dev/null || true)"

# Migrate a pre-symlink layout (current as a real directory) on first run.
if [ -e "${APP_DIR}/current" ] && [ ! -L "${APP_DIR}/current" ]; then
  LEGACY_NAME="current.legacy.$(date '+%s')"
  mv "${APP_DIR}/current" "${APP_DIR}/${LEGACY_NAME}"
  PREV_TARGET="${LEGACY_NAME}"
fi

BACKUP_FILE=""
OLD_RELEASE_DIR=""    # where the previous content of RELEASE_DIR was moved
NEW_RELEASE_DIR=""    # the failed release, kept aside for inspection


rollback() {
  log "rolling back to ${PREV_TARGET:-<none>}..."

  # 1. Put the previous content of releases/<tag> back (needed when the same
  #    tag was force-reinstalled and the new content turned out to be broken).
  if [ -n "${OLD_RELEASE_DIR}" ] && [ -d "${OLD_RELEASE_DIR}" ]; then
    if [ -e "${RELEASE_DIR}" ]; then
      NEW_RELEASE_DIR="${RELEASES_DIR}/.failed-${LATEST_TAG}-$(date '+%s')"
      mv "${RELEASE_DIR}" "${NEW_RELEASE_DIR}" 2>/dev/null || rm -rf "${RELEASE_DIR}"
    fi
    if mv "${OLD_RELEASE_DIR}" "${RELEASE_DIR}" 2>/dev/null; then
      OLD_RELEASE_DIR=""
      log "previous content of releases/${LATEST_TAG} restored."
    else
      log "ERROR: could not restore releases/${LATEST_TAG} from ${OLD_RELEASE_DIR}"
    fi
  fi

  # 2. Point ./current back at the previous release.
  if [ -n "${PREV_TARGET}" ]; then
    ln -sfn "${PREV_TARGET}" "${APP_DIR}/current"
  else
    rm -f "${APP_DIR}/current"
  fi

  # 3. Restore the database backup. The broken process may still be
  #    running and sql.js rewrites the whole DB file on every write, so stop
  #    it first or it would overwrite the file we just restored.
  if [ -n "${BACKUP_FILE}" ] && [ -f "${BACKUP_FILE}" ]; then
    "${PM2_BIN}" stop "${PM2_APP_NAME}" >/dev/null 2>&1 || true
    cp -a "${BACKUP_FILE}" "${DB_FILE}"
    log "database restored from ${BACKUP_FILE}"
  fi

  # 4. Restart the previous release and wait for it.
  if [ -n "${PREV_TARGET}" ]; then
    RESTART_EPOCH="$(date +%s)"
    restart_app >/dev/null 2>&1 || true
    local i
    for i in $(seq 1 30); do
      if health_ok "$(basename "${PREV_TARGET}")"; then
        log "rollback healthy on $(basename "${PREV_TARGET}")."
        break
      fi
      sleep 2
    done
  else
    "${PM2_BIN}" delete "${PM2_APP_NAME}" >/dev/null 2>&1 || true
    log "no previous release; application stopped."
  fi

  # Keep the PM2 dump in sync: pm2 resurrect reads it, and the app must
  # come back with the previous release (APP_RELEASE is baked at start).
  "${PM2_BIN}" save >/dev/null 2>&1 || true

  if [ -n "${NEW_RELEASE_DIR}" ]; then
    log "failed release kept at ${NEW_RELEASE_DIR} for inspection."
  else
    log "failed release kept at ${RELEASE_DIR} for inspection."
  fi
  exit 1
}

# Stop the app first so sql.js is not writing the database while we copy it.
if "${PM2_BIN}" describe "${PM2_APP_NAME}" >/dev/null 2>&1; then
  log "stopping ${PM2_APP_NAME} for a consistent database backup..."
  "${PM2_BIN}" stop "${PM2_APP_NAME}" >/dev/null 2>&1 || true
fi

if [ -f "${DB_FILE}" ]; then
  BACKUP_FILE="${BACKUP_DIR}/focus-center-$(date '+%Y%m%d-%H%M%S').db"
  if ! cp -a "${DB_FILE}" "${BACKUP_FILE}"; then
    BACKUP_FILE=""
    log "ERROR: cannot back up database"
    rollback
  fi
  log "database backed up to ${BACKUP_FILE}"
  ls -1t "${BACKUP_DIR}"/focus-center-*.db 2>/dev/null \
    | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
  # Invalid-DB backups (.error-*.bak) are never pruned by the app.
  ls -1t "${APP_DIR}/data/"*.error-*.bak 2>/dev/null \
    | tail -n +4 | xargs -r rm -f
fi

# The app is stopped: now it is safe to swap the release directory. An existing
# releases/<tag> is MOVED ASIDE (never deleted) so the rollback can restore it.
if [ -e "${RELEASE_DIR}" ]; then
  OLD_RELEASE_DIR="${RELEASES_DIR}/.old-${LATEST_TAG}-$(date '+%s')"
  if ! mv "${RELEASE_DIR}" "${OLD_RELEASE_DIR}"; then
    OLD_RELEASE_DIR=""
    log "ERROR: cannot move the existing releases/${LATEST_TAG} aside"
    rollback
  fi
  log "previous releases/${LATEST_TAG} kept at ${OLD_RELEASE_DIR}"
fi

if ! mv "${STAGE_DIR}" "${RELEASE_DIR}"; then
  log "ERROR: cannot install the staged release into ${RELEASE_DIR}"
  rollback
fi

if ! ln -sfn "releases/${LATEST_TAG}" "${APP_DIR}/current"; then
  log "ERROR: cannot switch current symlink"
  rollback
fi

log "starting PM2 app '${PM2_APP_NAME}' (Drizzle migrations run on boot)..."
RESTART_EPOCH="$(date +%s)"
if ! restart_app; then
  rollback
fi

# ---------------------------------------------------------------------------
# Verify the NEW release is actually serving
# ---------------------------------------------------------------------------
log "waiting for health of ${LATEST_TAG} on port ${PORT}..."
HEALTH_OK=0
for _ in $(seq 1 45); do
  if health_ok "${LATEST_TAG}"; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

if [ "${HEALTH_OK}" -ne 1 ]; then
  log "health check failed; recent logs:"
  "${PM2_BIN}" logs "${PM2_APP_NAME}" --lines 40 --nostream 2>/dev/null || true
  rollback
fi

"${PM2_BIN}" save >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
# Housekeeping
# ---------------------------------------------------------------------------
log "pruning old releases (keeping ${KEEP_RELEASES})..."
ls -1dt "${RELEASES_DIR}"/* 2>/dev/null \
  | tail -n +$((KEEP_RELEASES + 1)) \
  | while IFS= read -r dir; do
      [ -d "${dir}" ] || continue
      [ "${dir}" = "${RELEASE_DIR}" ] && continue
      [ "${dir}" = "${OLD_RELEASE_DIR}" ] && continue
      rm -rf "${dir}"
    done

# Superseded copies (.old-*) and failed releases (.failed-*) are kept for a
# short while so a manual rollback is still possible, then pruned.
for kind in old failed; do
  ls -1dt "${RELEASES_DIR}/.${kind}-"* 2>/dev/null \
    | tail -n +3 \
    | while IFS= read -r dir; do
        [ -d "${dir}" ] || continue
        [ "${dir}" = "${OLD_RELEASE_DIR}" ] && continue
        [ "${dir}" = "${NEW_RELEASE_DIR}" ] && continue
        rm -rf "${dir}"
      done
done

# Self-update the shared control files when this is a tarball install (no git
# checkout). All local settings live in .env, so refreshing the PM2 config is
# safe and keeps --only/stop-backup logic current.
if [ ! -d "${APP_DIR}/.git" ] && [ -f "${RELEASE_DIR}/scripts/auto-update.sh" ]; then
  cp -f "${RELEASE_DIR}/scripts/auto-update.sh" "${APP_DIR}/scripts/auto-update.sh.new" 2>/dev/null \
    && chmod +x "${APP_DIR}/scripts/auto-update.sh.new" \
    && mv -f "${APP_DIR}/scripts/auto-update.sh.new" "${APP_DIR}/scripts/auto-update.sh" \
    || true
  if [ -f "${RELEASE_DIR}/ecosystem.config.cjs" ]; then
    cp -f "${RELEASE_DIR}/ecosystem.config.cjs" "${APP_DIR}/ecosystem.config.cjs.new" 2>/dev/null \
      && mv -f "${APP_DIR}/ecosystem.config.cjs.new" "${APP_DIR}/ecosystem.config.cjs" \
      || true
  fi
fi

log "SUCCESS: ${LATEST_TAG} is live and healthy."
exit 0
