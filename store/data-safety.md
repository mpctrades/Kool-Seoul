# Google Play: Data safety answers

_Written 2026-12-10, checked against the app code (`app/src/`) and build config. Change this file, the
privacy page and Play Console together._

_Updated 2026-12-17: the app now registers with the Kool Seoul alerts server (`server/`,
https://api.koolseoul.com, run by MPC Trades). See "Alerts server" below._

The Kool Seoul app has no analytics or ad SDK, but the shop's theme sends
visit statistics to MPC Trades' staff server (see the section about it below). It shows koolseoul.com in a
WebView. Google counts what the shop's pages collect inside the app as collected by the app, so the shop's
account, checkout and pixels are declared below.

## What the app itself does

| Item | Where it stays | Play wording |
|---|---|---|
| Cart reminder (cart signature, 24 h local notification) | On the phone only (`cart-reminded.txt`) | Not collected |
| Signed-in state, cart count | In memory while the app runs | Not collected |
| Phone language (English or Japanese pages) | Not sent beyond the page address (`/ja`) | Not collected |
| `utm_source=app` on the first page | Shop analytics only, no identifier | Not collected |
| Camera | The phone's own camera app, only when you tap "Take a photo" on the site | Not collected by the app |
| Push token, install id, wishlist, customer id, cart token | Sent to the alerts server (next section) | Collected (see below) |
| SDKs in the build | Expo notifications (push token through Firebase Cloud Messaging, project `kool-seoul`; local cart reminder), WebView, NetInfo. No OneSignal | Firebase/Expo only deliver the alerts (service providers) |

## Alerts server (api.koolseoul.com, `server/`)

Collected by the developer (MPC Trades), **not shared**: Firebase Cloud Messaging and Expo's push service only
deliver the messages, as service providers. Encrypted in transit (HTTPS). Deleted 12 months after the
install's last launch (`server/src/retention.ts`); Shopify webhook payloads kept 30 days.

| Data | Play data type | Purposes | Optional |
|---|---|---|---|
| Random install id, Expo push token | Device or other IDs | App functionality | No (the install id is always sent; the push token only after notifications are allowed) |
| Wishlist products, prices, alerts opened | App activity → App interactions | App functionality | Yes (only with a wishlist) |
| Shopify customer id (signed by the theme, when signed in) | Personal info → User IDs | App functionality | Yes |
| Cart token, item count, total; then the order (number, items, total, delivery status) from Shopify webhooks, for app orders only | Financial info → Purchase history | App functionality | Yes (only when ordering) |
| Language, time zone, country setting | Not a Play data type (phone settings, no location) | App functionality | No |

No name, email, address or phone number reaches this server (protected customer data: Level 1 only).

## Shop pages in the app (Shopify)

| Data type (Play wording) | Collected | Shared | Purposes | Optional |
|---|---|---|---|---|
| Personal info → Name, Email address, Address, Phone number | Yes (account and checkout pages) | Yes: Shopify (service provider) | App functionality, Account management | Yes (only when ordering or signing in) |
| Financial info → Payment info, Purchase history | Yes (Shopify checkout; card data never reaches Kool Seoul) | Yes: Shopify and payment providers (PayPal) | App functionality | Yes (only when ordering) |
| Personal info → User IDs | Yes (Shopify customer account) | No | Account management | Yes |

## Shop pixels (checked in Shopify admin → Settings → Customer events, 2026-12-17)

Active: **Brevo PushOwl** (Optimized), **CartWatch** (Always on), **Facebook & Instagram** (web, Optimized),
**Google & YouTube** (server + web, Optimized), **Judge.me Reviews** (Always on), **Omnisend Email Marketing
& SMS** (Optimized), **Rivyo: Reviews & Loyalty** (Optimized), **UpPromote Affiliate** (Always on), and two
custom pixels: **wetracked.io** (loads `pixel.wetracked.io`, a third-party ad-tracking service) and
**MPC Trades — Signaux** (sends to `staff.mapetitecoree.com/api/mkt/collect`, see the next section).
Disconnected: ChatGPT, TEST, TikTok. Because some pixels are "Always on", the rows below are **not optional**.

| Data type | Collected | Shared | Purposes | Optional |
|---|---|---|---|---|
| App activity → App interactions | Yes | Yes (Meta, Google, wetracked.io, Omnisend, Brevo, UpPromote, review apps) | Analytics, Advertising or marketing | No |
| App activity → In-app search history | Yes | Yes (same) | Analytics, Advertising or marketing | No |
| Device or other IDs | Yes (pixel cookies, client id) | Yes (same) | Analytics, Advertising or marketing | No |
| Financial info → Purchase history | Yes (checkout events) | Yes (Meta, Google, UpPromote) | Analytics, Advertising or marketing | No |
| Personal info → Email address | Yes | Yes (Omnisend, Brevo) | Advertising or marketing | Yes |

## Theme scripts that send to MPC Trades' own server (`staff.mapetitecoree.com`)

Found in the live theme (KS 7.0.9, id 193066238264) on 2026-12-16. MPC Trades runs both shops and this
server, so this is **collected by the developer, not shared**. Every row must be declared:

| Script (where in the page) | Sends | Play data type | Purpose |
|---|---|---|---|
| Visitor log (`STORE='ks'`, `/api/visitor`) | Random visitor id (localStorage `_vsid`), page, page title, add-to-cart clicks, screen size, time zone | App activity → App interactions; Device or other IDs | Analytics |
| Presence ping (`/api/presence`, every 25 s) | Random session id, shop | Device or other IDs | Analytics |
| Add-to-cart log (`STORE_ID = 'mpc'`, `/api/atc`, `/api/atc-convert`) | Session id, product added, order id and total after checkout | App activity → App interactions; Financial info → Purchase history | Analytics |
| Custom pixel "MPC Trades — Signaux" (`/api/mkt/collect`) | Shopify client id, searches (query, result count), products viewed and added to cart, checkout started/completed (value, currency, product ids). No email | App activity → App interactions, In-app search history; Device or other IDs; Financial info → Purchase history | Analytics |
| Photo search (`/api/visual-search`) | The photo the user chooses, only when they use "Search by photo" | Photos and videos → Photos (not stored, if the server does not keep it: check) | App functionality |
| "Product not found" form (`/api/brand-request`) | Email, product asked for, newsletter choice | Personal info → Email address | App functionality, Advertising or marketing (newsletter, only if ticked) |

All of these are **required for using the page, not optional** (they run on their own), except the photo
search and the form (Optional: Yes). Encrypted in transit: yes (HTTPS).

**Fix before release**: the add-to-cart script still says `STORE_ID = 'mpc'`, so Kool Seoul carts are counted
as Ma Petite Corée in the staff dashboard. Change it to `'ks'` (or remove the script) in the live theme. It is
declared above either way.

## Other answers

- **Encrypted in transit**: Yes (all pages are HTTPS).
- **Data deletion**: Yes, by web request: https://koolseoul.com/pages/delete-account (`delete-account-page.md`).
  In the app: **Shop tab → More → Delete my account** (opens that page). The privacy policy is at
  **Shop tab → More → Privacy policy**.
  App data on the phone is erased by uninstalling the app.
- **Account creation**: Yes, through the shop's sign-up page in the app (so the deletion link is required).
