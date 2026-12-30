# Used by backup.sh and restore-test.sh, after backup.env: S3-type storage with curl (nothing to install).
S3_URL="${S3_ENDPOINT%/}/$S3_BUCKET"
# The key goes through a config on stdin, so it never shows in the process list.
s3() {
  printf 'user = "%s:%s"\n' "$S3_ACCESS_KEY" "$S3_SECRET_KEY" |
    curl -sS --fail --retry 3 --max-time 600 --aws-sigv4 "aws:amz:${S3_REGION:-auto}:s3" -K - "$@"
}
# Names of our copies, oldest first (at most 1,000: far more than 30 days).
s3_names() {
  s3 "$S3_URL?list-type=2&prefix=ks_app-" | grep -oE 'ks_app-[0-9]{4}-[0-9]{2}-[0-9]{2}\.dump\.enc' | sort -u
}
