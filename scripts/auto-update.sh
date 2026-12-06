#!/usr/bin/env bash
# =============================================================================
# Focus Center — atomic auto-update with migration, health check and rollback.
#
# What it does:
#   1. Asks GitHub for the latest release (or takes a local tarball).
#   2. Downloads focus-center-standalone.tar.gz and verifies its sha256.
#   3. Extracts it into a STAGING directory. The running release is never
#      touched while the app is still up.
#   4. Stops the app, backs up the database, then swaps the staged release
#      into releases/<tag>/ (the previous copy is kept aside, never deleted,
#      so a rollback can restore it).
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
# Env (usually from .env; CLI env overrides .env):
#   APP_DIR        default: parent of scripts/ (or script dir at bundle root)
#   GITHUB_REPO    owner/focus-center (required for GitHub mode)
#   GITHUB_TOKEN   only for private repos
#   PORT           default 3000
#   PM2_APP_NAME   default focus-center
#   KEEP_RELEASES  default 3
#   KEEP_BACKUPS   default 5
# =============================================================================
set -uo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# The script normally lives in <app>/scripts/. The release bundle also ships a
# copy at the app root: there the app dir is the script's own directory, not
# its parent (otherwise APP_DIR would point at $HOME).
if [ "$(basename "${SELF_DIR}")" = "scripts" ]; then
  DEFAULT_APP_DIR="$(cd "${SELF_DIR}/.." && pwd -P)"
else
  DEFAULT_APP_DIR="${SELF_DIR}"
fi
APP_DIR="${APP_DIR:-${DEFAULT_APP_DIR}}"

ASSET_NAME="focus-center-standalone.tar.gz"
RELEASES_DIR="${APP_DIR}/releases"
BACKUP_DIR="${APP_DIR}/backups"
ECOSYSTEM="${APP_DIR}/ecosystem.config.cjs"
PM2_BIN="${PM2_BIN:-pm2}"
TMP_DIR=""

MODE="github"      # github | file | check
TAR_FILE=""
TAG_OVERRIDE=""
FORCE=0
# Monotonic shell clock ($SECONDS) at the last app restart. Immune to NTP
# wall-clock jumps, used to tell a fresh process from a stale one.
RESTART_SEC=0
IN_SWAP=0

log() { printf '[%s] [auto-update] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "ERROR: $*"; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --file)
      [ $# -ge 2 ] || die "--file requires a path"
      MODE="file"; TAR_FILE="$2"; shift 2 ;;
    --tag)
      [ $# -ge 2 ] || die "--tag requires a tag"
      TAG_OVERRIDE="$2"; shift 2 ;;
    --check) MODE="check"; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) sed -n '2,36p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

# ---------------------------------------------------------------------------
# Helpers (.env parsing matches parseEnvValue() in ecosystem.config.cjs)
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
  h="$(trim "${HOSTNAME_OVERRIDE:-$(env_get HOSTNAME "${ENV_FILE}")}")"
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

is_positive_int() {
  case "${1-}" in
    ''|*[!0-9]*) return 1 ;;
  esac
  [ "$1" -ge 1 ]
}

valid_port() {
  is_positive_int "${1-}" && [ "$1" -le 65535 ]
}

curl_escape() {
  local s="${1-}"
  s="${s//$'\r'/}"
  s="${s//$'\n'/}"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '%s' "${s}"
}

save_pm2() {
  (umask 077 && "${PM2_BIN}" save >/dev/null 2>&1) || true
  chmod 600 "${HOME}/.pm2/dump.pm2" 2>/dev/null || true
}

# ---------------------------------------------------------------------------
# Config (read live from .env on every run; CLI env overrides .env)
# ---------------------------------------------------------------------------
ENV_FILE="${APP_DIR}/.env"
GITHUB_REPO="${GITHUB_REPO:-$(env_get GITHUB_REPO "${ENV_FILE}")}"
GITHUB_TOKEN="${GITHUB_TOKEN:-$(env_get GITHUB_TOKEN "${ENV_FILE}")}"
PORT="${PORT:-$(env_get PORT "${ENV_FILE}")}"; PORT="${PORT:-3000}"
PM2_APP_NAME="${PM2_APP_NAME:-$(env_get PM2_APP_NAME "${ENV_FILE}")}"; PM2_APP_NAME="${PM2_APP_NAME:-focus-center}"
TUNNEL_APP_NAME="${TUNNEL_APP_NAME:-$(env_get TUNNEL_APP_NAME "${ENV_FILE}")}"; TUNNEL_APP_NAME="${TUNNEL_APP_NAME:-fc-tunnel}"
KEEP_RELEASES="${KEEP_RELEASES:-$(env_get KEEP_RELEASES "${ENV_FILE}")}"; KEEP_RELEASES="${KEEP_RELEASES:-3}"
KEEP_BACKUPS="${KEEP_BACKUPS:-$(env_get KEEP_BACKUPS "${ENV_FILE}")}"; KEEP_BACKUPS="${KEEP_BACKUPS:-5}"
HEALTH_HOST="$(resolve_health_host)"
DB_FILE="$(resolve_db_path "${APP_DIR}")"

is_positive_int "${KEEP_RELEASES}" || die "KEEP_RELEASES must be a positive integer (got '${KEEP_RELEASES}')"
is_positive_int "${KEEP_BACKUPS}" || die "KEEP_BACKUPS must be a positive integer (got '${KEEP_BACKUPS}')"
valid_port "${PORT}" || die "PORT must be a number between 1 and 65535 (got '${PORT}')"

mkdir -p "${RELEASES_DIR}" "${APP_DIR}/data" "${APP_DIR}/logs" "${BACKUP_DIR}" \
  || die "cannot create app directories"

# ---------------------------------------------------------------------------
# Single-instance lock (shared with install-termux.sh)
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
    if [ -d "${LOCK_FILE}" ]; then
      local legacy_pid=""
      [ -f "${LOCK_FILE}/pid" ] && legacy_pid="$(cat "${LOCK_FILE}/pid" 2>/dev/null || true)"
      if [ -n "${legacy_pid}" ] && kill -0 "${legacy_pid}" 2>/dev/null; then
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

cleanup() {
  release_lock
  if [ -n "${TMP_DIR}" ]; then
    rm -rf "${TMP_DIR}" 2>/dev/null || true
  fi
}

on_signal() {
  local code="$1"
  if [ "${IN_SWAP}" -eq 1 ]; then
    log "interrupted during update swap; rolling back..."
    rollback
  fi
  exit "${code}"
}

trap cleanup EXIT
trap 'on_signal 130' INT
trap 'on_signal 143' TERM

# Read-only --check runs without taking the update lock (so it neither blocks
# updates nor misreports exit 0 while an update is in progress) and uses a
# separate temp prefix (.check-tmp.*) immune to stale .update-tmp.* pruning.
if [ "${MODE}" = "check" ]; then
  TMP_DIR="${APP_DIR}/.check-tmp.$$"
  mkdir -p "${TMP_DIR}" || die "cannot create temp directory"
else
  if ! acquire_lock; then
    log "another update is running; skipping."
    exit 0
  fi
  # Create TMP_DIR only AFTER acquiring the lock so another run's housekeeping
  # can never delete a live run's scratch directory.
  TMP_DIR="${APP_DIR}/.update-tmp.$$"
  mkdir -p "${TMP_DIR}" || die "cannot create temp directory"
fi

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
      # Token passed via stdin config (-K -): never visible in ps / cmdline.
      code="$(printf 'header = "Authorization: Bearer %s"\nurl = "%s"\n' \
        "$(curl_escape "${GITHUB_TOKEN}")" "$(curl_escape "${url}")" \
        | curl -sSL --proto '=https' --proto-redir '=https' --max-time 30 \
            -o "${TMP_DIR}/release.json" -w '%{http_code}' "${headers[@]}" -K - 2>/dev/null || echo 000)"
    else
      code="$(curl -sSL --proto '=https' --proto-redir '=https' --max-time 30 \
        -o "${TMP_DIR}/release.json" -w '%{http_code}' "${headers[@]}" "${url}" 2>/dev/null || echo 000)"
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

# Prints 5 newline-delimited fields (avoiding IFS tab collapsing when a field
# is empty): tag, asset api url, asset browser url, checksum api url, checksum
# browser url.
parse_release() {
  printf '%s' "$1" | ASSET_NAME="${ASSET_NAME}" node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => {
      const asset = process.env.ASSET_NAME || "";
      const clean = (v) => (v ? String(v).replace(/[\r\n]/g, "") : "");
      try {
        const d = JSON.parse(s);
        const a = (d.assets || []).find((x) => x.name === asset);
        const c = (d.assets || []).find((x) => x.name === asset + ".sha256");
        process.stdout.write(
          [
            clean(d.tag_name),
            clean(a && a.url),
            clean(a && a.browser_download_url),
            clean(c && c.url),
            clean(c && c.browser_download_url),
          ].join("\n") + "\n"
        );
      } catch {
        process.stdout.write("\n\n\n\n\n");
      }
    });
  '
}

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
  elif command -v openssl >/dev/null 2>&1; then
    actual="$(openssl dgst -sha256 "${file}" | awk '{print $NF}')"
  else
    log "ERROR: no sha256 tool found (sha256sum, shasum or openssl). Install coreutils."
    return 1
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

warn_placeholder_secrets() {
  local f="${APP_DIR}/.env"
  [ -f "${f}" ] || return 0
  if grep -q 'change-me-strong-password\|change-me-random-32-char-secret-key' "${f}" 2>/dev/null; then
    log "WARNING: ${f} still uses the example secrets."
    log "WARNING: the app refuses them in production: set OWNER_PASSWORD and SESSION_SECRET."
  fi
}

# download <api url> <browser url> <output>
#
# - Never sends GITHUB_TOKEN to any host other than api.github.com.
# - Passes both GITHUB_TOKEN and the pre-signed CDN redirect URL through curl's
#   stdin config (-K -) so neither appears in ps / /proc/<pid>/cmdline.
# - Time budget per file: max 3 * (30s redirect + 120s body + 5s) < 8 min,
#   leaving generous margin inside the 30-minute UPDATE_CRON window.
download() {
  local api_url="$1" browser_url="$2" out="$3" attempt location=""
  for attempt in 1 2 3; do
    if [ -n "${GITHUB_TOKEN}" ]; then
      if [[ "${api_url}" != https://api.github.com/* ]]; then
        log "ERROR: refusing to send GITHUB_TOKEN to unexpected URL '${api_url}'"
        return 1
      fi
      location=""
      location="$(printf 'header = "Authorization: Bearer %s"\nurl = "%s"\n' \
        "$(curl_escape "${GITHUB_TOKEN}")" "$(curl_escape "${api_url}")" \
        | curl -sS --proto '=https' --proto-redir '=https' --max-time 30 \
            -H "Accept: application/octet-stream" \
            -H "User-Agent: focus-center-updater" \
            -o /dev/null -w '%{redirect_url}' -K - 2>/dev/null || true)"
      case "${location}" in
        https://*) ;;
        *) location="" ;;
      esac
      if [ -n "${location}" ]; then
        # Signed URL carries temporary auth: keep it off argv via -K - and send no Bearer token.
        if printf 'url = "%s"\n' "$(curl_escape "${location}")" \
          | curl -fsSL --proto '=https' --proto-redir '=https' --max-time 120 \
              -o "${out}" -K -; then
          return 0
        fi
      else
        if printf 'header = "Authorization: Bearer %s"\nurl = "%s"\n' \
          "$(curl_escape "${GITHUB_TOKEN}")" "$(curl_escape "${api_url}")" \
          | curl -fsS --proto '=https' --max-time 120 \
              -H "Accept: application/octet-stream" \
              -H "User-Agent: focus-center-updater" \
              -o "${out}" -K - 2>/dev/null; then
          return 0
        fi
      fi
    else
      if [[ "${browser_url}" != https://* ]]; then
        log "ERROR: refusing non-HTTPS download URL '${browser_url}'"
        return 1
      fi
      if curl -fsSL --proto '=https' --proto-redir '=https' --max-time 120 \
        -o "${out}" "${browser_url}"; then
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

# Liveness only (3 attempts to avoid restarting on a momentary GC/CPU spike).
app_alive() {
  local attempt body st rel up
  for attempt in 1 2 3; do
    body="$(curl -fsS --max-time 3 "http://${HEALTH_HOST}:${PORT}/api/health" 2>/dev/null || true)"
    if [ -n "${body}" ]; then
      {
        IFS= read -r st
        IFS= read -r rel
        IFS= read -r up
      } < <(read_health_fields "${body}")
      if [ "${st}" = "ok" ]; then
        return 0
      fi
    fi
    [ "${attempt}" -lt 3 ] && sleep 2
  done
  return 1
}

# Strict check for a freshly started release: the answering process must be
# the one we started.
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

  # Fail closed: require both release and uptimeSec.
  if [ -z "${rel}" ] || [ "${rel}" != "${tag}" ]; then
    log "health did not report the expected release (got '${rel:-<none>}', want '${tag}')."
    return 1
  fi
  case "${up}" in
    ''|*[!0-9]*)
      log "health did not report uptimeSec; cannot prove the process was restarted."
      return 1
      ;;
  esac
  elapsed=$((SECONDS - RESTART_SEC))
  if [ "${up}" -gt $((elapsed + 15)) ]; then
    log "health answered by a stale process (uptime ${up}s > ${elapsed}s since restart)."
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------------------
# Resolve which release we are installing
# ---------------------------------------------------------------------------
CURRENT_TAG="$(current_tag)"
LATEST_TAG=""
ASSET_API_URL=""
ASSET_BROWSER_URL=""
SUM_API_URL=""
SUM_BROWSER_URL=""
TAR_PATH=""

if [ "${MODE}" = "file" ]; then
  [ -n "${TAR_FILE}" ] || die "--file needs a path"
  [ -f "${TAR_FILE}" ] || die "archive not found: ${TAR_FILE}"
  TAR_PATH="$(cd "$(dirname "${TAR_FILE}")" && pwd -P)/$(basename "${TAR_FILE}")"
  if [ -f "${TAR_PATH}.sha256" ]; then
    verify_checksum "${TAR_PATH}" "${TAR_PATH}.sha256" || die "checksum verification failed; refusing to install"
  elif [ "${FORCE}" -ne 1 ]; then
    die "no checksum file next to ${TAR_PATH} (${TAR_PATH}.sha256); refusing to install an unverified bundle (use --force to override)"
  else
    log "WARNING: installing ${TAR_PATH} without checksum verification (--force)."
  fi
  LATEST_TAG="${TAG_OVERRIDE:-$(tar -xzOf "${TAR_PATH}" ./RELEASE_TAG 2>/dev/null | head -n 1 | tr -d '\r' | tr -d '[:space:]')}"
  [ -n "${LATEST_TAG}" ] || LATEST_TAG="local-$(date '+%Y%m%d-%H%M%S')"
  LATEST_TAG="${LATEST_TAG//\//-}"
elif [ "${MODE}" = "check" ] || [ "${MODE}" = "github" ]; then
  [ -n "${GITHUB_REPO}" ] || die "GITHUB_REPO is required (set it in .env or the environment)"
  printf '%s' "${GITHUB_REPO}" | grep -Eq '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' \
    || die "invalid GITHUB_REPO: '${GITHUB_REPO}' (expected owner/repo)"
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
  {
    IFS= read -r LATEST_TAG
    IFS= read -r ASSET_API_URL
    IFS= read -r ASSET_BROWSER_URL
    IFS= read -r SUM_API_URL
    IFS= read -r SUM_BROWSER_URL
  } < <(parse_release "${JSON}")
  [ -n "${LATEST_TAG}" ] || die "latest release has no tag"
  [ -n "${ASSET_API_URL}" ] || [ -n "${ASSET_BROWSER_URL}" ] \
    || die "release ${LATEST_TAG} has no asset named ${ASSET_NAME}"
  LATEST_TAG="${LATEST_TAG//\//-}"
fi

valid_tag "${LATEST_TAG}" || die "invalid release tag: '${LATEST_TAG}'"

if [ "${MODE}" = "check" ]; then
  log "current=${CURRENT_TAG:-none} latest=${LATEST_TAG}"
  if [ "${CURRENT_TAG}" = "${LATEST_TAG}" ]; then
    exit 0
  fi
  exit 10
fi

# Only CalVer tags (YYYY.MM.DD-HHMM-RUN) can be compared; local-... and legacy
# tags are always installed.
is_calver() {
  [[ "$1" =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9]{4}-[0-9]+$ ]]
}

# Compare two CalVer tags. The GitHub Actions run number (field 4) is strictly
# monotonic across builds on main, so comparing it FIRST prevents a re-run of
# an older workflow (which carries a newer UTC build time) from bypassing the
# downgrade guard. Returns 0 when equal, 1 when $1 > $2, 2 when $1 < $2.
calver_cmp() {
  local re='^([0-9]{4})\.([0-9]{2})\.([0-9]{2})-([0-9]{4})-([0-9]+)$'
  local a="$1" b="$2" i x y
  local -a fa fb
  [[ "${a}" =~ ${re} ]] || return 3
  fa=("${BASH_REMATCH[@]:1}")
  [[ "${b}" =~ ${re} ]] || return 3
  fb=("${BASH_REMATCH[@]:1}")
  for i in 4 0 1 2 3; do
    x=$((10#${fa[$i]}))
    y=$((10#${fb[$i]}))
    if [ "${x}" -gt "${y}" ]; then return 1; fi
    if [ "${x}" -lt "${y}" ]; then return 2; fi
  done
  return 0
}

# Refuse downgrades unless --force is explicitly passed.
if [ "${FORCE}" -ne 1 ] && [ -n "${CURRENT_TAG}" ] \
   && is_calver "${CURRENT_TAG}" && is_calver "${LATEST_TAG}"; then
  calver_cmp "${LATEST_TAG}" "${CURRENT_TAG}"
  case "$?" in
    2)
      log "remote ${LATEST_TAG} is older than the running ${CURRENT_TAG}; skipping."
      exit 0
      ;;
  esac
fi

if [ "${CURRENT_TAG}" = "${LATEST_TAG}" ] && [ "${FORCE}" -ne 1 ]; then
  if app_alive; then
    log "already on ${LATEST_TAG}; nothing to do."
    exit 0
  fi
  log "already on ${LATEST_TAG} but the app is not answering; restarting it..."
  RESTART_SEC="${SECONDS}"
  restart_app || die "cannot restart ${PM2_APP_NAME}"
  for _ in $(seq 1 45); do
    if health_ok "${CURRENT_TAG}"; then
      save_pm2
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
  # Fail closed before downloading a large tarball if checksum asset is missing.
  if [ -z "${SUM_API_URL}" ] && [ -z "${SUM_BROWSER_URL}" ]; then
    die "release ${LATEST_TAG} publishes no ${ASSET_NAME}.sha256; refusing to install an unverified bundle"
  fi
  TAR_PATH="${TMP_DIR}/${ASSET_NAME}"
  rm -f "${TAR_PATH}"
  log "downloading ${ASSET_NAME}..."
  download "${ASSET_API_URL}" "${ASSET_BROWSER_URL}" "${TAR_PATH}" || die "download failed"

  SUM_PATH="${TMP_DIR}/${ASSET_NAME}.sha256"
  log "downloading checksum..."
  download "${SUM_API_URL}" "${SUM_BROWSER_URL}" "${SUM_PATH}" || die "cannot download the checksum file"
  verify_checksum "${TAR_PATH}" "${SUM_PATH}" || die "checksum verification failed; refusing to install"
fi

log "validating archive..."
tar -tzf "${TAR_PATH}" >/dev/null 2>&1 || die "archive is corrupt: ${TAR_PATH}"

# ---------------------------------------------------------------------------
# Stage the new release OUTSIDE releases/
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

# Fresh install (no ecosystem.config.cjs yet): seed it from the release.
if [ ! -f "${ECOSYSTEM}" ] && [ -f "${STAGE_DIR}/ecosystem.config.cjs" ]; then
  mkdir -p "${APP_DIR}"
  cp -f "${STAGE_DIR}/ecosystem.config.cjs" "${ECOSYSTEM}.new" 2>/dev/null \
    && mv -f "${ECOSYSTEM}.new" "${ECOSYSTEM}" \
    || die "cannot install ecosystem.config.cjs from the release"
  log "installed ecosystem.config.cjs from the release."
elif [ ! -f "${ECOSYSTEM}" ]; then
  rm -rf "${STAGE_DIR}"
  die "missing ${ECOSYSTEM}; run scripts/bootstrap-termux.sh first"
fi

# ---------------------------------------------------------------------------
# Rollback helper
# ---------------------------------------------------------------------------
PREV_TARGET="$(readlink "${APP_DIR}/current" 2>/dev/null || true)"
BACKUP_FILE=""
OLD_RELEASE_DIR=""    # previous content of RELEASE_DIR (moved aside)
NEW_RELEASE_DIR=""    # failed release, kept aside for inspection
OLD_ECOSYSTEM=""      # previous ecosystem.config.cjs, restored on rollback
ECOSYSTEM_CHANGED=0
RELEASE_INSTALLED=0

rollback() {
  IN_SWAP=0
  log "rolling back to ${PREV_TARGET:-<none>}..."

  # 0. Stop the app BEFORE touching any file or restoring the DB.
  "${PM2_BIN}" stop "${PM2_APP_NAME}" >/dev/null 2>&1 || true

  # 1. Restore previous content of releases/<tag> (for --force reinstalls).
  if [ -n "${OLD_RELEASE_DIR}" ] && [ -d "${OLD_RELEASE_DIR}" ]; then
    if [ -e "${RELEASE_DIR}" ]; then
      NEW_RELEASE_DIR="${RELEASES_DIR}/.failed-${LATEST_TAG}-$(date '+%s')-$$"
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

  # 4. Restore previous ecosystem.config.cjs atomically.
  if [ -n "${OLD_ECOSYSTEM}" ] && [ -f "${OLD_ECOSYSTEM}" ]; then
    if mv -f "${OLD_ECOSYSTEM}" "${ECOSYSTEM}" 2>/dev/null; then
      OLD_ECOSYSTEM=""
      log "previous ecosystem.config.cjs restored."
    else
      log "ERROR: failed to restore previous ecosystem.config.cjs"
    fi
  fi

  # 5. Restart the previous release and wait for it.
  local ok=0
  if [ -n "${PREV_TARGET}" ]; then
    RESTART_SEC="${SECONDS}"
    restart_app >/dev/null 2>&1 || true
    local i
    for i in $(seq 1 30); do
      if health_ok "$(basename "${PREV_TARGET}")"; then
        ok=1
        break
      fi
      sleep 2
    done
  else
    "${PM2_BIN}" delete "${PM2_APP_NAME}" >/dev/null 2>&1 || true
    log "no previous release; application stopped."
  fi

  save_pm2

  if [ "${ok}" -ne 1 ] && [ -n "${PREV_TARGET}" ]; then
    log "ERROR: the previous release is not healthy either."
    log "ERROR: the app is DOWN — check 'pm2 logs ${PM2_APP_NAME}' and 'pm2 status'."
  elif [ "${ok}" -eq 1 ]; then
    log "rollback healthy on $(basename "${PREV_TARGET}")."
  fi

  if [ -n "${NEW_RELEASE_DIR}" ]; then
    log "failed release kept at ${NEW_RELEASE_DIR} for inspection."
  elif [ "${RELEASE_INSTALLED}" -eq 1 ] && [ -d "${RELEASE_DIR}" ]; then
    log "failed release kept at ${RELEASE_DIR} for inspection."
  fi
  exit 1
}

# ---------------------------------------------------------------------------
# Stop -> migrate legacy dir -> backup DB -> swap release -> switch symlink -> start
# ---------------------------------------------------------------------------
IN_SWAP=1

if "${PM2_BIN}" describe "${PM2_APP_NAME}" >/dev/null 2>&1; then
  log "stopping ${PM2_APP_NAME} for a consistent database backup..."
  "${PM2_BIN}" stop "${PM2_APP_NAME}" >/dev/null 2>&1 || true
fi

# Migrate a pre-symlink layout (current as a real directory) AFTER stopping the app.
if [ -e "${APP_DIR}/current" ] && [ ! -L "${APP_DIR}/current" ]; then
  LEGACY_NAME="current.legacy.$(date '+%s')-$$"
  if ! mv "${APP_DIR}/current" "${APP_DIR}/${LEGACY_NAME}"; then
    log "ERROR: cannot migrate legacy current directory"
    rollback
  fi
  PREV_TARGET="${LEGACY_NAME}"
fi

if [ -f "${DB_FILE}" ]; then
  BACKUP_FILE="${BACKUP_DIR}/focus-center-$(date '+%Y%m%d-%H%M%S')-$$.db"
  # Plain copy (not cp -a): backup must have a fresh mtime so ls -1t pruning
  # keeps it as the newest backup.
  if ! (cp --preserve=mode "${DB_FILE}" "${BACKUP_FILE}" 2>/dev/null || cp "${DB_FILE}" "${BACKUP_FILE}"); then
    BACKUP_FILE=""
    log "ERROR: cannot back up database"
    rollback
  fi
  log "database backed up to ${BACKUP_FILE}"
fi

# Move an existing releases/<tag> aside (never deleted) so rollback can restore it.
if [ -e "${RELEASE_DIR}" ]; then
  OLD_RELEASE_DIR="${RELEASES_DIR}/.old-${LATEST_TAG}-$(date '+%s')-$$"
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
RELEASE_INSTALLED=1
# Set mtime to install time so ls -1dt pruning does not rely on tar build mtime.
touch "${RELEASE_DIR}" 2>/dev/null || true

if ! ln -sfn "releases/${LATEST_TAG}" "${APP_DIR}/current"; then
  log "ERROR: cannot switch current symlink"
  rollback
fi

# Swap ecosystem.config.cjs BEFORE starting the new release (tarball install
# only, and only when the file actually changed). Kept in .prev for rollback.
if [ ! -d "${APP_DIR}/.git" ] && [ -f "${RELEASE_DIR}/ecosystem.config.cjs" ]; then
  if [ ! -f "${ECOSYSTEM}" ] || ! cmp -s "${RELEASE_DIR}/ecosystem.config.cjs" "${ECOSYSTEM}"; then
    if [ -f "${ECOSYSTEM}" ]; then
      if cp -f "${ECOSYSTEM}" "${APP_DIR}/.ecosystem.config.cjs.prev" 2>/dev/null; then
        OLD_ECOSYSTEM="${APP_DIR}/.ecosystem.config.cjs.prev"
      fi
    fi
    if cp -f "${RELEASE_DIR}/ecosystem.config.cjs" "${ECOSYSTEM}.new" 2>/dev/null \
      && mv -f "${ECOSYSTEM}.new" "${ECOSYSTEM}" 2>/dev/null; then
      ECOSYSTEM_CHANGED=1
      log "ecosystem.config.cjs updated from the release."
    else
      rm -f "${ECOSYSTEM}.new" "${OLD_ECOSYSTEM}" 2>/dev/null || true
      OLD_ECOSYSTEM=""
      log "WARNING: could not update ecosystem.config.cjs from the release"
    fi
  fi
fi

log "starting PM2 app '${PM2_APP_NAME}' (Drizzle migrations run on boot)..."
RESTART_SEC="${SECONDS}"
if ! restart_app; then
  rollback
fi

# ---------------------------------------------------------------------------
# Verify the NEW release is actually serving
# ---------------------------------------------------------------------------
log "waiting for health of ${LATEST_TAG} on ${HEALTH_HOST}:${PORT}..."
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

IN_SWAP=0
if [ -n "${OLD_ECOSYSTEM}" ]; then
  rm -f "${OLD_ECOSYSTEM}" 2>/dev/null || true
  OLD_ECOSYSTEM=""
fi
save_pm2

# ---------------------------------------------------------------------------
# Housekeeping (only after the new release is proven healthy)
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

if [ -n "${BACKUP_FILE}" ]; then
  count=0
  while IFS= read -r f; do
    count=$((count + 1))
    [ "${count}" -gt "${KEEP_BACKUPS}" ] || continue
    rm -f "${f}"
  done < <(ls -1t "${BACKUP_DIR}"/focus-center-*.db 2>/dev/null)
fi

# Prune invalid-DB backups next to the configured DB_FILE.
DB_DIR="$(dirname "${DB_FILE}")"
DB_BASE="$(basename "${DB_FILE}")"
count=0
while IFS= read -r f; do
  count=$((count + 1))
  [ "${count}" -gt 3 ] || continue
  rm -f "${f}"
done < <(ls -1t "${DB_DIR}/${DB_BASE}".error-*.bak 2>/dev/null)

# Prune scratch directories of crashed runs whose PID is no longer alive.
for stale in "${APP_DIR}"/.update-tmp.*; do
  [ -d "${stale}" ] || continue
  [ "${stale}" = "${TMP_DIR}" ] && continue
  stale_pid="${stale##*.}"
  case "${stale_pid}" in
    ''|*[!0-9]*) ;;
    *)
      if kill -0 "${stale_pid}" 2>/dev/null; then
        continue
      fi
      ;;
  esac
  rm -rf "${stale}" 2>/dev/null || true
done

# Self-update shared scripts on tarball installs (no git checkout).
if [ ! -d "${APP_DIR}/.git" ] && [ -d "${RELEASE_DIR}/scripts" ]; then
  mkdir -p "${APP_DIR}/scripts" 2>/dev/null || true
  for s in "${RELEASE_DIR}/scripts"/*.sh; do
    [ -f "${s}" ] || continue
    base="$(basename "${s}")"
    cp -f "${s}" "${APP_DIR}/scripts/${base}.new" 2>/dev/null \
      && chmod +x "${APP_DIR}/scripts/${base}.new" \
      && mv -f "${APP_DIR}/scripts/${base}.new" "${APP_DIR}/scripts/${base}" \
      || rm -f "${APP_DIR}/scripts/${base}.new" 2>/dev/null || true
  done
  # Keep the optional root copy in sync if the user has one.
  if [ -f "${APP_DIR}/auto-update.sh" ] && [ -f "${RELEASE_DIR}/scripts/auto-update.sh" ]; then
    cp -f "${RELEASE_DIR}/scripts/auto-update.sh" "${APP_DIR}/auto-update.sh.new" 2>/dev/null \
      && chmod +x "${APP_DIR}/auto-update.sh.new" \
      && mv -f "${APP_DIR}/auto-update.sh.new" "${APP_DIR}/auto-update.sh" \
      || rm -f "${APP_DIR}/auto-update.sh.new" 2>/dev/null || true
  fi
fi

# Reload the tunnel ONLY if ecosystem.config.cjs actually changed and the
# tunnel is already registered in PM2 (passing ${ECOSYSTEM} so PM2 re-reads
# .env and filter_env). fc-updater reads .env fresh on every run, so it does
# not need to restart itself here.
if [ "${ECOSYSTEM_CHANGED}" -eq 1 ] && "${PM2_BIN}" describe "${TUNNEL_APP_NAME}" >/dev/null 2>&1; then
  log "reloading ${TUNNEL_APP_NAME} from updated ecosystem.config.cjs..."
  "${PM2_BIN}" startOrReload "${ECOSYSTEM}" --only "${TUNNEL_APP_NAME}" --update-env >/dev/null 2>&1 || true
  save_pm2
fi

warn_placeholder_secrets
log "SUCCESS: ${LATEST_TAG} is live and healthy."
exit 0
