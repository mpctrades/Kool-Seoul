#!/bin/sh
# Daily database dump, kept 14 days (cron on the VPS, see README.md "Backups").
# Restore: docker compose -p ks-app exec -T db pg_restore -U ks -d ks_app --clean --if-exists < FILE
set -eu
DIR=/opt/ks-app/backups
umask 077
mkdir -p "$DIR"
FILE="$DIR/ks_app-$(date +%F).dump"
cd /opt/ks-app/deploy
docker compose -p ks-app exec -T db pg_dump -U ks -Fc ks_app > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
find "$DIR" -name 'ks_app-*.dump' -mtime +14 -delete
echo "$(date '+%F %T') ok $(du -h "$FILE" | cut -f1) $FILE"
