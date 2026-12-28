# Kool Seoul app (WebView preview)

Android/iOS app that shows https://koolseoul.com, built the same way as the Ma Petite Corée app
(Expo SDK 57, Expo Router, `react-native-webview`). Code is in `app/`.

## What it does now

- Bottom tabs: **Home** (`/`), **Shop** (native category/brand menu), **Wishlist** (`/pages/wishlist`; native on iPhone, see below),
  **Cart** (`/cart`), **Account** (`/pages/my-account`). Tapping a tab again goes back to its first page.
- Japanese phones open the `/ja` pages, others English. App labels are in English and Japanese.
- Android Back first closes the website's open pop-up (search by photo, wishlist sign-in…), then goes back in the
  website. Pages opened from the Shop menu: the header arrow also goes back in the website first.
- Offline screen, automatic reload when the connection returns, pull to refresh (Android: only at the top of a page).
- While a page loads, a soft placeholder in the shape of that page (home, product grid, product, cart) instead of a
  white screen (`app/src/components/page-skeleton.tsx`, as in the Ma Petite Corée app). If the shop's server answers
  with an error, a friendly "This page didn't load" screen with Try again.
- The Cart tab shows how many items are in the cart, and reloads only when the cart changed on another tab.
- Voice search is turned off in the app (no microphone access): the site then leaves out its microphone button.
  "Take a photo" opens the camera app (`plugins/with-camera-query.js`: Android 11+ needs it listed in the manifest).
- Links: koolseoul.com and Shopify checkout/sign-in stay in the app; Instagram/TikTok/Facebook/… open their
  apps; `mailto:`/`tel:`/payment-app links open outside; other sites open in an in-app browser tab.
  Google sign-in is blocked by Google inside WebViews, so the app explains it and stays on the page.
- The site can tell it is in the app: user agent ends with `KoolSeoulApp/1.0`, `window.KS_APP === true`,
  `<html class="ks-app">`. The site's own bottom bar is hidden in the app (`HIDDEN_IN_APP` in `app/src/lib/app-mode.ts`).
- Account tab: if it still shows a sign-in page from before you signed in on another tab, it reloads your account.
  "Continue with Google" is hidden on the sign-in page in the app (Google blocks it in apps).
- First page of each screen gets `utm_source=app&utm_medium=android` (`ios` on iPhone).

## Preview on a phone

```bash
cd app
npx tsc --noEmit && npx expo lint && npm run check:scripts   # check:scripts = the scripts injected into the website
npx eas-cli@latest build -p android --profile preview   # APK, install from the link/QR on expo.dev
```

EAS project: https://expo.dev/accounts/mpctrades/projects/kool-seoul (package `com.koolseoul.app`).

## iPhone

```bash
cd app
npx expo run:ios            # iPhone simulator (Xcode needed; add --device for a connected iPhone)
```

Keep the repository **outside** Desktop and Documents when iCloud syncs them: iCloud marks the built files and code
signing then fails ("resource fork, Finder information, or similar detritus not allowed").

Differences from Android (all behind `Platform.OS === 'ios'`):
- The notification permission is not asked at launch. The first wishlist item and the first followed artist each open a
  screen that explains alerts (`app/src/app/alerts-intro.tsx`): "Continue" shows the iPhone's prompt, "Not now" only closes it.
- Wishlist tab is native (`app/src/components/native-wishlist.tsx`, `app/src/lib/wishlist.ts`; Android unchanged): the products saved with the
  website's heart, newest first, with picture, brand, price, sale / price dropped / sold out, pull to refresh, and a
  "Turn on" banner when notifications are off. The website stays the source of truth (theme localStorage
  `mpcWishlist`, reported by every store page); the app keeps the last report on the phone for launch and offline.
  The heart removes a product: written into the website's localStorage through an open store page, and the theme's
  own account sync removes it from the customer's account at the next store page load.
- K-pop tab, between Shop and Wishlist (`app/src/app/(tabs)/kpop.tsx`, `app/src/lib/kpop.ts`; hidden on Android with
  `href: null`): followed artists, the next concerts of followed artists, and all artists with search and a Follow
  button. An artist page (`app/src/app/artist/[key].tsx`) shows pre-orders, new products, lightsticks and concerts.
  Products open the website page. The concert calendar (`app/src/app/concerts.tsx`) switches between followed artists
  and all artists. K-pop alerts open the artist (`app:/kpop/<key>`) or highlight the concert
  (`app:/concerts?focus=<id>`). Alert settings has the two K-pop switches. The followed list is kept on the phone and
  sent with `PUT /api/kpop/follows`. The screens are empty until the server runs with `KPOP_ENABLED=1`.
  The brief asks for five tabs (no Cart); the app has six on iPhone for now, Cart kept until the team decides.
- Order tracking (`app/src/app/orders.tsx`, `app/src/app/order/[id].tsx`, `app/src/lib/orders.ts`): "My orders" on top of the
  Account tab lists the orders paid from the app on this phone (`GET /api/orders`); each one shows its steps and parcels,
  with the carrier's page. Order alerts (`app:/orders/<id>`) open it. Orders follow the phone, not the shop account.
- On the checkout page, a "Pay in Safari" bar opens the same checkout in a Safari sheet, in case Apple Pay or PayPal
  does not work in the page (`checkout-in-safari.tsx`). It uses Shopify's cart link, because the checkout's own address
  only works with the app's cookies. Not shown for "Buy it now".
- koolseoul.com links open in the app (`src/app/+native-intent.ts`) once the website serves the Apple file.

Test against the alerts server on this Mac (development builds only; store and preview builds always use
`api.koolseoul.com`): start it on the local `ks_app_dev` database with `PUSH_DRY_RUN=1` (see `server/README.md`), put
`EXPO_PUBLIC_DEV_PUSH_API=http://localhost:3999` in `app/.env.local` (git-ignored, never committed), then
`npx expo run:ios`. A yellow "Development build: alerts server is …" warning confirms it. Only `localhost` and local
network addresses are accepted.

App Store steps and status: [`store/app-store-checklist.md`](store/app-store-checklist.md).

## Notifications

- **Cart reminder** (works now, no account needed): when the cart has items, the app sets a reminder for 24 hours later (1 minute in preview test builds, 30 seconds in development). Changing the cart restarts the 24 hours; an empty cart or a finished order cancels it. It pops up on the screen; tapping it opens the Cart tab. Code: `app/src/lib/notifications.ts`, the cart report in `app/src/lib/app-mode.ts`.
- **Shop announcements (OneSignal)**: the code is ready but off until set up:
  1. Create a Firebase project, add an Android app with package `com.koolseoul.app`, download `google-services.json` into `app/`.
  2. Create a OneSignal app, connect it to that Firebase project (FCM v1 service account file), and copy its App ID into `app/app.json` → `expo.extra.oneSignalAppId`.
  3. Make a new build. `app/app.config.js` then adds OneSignal automatically.
  To send: OneSignal dashboard → Messages → New Push. Put a koolseoul.com link in "Launch URL" to open that page inside the app. For a pop-up on the screen, use an Android channel with "Urgent" importance (Settings → Android Notification Categories).

## Google Play

Everything for the Play Store is in [`store/`](store/): start with
[`store/play-console-checklist.md`](store/play-console-checklist.md) (steps and status), then the listing text,
data-safety answers, privacy and delete-account pages, and the graphics and screenshots.
