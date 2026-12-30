#!/bin/bash
# Turns on the copy of the backups in a private Cloudflare R2 bucket. Run it once ON THE SERVER, by the person who has
# the keys: they are typed here, are not shown, and stay in backup.env (readable by root only, never in git).
#   ssh -t vps /opt/ks-app/deploy/setup-backup.sh
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
CONF=${KS_BACKUP_ENV:-$HERE/backup.env}
umask 077
ask() { # name, question, pattern, hidden?
  local value
  while true; do
    if [ -n "${4:-}" ]; then read -rsp "$2: " value; echo; else read -rp "$2: " value; fi
    value=$(printf %s "$value" | tr -d '[:space:]')
    if [[ $value =~ $3 ]]; then printf -v "$1" %s "$value"; return; fi
    echo "  This does not look right. Try again (Ctrl+C to stop)."
  done
}

echo "Kool Seoul backups: private Cloudflare R2 bucket"
if [ -f "$CONF" ]; then
  read -rp "$CONF exists already. Replace it? (yes/no): " again
  [ "$again" = yes ] || { echo "Nothing changed."; exit 0; }
fi
ask S3_ENDPOINT "S3 API address (https://….r2.cloudflarestorage.com)" '^https://[a-z0-9.-]+\.r2\.cloudflarestorage\.com/?$|^http://127\.0\.0\.1:[0-9]+$'
ask S3_BUCKET "Bucket name" '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'
ask S3_ACCESS_KEY "Access Key ID (hidden)" '^[A-Za-z0-9]{16,100}$' hidden
ask S3_SECRET_KEY "Secret Access Key (hidden)" '^[A-Za-z0-9/+=]{20,200}$' hidden
S3_REGION=auto

if [ -f "$CONF" ] && old=$(sed -n 's/^BACKUP_PASSPHRASE=//p' "$CONF") && [ -n "$old" ]; then
  BACKUP_PASSPHRASE=$old
  echo "The passphrase stays the same: older copies stay readable."
else
  BACKUP_PASSPHRASE=$(openssl rand -hex 32)
  echo
  echo "Passphrase that locks the copies. SAVE IT NOW in your password manager. Without it, nobody can open them:"
  echo
  echo "    $BACKUP_PASSPHRASE"
  echo
  read -rp "Type the LAST 6 characters to show it is saved: " last
  [ "$last" = "${BACKUP_PASSPHRASE: -6}" ] || { echo "Not the same. Nothing was changed: start again."; exit 1; }
  clear 2>/dev/null || true
fi

echo "Testing the bucket…"
. "$HERE/s3.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
date > "$tmp/sent"
s3 -T "$tmp/sent" "$S3_URL/setup-test" || { echo "Could not write to the bucket. Check the address, the bucket name and the key's rights. Nothing was changed."; exit 1; }
s3 "$S3_URL/setup-test" > "$tmp/back"
s3 -X DELETE "$S3_URL/setup-test"
cmp -s "$tmp/sent" "$tmp/back" || { echo "The test file came back different. Nothing was changed."; exit 1; }
if curl -s --fail --max-time 20 "$S3_URL?list-type=2" > /dev/null; then echo "This bucket can be read WITHOUT a key. Make it private first. Nothing was changed."; exit 1; fi

for name in S3_ENDPOINT S3_BUCKET S3_ACCESS_KEY S3_SECRET_KEY S3_REGION BACKUP_PASSPHRASE; do printf '%s=%s\n' "$name" "${!name}"; done > "$CONF.tmp"
mv "$CONF.tmp" "$CONF"
echo "Bucket ok. Keys saved in $CONF."
echo "Next: run backup.sh, then restore-test.sh, then add the two cron lines (README, Backups)."
