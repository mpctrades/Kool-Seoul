# Kool Seoul app server — production: VPS + Cloudflare Tunnel

**Not deployed yet.** Plan: the same VPS as the Ma Petite Corée server (`vps`, 187.77.138.20), in its own folder
`/opt/ks-app`, Compose project `ks-app` (`docker compose -p ks-app …` from `/opt/ks-app/deploy`), Cloudflare tunnel
`ks-app`, public address `https://api.koolseoul.com`. The two servers share nothing: own containers
(`ks-app-db-1`, `ks-app-server-1`, `ks-app-tunnel-1`), own database volume (`ks-app_db-data`), own tunnel; no port is
published, so they cannot clash. The code is copied with rsync from a Mac (the VPS has no access to the GitHub
repository):

```bash
rsync -a --delete --exclude node_modules --exclude '.env' --exclude '.env.*' server deploy vps:/opt/ks-app/
ssh vps 'cd /opt/ks-app/deploy && docker compose -p ks-app up -d --build'
```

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

```bash
rsync -a --delete --exclude node_modules --exclude '.env' --exclude '.env.*' server deploy vps:/opt/ks-app/
ssh vps 'cd /opt/ks-app/deploy && docker compose -p ks-app up -d --build'
```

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

The database lives in the `ks-app_db-data` Docker volume. `backup.sh` dumps it into
`/opt/ks-app/backups/ks_app-YYYY-MM-DD.dump`, kept 14 days. Add it to root's crontab, after the sister shop's
backup (03:30 UTC), e.g.:

```
45 3 * * * /opt/ks-app/deploy/backup.sh >> /var/log/ks-app-backup.log 2>&1  # KS-APP DB BACKUP
```

```bash
ssh vps /opt/ks-app/deploy/backup.sh          # a dump now
# Restore (replaces the current data):
docker compose -p ks-app exec -T db pg_restore -U ks -d ks_app --clean --if-exists < /opt/ks-app/backups/ks_app-YYYY-MM-DD.dump
```

The dumps stay on the VPS: copy one off it from time to time (`scp vps:/opt/ks-app/backups/*.dump .`).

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
