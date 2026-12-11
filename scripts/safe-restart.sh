#!/usr/bin/env bash
# 安全重启 HalfThereClass：先备份 SQLite（含 WAL），再 checkpoint，再 restart。
# 用法：sudo bash scripts/safe-restart.sh
set -euo pipefail

ROOT="${INSTALL_DIR:-/opt/HalfThereClass}"
BACKEND="${ROOT}/backend"
DB="${BACKEND}/prisma/dev.db"
STAMP="$(date +%Y%m%d%H%M%S)"
BACKUP_DIR="${BACKEND}/prisma/backups"
SERVICE="${SERVICE_NAME:-halfthereclass}"

mkdir -p "${BACKUP_DIR}"

if [[ -f "${DB}" ]]; then
  echo "[safe-restart] 备份 ${DB} -> ${BACKUP_DIR}/dev.db.${STAMP}"
  # 尽量先让在线进程把 WAL 刷进主库（失败也继续拷贝三件套）
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "${DB}" "PRAGMA busy_timeout=5000; PRAGMA wal_checkpoint(PASSIVE);" >/dev/null 2>&1 || true
  fi
  cp -a "${DB}" "${BACKUP_DIR}/dev.db.${STAMP}"
  [[ -f "${DB}-wal" ]] && cp -a "${DB}-wal" "${BACKUP_DIR}/dev.db.${STAMP}-wal"
  [[ -f "${DB}-shm" ]] && cp -a "${DB}-shm" "${BACKUP_DIR}/dev.db.${STAMP}-shm"
  # 只保留最近 20 套备份
  ls -1t "${BACKUP_DIR}"/dev.db.* 2>/dev/null | grep -v -- '-wal$' | grep -v -- '-shm$' | tail -n +21 | while read -r old; do
    rm -f "${old}" "${old}-wal" "${old}-shm"
  done
fi

echo "[safe-restart] systemctl restart ${SERVICE}"
systemctl restart "${SERVICE}"
sleep 2
systemctl is-active --quiet "${SERVICE}"
echo "[safe-restart] OK $(systemctl is-active ${SERVICE})"
