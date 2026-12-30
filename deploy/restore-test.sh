#!/bin/sh
# Proves that a backup can be restored: the newest one goes into a throwaway PostgreSQL container without network,
# and its tables are compared with the live database (read only). The live database is never written to.
#   restore-test.sh          the newest off-server copy when backup.env exists, else the newest dump here
#   restore-test.sh FILE     this dump
set -eu
ROOT=${KS_ROOT:-/opt/ks-app}
DB=${KS_DB_CONTAINER:-ks-app-db-1}
TEST="ks-app-restore-test-$$"
umask 077
TMP=$(mktemp -d)
say() { echo "$(date '+%F %T') $*"; }
trap 'code=$?; docker rm -f "$TEST" >/dev/null 2>&1 || true; rm -rf "$TMP"; [ $code -eq 0 ] || say "RESTORE TEST FAILED"' EXIT

CONF=${KS_BACKUP_ENV:-$ROOT/deploy/backup.env}
if [ $# -gt 0 ]; then
  FILE=$1
elif [ -f "$CONF" ]; then
  . "$CONF"
  . "$(dirname "$0")/s3.sh"
  export BACKUP_PASSPHRASE
  NAME=$(s3_names | tail -1)
  [ -n "$NAME" ] || { say "no off-server copy found"; exit 1; }
  s3 -o "$TMP/copy.enc" "$S3_URL/$NAME"
  FILE="$TMP/${NAME%.enc}"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$TMP/copy.enc" -out "$FILE"
else
  FILE=$(ls -1 "$ROOT"/backups/ks_app-????-??-??.dump | tail -1)
fi

IMAGE=$(docker inspect -f '{{.Config.Image}}' "$DB")
docker run -d --name "$TEST" --network none --memory 512m -e POSTGRES_USER=ks -e POSTGRES_DB=ks_app -e POSTGRES_HOST_AUTH_METHOD=trust "$IMAGE" >/dev/null
tries=0
# Over TCP: during its first start PostgreSQL answers only on its socket, then restarts.
until docker exec "$TEST" pg_isready -q -h 127.0.0.1 -U ks -d ks_app; do
  tries=$((tries + 1)); [ $tries -lt 60 ] || { say "the test database did not start"; exit 1; }
  sleep 1
done
docker exec -i "$TEST" pg_restore -U ks -d ks_app --exit-on-error --no-owner < "$FILE"

COUNTS="SELECT table_name || ' ' || (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I', table_name), false, true, '')))[1]
  FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"
docker exec "$TEST" psql -U ks -d ks_app -X -Atc "$COUNTS" > "$TMP/restored"
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' "$DB" psql -U ks -d ks_app -X -Atc "$COUNTS" > "$TMP/live"
[ "$(cut -d' ' -f1 "$TMP/restored")" = "$(cut -d' ' -f1 "$TMP/live")" ] || say "note: the tables differ (server updated since this backup?)"
[ "$(awk '$1 == "devices" { print $2 }' "$TMP/restored")" -gt 0 ] || { say "no phone in the backup"; exit 1; }
say "restore ok: $(basename "$FILE"), $(wc -l < "$TMP/restored" | tr -d ' ') tables"
paste -d' ' "$TMP/restored" "$TMP/live" | awk '{ printf "  %-28s backup %-8s live %s\n", $1, $2, $4 }'
