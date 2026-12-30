#!/bin/sh
# Daily database dump of the Kool Seoul app server: kept 14 days here, and an encrypted copy off this server for
# 30 days (backup.env). Cron on the VPS, see README.md "Backups". Any failure ends with a message and exit code 1.
set -eu
ROOT=${KS_ROOT:-/opt/ks-app}
DIR="$ROOT/backups"
DB=${KS_DB_CONTAINER:-ks-app-db-1}
KEEP_HERE_DAYS=14
KEEP_AWAY_DAYS=30
umask 077
mkdir -p "$DIR"
NAME="ks_app-$(date +%F).dump"
FILE="$DIR/$NAME"
say() { echo "$(date '+%F %T') $*"; }
trap 'code=$?; rm -f "$FILE.tmp" "$FILE.enc"; [ $code -eq 0 ] || say "BACKUP FAILED"' EXIT

docker exec "$DB" pg_dump -U ks -Fc ks_app > "$FILE.tmp"
# Read to the end: a cut or damaged dump fails here, before it replaces a good one.
docker exec -i "$DB" pg_restore -f /dev/null < "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
# Only our dated dumps, and only once today's is good.
find "$DIR" -maxdepth 1 -type f -name 'ks_app-????-??-??.dump' -mtime +"$KEEP_HERE_DAYS" -delete
say "ok $(du -h "$FILE" | cut -f1) $FILE"

CONF=${KS_BACKUP_ENV:-$ROOT/deploy/backup.env}
if [ ! -f "$CONF" ]; then
  say "WARNING: no copy off this server ($CONF is missing)"
  exit 0
fi
. "$CONF"
. "$(dirname "$0")/s3.sh"
export BACKUP_PASSPHRASE
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -in "$FILE" -out "$FILE.enc"
s3 -T "$FILE.enc" "$S3_URL/$NAME.enc"
SENT=$(wc -c < "$FILE.enc" | tr -d ' ')
THERE=$(s3 -I "$S3_URL/$NAME.enc" | tr -d '\r' | awk 'tolower($1) == "content-length:" { print $2 }')
[ "$SENT" = "$THERE" ] || { say "the off-server copy is not complete ($THERE of $SENT bytes)"; exit 1; }
say "off-server copy ok $NAME.enc"

LIMIT=$(date -d "-$KEEP_AWAY_DAYS days" +%F 2>/dev/null || date -v-"$KEEP_AWAY_DAYS"d +%F)
s3_names | while read -r old; do
  day=$(echo "$old" | sed 's/^ks_app-\(.*\)\.dump\.enc$/\1/')
  if [ "$(printf '%s\n%s\n' "$day" "$LIMIT" | sort | head -1)" = "$day" ] && [ "$day" != "$LIMIT" ]; then
    s3 -X DELETE "$S3_URL/$old"
    say "old off-server copy deleted: $old"
  fi
done
