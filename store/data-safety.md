# Google Play: Data safety answers

_Written 2026-12-10, checked against the app code (`app/src/`) and build config. Change this file, the
privacy page and Play Console together._

The Kool Seoul app has **no server of its own** and no analytics or ad SDK. It shows koolseoul.com in a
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
| Push token | None: OneSignal is not in the build until `oneSignalAppId` and `google-services.json` are set | Not collected (change if OneSignal is added: Device IDs, shared with OneSignal) |
| SDKs in the build | Expo notifications (local cart reminder; Firebase messaging library included but no push token is requested), WebView, NetInfo. OneSignal is linked only once set up (`react-native.config.js`) | Nothing collected by these |

## Shop pages in the app (Shopify)

| Data type (Play wording) | Collected | Shared | Purposes | Optional |
|---|---|---|---|---|
| Personal info → Name, Email address, Address, Phone number | Yes (account and checkout pages) | Yes: Shopify (service provider) | App functionality, Account management | Yes (only when ordering or signing in) |
| Financial info → Payment info, Purchase history | Yes (Shopify checkout; card data never reaches Kool Seoul) | Yes: Shopify and payment providers (PayPal) | App functionality | Yes (only when ordering) |
| Personal info → User IDs | Yes (Shopify customer account) | No | Account management | Yes |

## Shop pixels: TO CHECK before filling the form

Open Shopify admin → **Settings → Customer events** for Kool Seoul and list every active pixel (app pixels
and custom pixels), with its consent mode. Seen in the page code on 2026-12-09: **Omnisend**, **Judge.me**,
**GhostBlock**, Shopify's own analytics (`wpmLoader`). For Ma Petite Corée the same check led to these
extra rows; use them if Kool Seoul's pixels are similar:

| Data type | Collected | Shared | Purposes | Optional |
|---|---|---|---|---|
| App activity → App interactions | Yes | Yes (analytics and marketing partners) | Analytics, Advertising or marketing | No if any pixel is "Always on" |
| App activity → In-app search history | Yes | Yes | Analytics, Advertising or marketing | Same |
| Device or other IDs | Yes (pixel cookies) | Yes | Analytics, Advertising or marketing | Same |
| Personal info → Email address | Yes | Yes (Omnisend) | Advertising or marketing | Yes |

**Removed, not declared**: the theme's add-to-cart script that posted to `staff.mapetitecoree.com`
(store `mpc`). It must be gone from the live theme before release (see `play-console-checklist.md`).

## Other answers

- **Encrypted in transit**: Yes (all pages are HTTPS).
- **Data deletion**: Yes, by web request: https://koolseoul.com/pages/delete-account (`delete-account-page.md`).
  In the app: **Shop tab → More → Delete my account** (opens that page). The privacy policy is at
  **Shop tab → More → Privacy policy**.
  App data on the phone is erased by uninstalling the app.
- **Account creation**: Yes, through the shop's sign-up page in the app (so the deletion link is required).
