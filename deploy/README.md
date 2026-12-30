# Kool Seoul app server — production: VPS + Cloudflare Tunnel

**Live since December 2026** (last update 30 December, K-pop on). It runs on the same VPS as the Ma Petite Corée server (`vps`, 187.77.138.20), in its own folder
`/opt/ks-app`, Compose project `ks-app` (`docker compose -p ks-app …` from `/opt/ks-app/deploy`), Cloudflare tunnel
`ks-app`, public address `https://api.koolseoul.com`. The two servers share nothing: own containers
(`ks-app-db-1`, `ks-app-server-1`, `ks-app-tunnel-1`), own database volume (`ks-app_db-data`), own tunnel; no port is
published, so they cannot clash. The code is copied with rsync from a Mac (the VPS has no access to the GitHub
repository): see [Updates](#updates).

The app server, its PostgreSQL database and a Cloudflare Tunnel run with Docker Compose on one
always-on Linux server. The tunnel connects out to Cloudflare, so **no port is opened on the VPS**:
`https://api.koolseoul.com` reaches the server only through Cloudflare.

## 1. Cloudflare (once)

Cloudflare dashboard (the account holding `koolseoul.com`) → **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**

- Name: `ks-app`. Copy the **token** shown in the install command (the long string after `--token`).
- **Public hostname**: subdomain `api`, domain `koolseoul.com`, service **HTTP** → `server:3000`
  (`server` is the Compose service name, not localhost).

## 2. Shopify app (once)

Dev Dashboard (dev.shopify.com), same organization as the store `57241d-3.myshopify.com`: create an app, a version with
the scopes `read_products`, `read_inventory`, `read_orders`, `read_fulfillments` (add `read_metaobjects` only if
`KPOP_ENABLED=1`), release it and install it on the store. Its Client ID / Client secret go in `.env`.

## 3. VPS (once)

```bash
ssh vps
mkdir -p /opt/ks-app            # then rsync server/ and deploy/ from the Mac (above)
cd /opt/ks-app/deploy
cp .env.example .env            # fill in: tunnel token, a long POSTGRES_PASSWORD, Shopify credentials, ADMIN_USERS
docker compose -p ks-app up -d --build
docker compose -p ks-app logs -f server     # "Server listening", "K-pop features off"
curl https://api.koolseoul.com/health       # {"ok":true}
```

The server applies database migrations at each start. It refuses to start until the Shopify
credentials are in `.env`.

## 4. Shopify webhooks (once, after the Shopify credentials are in .env)

The app needs the `read_fulfillments` scope for the two parcel topics (else "You cannot create a webhook
subscription with the specified topic"). After adding a scope: release a new app version, approve the
"Update data access" screen in the store, restart the server (new token), run the command again.

```bash
docker compose -p ks-app exec server npx tsx src/register-webhooks.ts https://api.koolseoul.com
```

## Staff portal (`/admin`)

It is on the public host, protected by the `ADMIN_USERS` passwords (the server refuses to start with the
example ones). Better still, put it behind Cloudflare Access: Zero Trust → Access → Applications → Add →
Self-hosted, domain `api.koolseoul.com`, path `admin`, policy "Emails" with the team's addresses.

## Updates

Live customers use this server: first show what changes, make a backup, know how to go back, and get a "yes".

Copy **only `server/`, never with `--delete`**: `/opt/ks-app/deploy` holds `.env` and `set-keys.sh`, which are not in git.

```bash
ssh vps /opt/ks-app/deploy/backup.sh                                                  # database dump first
ssh vps 'docker tag ks-app-server:latest ks-app-server:before-$(date +%F) && cp -a /opt/ks-app/server /opt/ks-app/backups/server-$(date +%F)'
rsync -a --exclude node_modules --exclude '.env' --exclude '.env.*' server vps:/opt/ks-app/
ssh vps 'cd /opt/ks-app/deploy && docker compose -p ks-app build server && docker compose -p ks-app up -d --no-deps server'
curl https://api.koolseoul.com/health
```

To go back: tag the saved image as `ks-app-server:latest` again, put the saved folder back, and run the last `up` command.
Migrations only add columns, so the older server works with the newer database.

## Monitoring

`https://api.koolseoul.com/health` answers **200** when everything works and **503** with the broken
check otherwise: database, worker (runs every 15 s), send queue (stuck messages, not those waiting for the
morning on purpose), failed pushes and failed Shopify events in the last hour (and the K-pop catalog sync when
`KPOP_ENABLED=1`). Point an uptime monitor at it (for example Cloudflare Health Checks, or UptimeRobot, every
minute, with an email to the team). The same checks are on the staff portal (`/admin`, "System").

Suggested: Cloudflare → Alerts → Platform Notifications → a Tunnel health alert on the `ks-app` tunnel (any health
change). It fires when the VPS, Docker or the tunnel is down; it does not read `/health`, so a 503 there still needs
a URL monitor.

```bash
docker compose -p ks-app logs --since 1h server | grep -i error   # details of a problem
```

## Backups

The database lives in the `ks-app_db-data` Docker volume. Every night `backup.sh`:

1. dumps it into `/opt/ks-app/backups/ks_app-YYYY-MM-DD.dump` and checks that the dump can be read;
2. sends an **encrypted** copy off this server, to a private S3-type storage (Cloudflare R2, Backblaze B2, AWS S3);
3. deletes copies older than 14 days here and 30 days there.

`restore-test.sh` restores the newest dump into a throwaway PostgreSQL container (never the live one) and compares it
with the live database. Every Sunday, from the off-server copy when there is one.

**Not installed yet.** To set up, once:

1. In Cloudflare: **R2 Object Storage → Create bucket**, name `ks-app-backups`, location automatic. Leave public access
   (r2.dev address and custom domain) off.
2. **R2 → Manage API tokens → Create API token**: permission **Object Read & Write**, only for the bucket
   `ks-app-backups`, no end date. Keep the page open: the Secret Access Key is shown once.
3. Copy `backup.sh`, `s3.sh`, `restore-test.sh` and `setup-backup.sh` to `/opt/ks-app/deploy/` on the server.
4. The person who has the keys runs `ssh -t vps /opt/ks-app/deploy/setup-backup.sh` and types them there. It makes the
   passphrase (save it in the password manager: without it the copies cannot be opened), tests the bucket, checks that
   it is private, and writes `backup.env` (readable by root only, never in git).
5. Run `backup.sh`, then `restore-test.sh`, by hand. Both must end with "ok".
6. Add to root's crontab:

```
45 3 * * * /opt/ks-app/deploy/backup.sh >> /var/log/ks-app-backup.log 2>&1  # KS-APP DB BACKUP
15 5 * * 0 /opt/ks-app/deploy/restore-test.sh >> /var/log/ks-app-backup.log 2>&1  # KS-APP RESTORE TEST
```

Keep the other cron lines of this server (they belong to other shops). Without `backup.env`, the daily dump works but **stays on this server only** (the log says so).

```bash
# Restore for real (replaces the current data; stop the server first, start it after):
cd /opt/ks-app/deploy && docker compose -p ks-app stop server
docker compose -p ks-app exec -T db pg_restore -U ks -d ks_app --clean --if-exists --exit-on-error --single-transaction < /opt/ks-app/backups/ks_app-YYYY-MM-DD.dump
docker compose -p ks-app start server
```

## Dev server (optional, not set up)

`docker-compose.dev.yml` runs a test copy without a tunnel (own database, same Shopify store, no webhooks registered),
publishing the server on `127.0.0.1:3021` for nginx + certbot on the host (3020 is taken by the sister shop's dev
server). Use the Compose project `ks-app-dev` and a folder such as `/opt/ks-app-dev`; its `.env` is the production one
with its own `POSTGRES_PASSWORD`, `API_HOSTNAME` and no tunnel token.

```bash
docker compose -p ks-app-dev -f docker-compose.dev.yml up -d --build
```

## The app

Release builds must use `https://api.koolseoul.com` as the server address.
