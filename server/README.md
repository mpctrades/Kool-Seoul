# Kool Seoul — app server

Fastify + PostgreSQL. Receives Shopify webhooks from the Kool Seoul store (`57241d-3.myshopify.com`,
site https://koolseoul.com), keeps each install's wishlist, and sends push notifications through Expo
(back in stock, price drop, orders, website news) in the phone's language: **English** (default) or **Japanese**.
Prices are written like on the shop: `$26`, `$1`, `$30.50`.

Adapted from the Ma Petite Corée server (same code base).

## Setup

```bash
npm install
cp .env.example .env   # then fill it in
npm run migrate        # creates the tables (safe to run again)
npm run dev
```

Shopify side (app made in the Dev Dashboard, dev.shopify.com, same organization as the store):
- Version with scopes `read_products`, `read_inventory`, `read_orders`, `read_fulfillments`, released and installed
  on the store. Only with `KPOP_ENABLED=1`: also `read_metaobjects` (and `write_metaobject_definitions` for
  `npm run setup-metaobjects`).
- Client ID / Client secret → `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET`. The server exchanges
  them for a 24 h Admin token and renews it (an older admin-made app can set `SHOPIFY_ADMIN_TOKEN` instead).
- Once the server is online: `npm run webhooks -- https://api.koolseoul.com` subscribes products (create, update,
  delete), `inventory_levels/update`, orders (create, cancelled) and fulfillments (create, update), signed with the
  client secret.

Languages: product titles in Japanese come from the site's `/ja` pages (`/ja/products/<handle>.js`, Shopify
Translate & Adapt); English is the site's main language (no prefix) and the fallback when a translation is missing.
Blog posts and announcement-bar offers are read the same way (`/blogs/<handle>.atom`, `/ja/blogs/<handle>.atom`).

## How it works

1. `POST /webhooks/shopify` checks the HMAC, stores the event once (`shopify_events`,
   unique `webhook_id`) and answers 200 straight away.
2. The worker (every 15 s, and right after each webhook) reads the product from the
   store's public `/products/<handle>.js`, compares it with what each customer was last
   told (`wishlist_items.last_price` / `last_available`) and queues alerts in
   `notifications` — in the same transaction. Failed events are retried after 1, 2, 4, 8 min.
3. Queued notifications are sent through Expo in the device language; the table is the send log.

Wishlist alert rules (`src/rules.ts`, unit-tested), each compared with what the customer was last told:

| Alert | Trigger | Rule |
|---|---|---|
| Back in stock | the customer's variant becomes available | at once; small restock: the longest-waiting first (2 per unit), the others 30 min later only if still for sale |
| Pre-order → available | loses its pre-order tag while available | replaces "back in stock" (no duplicate) |
| Price drop | ≥ 5 % below the price when added | once per drop: a new alert needs another 5 %; reset when the drop ends |
| Target price | price ≤ the customer's target ("under $25") | wins over the plain drop; again after the price went back above |
| Almost sold out | 3 units or fewer | off by default; only when Shopify tracks the stock; again after a restock |
| New shade / version | a variant added to the product | at most once per product per month |
| Brand promotion | a wishlisted product goes on sale | "Deals" family (off by default); grouped per brand after 15 min; once a week |
| Gentle reminder | available products waiting 30+ days | one grouped message a month at most |

Per product the customer picks the exact variant, back in stock and/or price drop, and a target price.
Every notification keeps its `reason` (rule, Shopify event, before/after, settings) and `opened_at`:
`npm run why -- <id>` explains one, `npm run send-stats -- [days]` counts sends and opens per kind
(the `sends` view joins them with the customer).

K-pop alerts — **off unless `KPOP_ENABLED=1`** (the iPhone app has the K-pop tab, artist pages and concerts; Android has
not; with the flag off the K-pop tab is empty: the server neither syncs the K-pop collection nor reads concerts, and needs no K-pop setup). With the flag on
(followers of a group): pre-order open; new products (the official lightstick is named);
concert announced (Europe only, from the sister shop: adjust `isEurope` in `src/kpop.ts` first); concert reminder 30 days
before, or 15 days where delivery from Seoul is quick (`src/delivery.ts`, by phone country); last day of a pre-order (tag `preorder-end:YYYY-MM-DD`,
never delivered after it closes); group restock of a best-seller (lightsticks, or tag `best-seller`).
Each follower also has switches per artist (`src/artist-alerts.ts`, `kpop_follows.alerts`, all on when following): new
releases and their pre-orders, last day of a pre-order, lightsticks and merch (tags `SM-Lightstick`, `SM-Merch`,
`SM-Goods`), back in stock. An alert needs both its artist switch and the general one. The first sync only records the
catalog: it tells nobody anything.
Orders (service, on by default, never capped): confirmed, shipped (a pre-order gets its own message),
out for delivery, delivered. Pushed only while the account that placed the order is signed in on the phone (iPhone and
Android), so a guest order gets none; one held back is in the notification centre when the account signs back in.

Ground rules (`src/ground-rules.ts`, unit-tested), applied at send time in `src/push.ts`:
- **Cap**: 2 commercial notifications a day (customer's day), 1 promotion a week; order messages don't count.
  Held messages wait for the next morning and are dropped after 48 h or past their deadline.
- **Priorities**: when the cap is reached, restocks go before price drops, K-pop news, reminders, promotions.
- **Grouping**: restocks within the hour make one message ("3 products from your wishlist are back").
- **Do not disturb**: 22:00–08:00 customer time; the message waits.
- **No duplicates**: a product bought from the app is no longer talked about.
- **Measure**: sent, opened, and the purchase that followed (opened in the 7 days before an app order).

Retention: an install not opened for 12 months is deleted with all its data (`src/retention.ts`);
customers can delete theirs at any time in the app (`DELETE /api/device`).

Staff portal: `/admin` (accounts in `ADMIN_USERS`). Sends and open rates, a master switch that stops all
sending, and manual messages to a segment (followers of a group, a brand or product in the wishlist,
everyone), which only an approver can send; they go through the same rules.

Alert settings (`src/preferences.ts`): one switch per family. A switched-off family creates
nothing; promotions ("new arrivals & deals", which also carries the website news) and "almost sold out" are off by
default (`PROMOTIONS_DEFAULT=1` turns promotions on for customers who never chose). "Do not disturb" (on by default)
keeps pushes pending from 22:00 to 08:00 in the phone's time zone; they still show in the
notification centre. Pushes use the Android channel `alerts` (high importance: shown on the
lock screen) and high priority, so a locked, idle phone gets them at once.

## App API

Every request sends the install's random id in `x-install-id`.

| Method | Path | |
|---|---|---|
| PUT | `/api/device` | `{ platform, language: 'en' \| 'ja', pushToken?, timezone?, country?, customer? }` — register / update |
| GET | `/api/wishlist` | items with last known price and stock |
| PUT | `/api/wishlist` | `{ items: WishlistItem[] }` — full sync from the phone |
| PATCH | `/api/wishlist/:productId/alerts` | `{ backInStock?, priceDrop? }` |
| DELETE | `/api/wishlist/:productId` | |
| GET | `/api/notifications` | notification centre: last 100 it may show, with `family`, `image`, `path`, `readAt`; `filter: 'account-v1'` |
| POST | `/api/notifications/read` | `{ ids? }` — mark read (all when `ids` is left out), only among those the centre shows |
| GET | `/api/orders` · `/api/orders/:id` | orders paid from this phone by the account signed in on it; guest orders are never listed (404) |
| GET | `/api/kpop/groups` · `/api/kpop/groups/:key` · `/api/kpop/concerts` | artists, one artist's page (`alerts`, products with `preorderEnd`), concerts; each with `currency` |
| PUT | `/api/kpop/follows` | `{ groups: string[] }` — the whole followed list; alert switches of artists that stay are kept |
| PATCH | `/api/kpop/follows/:key/alerts` | `{ releases?, preorderLastDay?, merch?, backInStock? }` — 404 when not followed |
| GET / PUT | `/api/preferences` | alert settings, one switch per family (PUT is partial) |

`PUT /api/device` also takes the phone's `timezone` (IANA name) for "do not disturb", and optionally the signed customer
message `customer: { customerId, ts, sig }` with `sig = HMAC-SHA256(APP_SECRET, "<customerId>:<ts>")` in lowercase hex,
computed by the theme (Liquid `hmac_sha256`), valid 24 h (`src/customer-link.ts`). `APP_SECRET` (or the older name
`MPC_APP_SECRET`) must equal the theme setting.

Notification centre filter (`src/notification-centre.ts`, same rule for the list and both "read" calls): order alerts
carry the shop account of their order (`notifications.customer_id`, from `orders.customer_id`) and are shown only while
that account is linked to the phone; guest orders and older order alerts are never shown.
Alerts skipped because they no longer held (sold out again, bought, deadline, caps) are left out; those skipped only
because the phone has no push token are shown. Tests: `TEST_DATABASE_URL=postgres://localhost:5433/ks_app_dev npm test`
(local `ks_app_dev` or `*_test` databases only; skipped without it).

## Scripts

`npm run test-push -- [back_in_stock|price_drop] [handle]` sends a real alert to every registered phone ·
`npm run why -- <id>` · `npm run send-stats` · `npm run kpop-sync` (K-pop only) ·
`npm run setup-metaobjects` (K-pop only, once: creates the "Concert" type staff fill in Shopify admin → Content → Metaobjects) ·
`npm run e2e -- <handle>` / `npm run e2e-news -- <handle>` (local end-to-end checks with a real product of the store) ·
`npm test` (rules and messages) · `npm run typecheck` · `PUSH_DRY_RUN=1` logs pushes instead of sending them.

## Settings (`.env`, see `.env.example`)

`SITE_URL` (default https://koolseoul.com) · `SHOPIFY_STORE` (default 57241d-3.myshopify.com) · `APP_SECRET` ·
`STORE_BLOG_HANDLE` (default `news`) · `STORE_NEW_ARRIVALS_PATH` (`/collections/new-product`) · `STORE_SALE_PATH`
(`/collections/skincare-sales`) · `STORE_BEST_SELLERS_PATH` (`/collections/best-selling-products`) ·
`PROMOTIONS_DEFAULT` · `DEFAULT_TIMEZONE` (America/New_York, only when a phone sent none) · `KPOP_ENABLED`,
`KPOP_COLLECTION` (`k-pop`), `KPOP_CONCERT_TYPE` (`ks_concert`), `SHOP_TIMEZONE` (Asia/Seoul, pre-order closing days).

Website news depends on the catalog: a product is a "best seller" (restock news) when its title says lightstick or it is
tagged `best-seller`/`bestseller`; a pre-order is tagged `preorder`/`pre-order` (or says pre-order / 予約 in its title).
