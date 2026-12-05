#!/usr/bin/env bash
# =============================================================================
# Focus Center — first install from an extracted release bundle.
#
# Two ways to use it:
#
#   A) Extract the bundle flat into the app directory, then run it:
#        mkdir -p ~/focus-center
#        tar -xzf focus-center-standalone.tar.gz -C ~/focus-center
#        cd ~/focus-center && bash install.sh
#
#   B) Extract somewhere else and point APP_DIR at the destination:
#        APP_DIR=~/focus-center bash /tmp/bundle/install.sh
#
# It moves the app payload into releases/<tag>/ and points ./current at it,
# so later updates can be atomic and rolled back. .env and data/ are never
# touched.
# =============================================================================
set -euo pipefail

SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-${SRC_DIR}}"
TAG="$(cat "${SRC_DIR}/RELEASE_TAG" 2>/dev/null | tr -d '\r' || true)"
TAG="${TAG:-local-$(date '+%Y%m%d-%H%M%S')}"
TAG="${TAG//\//-}"

RELEASE_DIR="${APP_DIR}/releases/${TAG}"
PORT="${PORT:-3000}"

log() { printf '[install] %s\n' "$*"; }

log "app dir: ${APP_DIR}"
log "release: ${TAG}"

mkdir -p "${APP_DIR}/releases" "${APP_DIR}/data" "${APP_DIR}/logs" "${APP_DIR}/backups"

# Shared control files: only install them if missing so local edits survive.
if [ "${SRC_DIR}" != "${APP_DIR}" ]; then
  for f in ecosystem.config.cjs .env.example; do
    if [ -f "${SRC_DIR}/${f}" ] && [ ! -f "${APP_DIR}/${f}" ]; then
      cp -a "${SRC_DIR}/${f}" "${APP_DIR}/${f}"
    fi
  done
  mkdir -p "${APP_DIR}/scripts"
  if [ -d "${SRC_DIR}/scripts" ]; then
    cp -a "${SRC_DIR}/scripts/." "${APP_DIR}/scripts/"
  fi
fi
chmod +x "${APP_DIR}/scripts/"*.sh 2>/dev/null || true

# Move (flat extraction) or copy the payload into an immutable release dir.
# An existing release with the same tag is moved aside (never deleted), so a
# failed reinstall of the running tag can still be rolled back.
if [ -e "${RELEASE_DIR}" ]; then
  OLD_RELEASE_DIR="${APP_DIR}/releases/.old-${TAG}-$(date '+%s')"
  mv "${RELEASE_DIR}" "${OLD_RELEASE_DIR}"
  log "existing releases/${TAG} moved aside to ${OLD_RELEASE_DIR}"
fi
mkdir -p "${RELEASE_DIR}"
for item in server.js .next node_modules drizzle; do
  if [ ! -e "${SRC_DIR}/${item}" ]; then
    log "ERROR: bundle is missing ${item}"
    exit 1
  fi
  if [ "${SRC_DIR}" = "${APP_DIR}" ]; then
    mv "${SRC_DIR}/${item}" "${RELEASE_DIR}/"
  else
    cp -a "${SRC_DIR}/${item}" "${RELEASE_DIR}/"
  fi
done

# First run: seed .env from the example so the user only has to edit secrets.
if [ ! -f "${APP_DIR}/.env" ] && [ -f "${APP_DIR}/.env.example" ]; then
  cp "${APP_DIR}/.env.example" "${APP_DIR}/.env"
  chmod 600 "${APP_DIR}/.env"
  log "created ${APP_DIR}/.env from .env.example — edit it before exposing the app!"
fi

# Point current at the new release.
if [ -e "${APP_DIR}/current" ] && [ ! -L "${APP_DIR}/current" ]; then
  mv "${APP_DIR}/current" "${APP_DIR}/current.legacy.$(date '+%s')"
fi
ln -sfn "releases/${TAG}" "${APP_DIR}/current"

if ! command -v pm2 >/dev/null 2>&1; then
  log "ERROR: pm2 not found. Run scripts/bootstrap-termux.sh first."
  exit 1
fi

APP_NAME="$(sed -n 's/^PM2_APP_NAME=//p' "${APP_DIR}/.env" 2>/dev/null | tail -n 1 | tr -d "\"'")"
APP_NAME="${APP_NAME:-focus-center}"

log "starting PM2 app '${APP_NAME}'..."
pm2 delete "${APP_NAME}" >/dev/null 2>&1 || true
pm2 start "${APP_DIR}/ecosystem.config.cjs" --only "${APP_NAME}" --update-env
pm2 save >/dev/null 2>&1 || true

# If .env defines a custom port, use it for the health check.
if [ -f "${APP_DIR}/.env" ]; then
  ENV_PORT="$(sed -n 's/^PORT=//p' "${APP_DIR}/.env" | tail -n 1 | tr -d "\"'")"
  [ -n "${ENV_PORT}" ] && PORT="${ENV_PORT}"
fi

log "waiting for health on port ${PORT}..."
OK=0
for _ in $(seq 1 45); do
  BODY="$(curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" 2>/dev/null || true)"
  if printf '%s' "${BODY}" | grep -q '"status":"ok"'; then
    # The answering process must be the one we just installed.
    REL="$(printf '%s' "${BODY}" | sed -n 's/.*"release":"\([^"]*\)".*/\1/p')"
    if [ -z "${REL}" ] || [ "${REL}" = "${TAG}" ]; then
      OK=1
      break
    fi
  fi
  sleep 2
done

if [ "${OK}" -ne 1 ]; then
  log "health check failed; recent logs:"
  pm2 logs "${APP_NAME}" --lines 40 --nostream 2>/dev/null || true
  exit 1
fi

log "installed ${TAG} and it is healthy."
log "next: edit ${APP_DIR}/.env, then enable auto-update + tunnel with:"
log "  pm2 start ${APP_DIR}/ecosystem.config.cjs --only fc-updater --update-env"
log "  pm2 start ${APP_DIR}/ecosystem.config.cjs --only fc-tunnel --update-env"
log "  pm2 save"
