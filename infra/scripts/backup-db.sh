#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="backup_marketsphere_${TIMESTAMP}.sql.gz"

echo "Creating PostgreSQL backup: ${BACKUP_FILE}"
pg_dump "${DATABASE_URL:?DATABASE_URL must be set}" | gzip > "${BACKUP_FILE}"

echo "Verifying backup integrity..."
gunzip -t "${BACKUP_FILE}"
echo "Backup verified successfully: ${BACKUP_FILE}"
