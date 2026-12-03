#!/usr/bin/env bash
set -euo pipefail

# Script triển khai nhanh trên điện thoại (Termux + PM2)
# Cách dùng: ./scripts/deploy-termux.sh focus-center-standalone.tar.gz

ARCHIVE_PATH="${1:-focus-center-standalone.tar.gz}"

if [ ! -f "$ARCHIVE_PATH" ]; then
  echo "Không tìm thấy file bản build: $ARCHIVE_PATH"
  exit 1
fi

mkdir -p data
rm -rf standalone
tar -xzf "$ARCHIVE_PATH" -C .

if pm2 describe focus-center > /dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs --update-env
else
  pm2 start ecosystem.config.cjs
fi

pm2 save
echo "Đã triển khai Focus Center thành công! Dữ liệu ./data/focus-center.db được giữ nguyên."
