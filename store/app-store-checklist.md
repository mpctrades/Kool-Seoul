# App Store Connect: Kool Seoul for iPhone, step by step

The iPhone version of [`play-console-checklist.md`](play-console-checklist.md). Same codebase (`app/`), bundle ID
`com.koolseoul.app`, iPhone only, free, no in-app purchase. Written 2026-12-17.

## Status

| Step | Who | State |
|---|---|---|
| iOS settings in `app.json` and `eas.json` | iOS dev | Done (17 Dec), 3 placeholders to fill in (section 1) |
| First look at the app on iPhone screens, SE to Pro Max (section 7) | iOS dev | **To do**: it builds for the simulator, but has not been seen running yet |
| Which Apple Developer account (MPC Trades' existing one, or a new one) | Arthur | **To decide first**: nothing below can start without it |
| **Native features for guideline 4.2** (section 5) | iOS dev + Arthur | **To decide**: native Wishlist built (18 Dec); notification centre and alert settings built (25 Dec, need the server change live); K-pop tab, artist pages and concert calendar built (28 Dec, branch `ios-kpop`, need `KPOP_ENABLED=1` on the server); order tracking not built. Six tabs on iPhone (brief: five, no Cart): to decide |
| **Order alerts reach the phone, not the account** (section 3) | Arthur + server | **Known privacy problem, to decide before submitting** (Android and iPhone) |
| **Tracking permission** for the shop's ad pixels (section 3) | Arthur + theme | **To decide before the privacy answers** |
| Privacy page: add iPhone, the alert server and push tokens (section 3) | Owner | **To do before submitting** |
| Push key (APNs), `apple-app-site-association` file (sections 1 and 2) | Account admin, theme/hosting | To do |
| Checkout with Apple Pay and PayPal on a real iPhone | iOS dev | To do |
| Screenshots, listing, demo account, TestFlight, review | iOS dev + Arthur | To do |

## 1. Accounts and keys

1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → register `com.koolseoul.app` with
   **Push Notifications** and **Associated Domains**. The bundle ID cannot be changed after the first upload.
   (EAS can also register it during the first build.)
2. App Store Connect → Users and Access: invite the iOS developer as **App Manager**.
3. App Store Connect → Apps → **+** → New App: iOS, name **Kool Seoul**, primary language **English (U.S.)**, the
   bundle ID above, SKU `kool-seoul-ios`.
4. Fill in `app/eas.json` → `submit.production.ios`:

| Key | Where to find it |
|---|---|
| `appleId` | The Apple ID email used to upload |
| `ascAppId` | App Store Connect → the app → App Information → **Apple ID** (a number) |
| `appleTeamId` | developer.apple.com → Account → Membership details → **Team ID** (10 characters) |

5. Push key: `cd app && npx eas-cli@latest credentials -p ios` → Push Notifications → let EAS create the key, or upload
   the `.p8` file. Apple allows very few keys per team and the file can be downloaded once: reuse the team's key if
   Ma Petite Corée already has one. Never commit it.

`buildNumber` in `app.json` is only the starting value: EAS keeps the real number and raises it for each production
build (`appVersionSource: remote`, `autoIncrement`).

## 2. Universal links (koolseoul.com links open the app)

The app side is ready (`associatedDomains`, `app/src/app/+native-intent.ts`). The website side is not: on
17 Dec, https://koolseoul.com/.well-known/apple-app-site-association answers with an **empty** list (Shopify's
default). It must return this, with `TEAMID` replaced, as `application/json` and without a redirect:

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["TEAMID.com.koolseoul.app"],
        "components": [
          { "/": "/checkouts/*", "exclude": true },
          { "/": "/cart/c/*", "exclude": true },
          { "/": "/customer_authentication/*", "exclude": true },
          { "/": "/account*", "exclude": true },
          { "/": "/*" }
        ]
      }
    ]
  }
}
```

Shopify serves this address itself, so a theme file cannot replace it. Ask whoever manages Shopify and the domain
which way is possible. Until then links open in Safari and nothing in the app breaks. After a change, Apple can take a
day to notice; reinstall the app to test.

## 3. Privacy

**Privacy policy URL**: https://koolseoul.com/pages/app-privacy

### Out of date since the alert server was added

`data-safety.md`, `privacy-policy-app.md` (live page) and `delete-account-page.md` say that the app has no server and
no push token, and keeps nothing about the customer. Since commit 98093a2 the app sends `api.koolseoul.com` a random
install ID, push token, language, time zone, country, the wishlist, the signed-in customer's ID and opened alerts
(`app/src/lib/push-server.ts`). The page also names Android only. Update the page before submitting. The Play
answers have the same problem: they belong to the Android side.

### Tracking permission: decide first

Apple: if tracking happens in a web view inside the app, the App Tracking Transparency (ATT) prompt **is** needed, and
the web view "should be treated the same way as native functionality in your app"
(https://developer.apple.com/app-store/user-privacy-and-data-use/). The shop pages run advertising pixels (Meta,
Google, wetracked.io, UpPromote: see `data-safety.md`), so "no ad SDK in the app" is not enough. Two ways:

- **A. No ad pixels in the app** (simplest for customers): the pixels do not run when the page is in the app
  (`window.KS_APP`, or user agent `KoolSeoulApp`). No prompt, nothing to declare as tracking. It needs changes to the
  pixels in Shopify; the app cannot guarantee it alone. Ad results for app visits are lost.
- **B. Ask permission**: add `expo-tracking-transparency`, ask before any pixel runs, and keep the pixels off for
  everyone who refuses. It still needs the same switch on the website.

The app has no ATT prompt today.

### Privacy "nutrition labels" (App Privacy)

Data collected by the shop's pages counts as collected by the app. From `data-safety.md` plus the alert server:

| Apple data type | What it is | Linked to the customer | Purposes |
|---|---|---|---|
| Contact Info → Name, Email, Phone, Physical Address | Account and checkout | Yes | App Functionality; email also Developer's Advertising or Marketing (newsletter) |
| Financial Info → Payment Info | Shopify checkout; the card never reaches Kool Seoul | Yes | App Functionality |
| Purchases → Purchase History | Orders, checkout events | Yes | App Functionality, Analytics, Third-Party Advertising |
| User Content → Photos or Videos | Search by photo. Declare unless the server deletes it at once (**check**) | No | App Functionality |
| User Content → Customer Support | Contact and "product not found" forms | Yes | App Functionality |
| Search History | Searches in the shop | Yes | Analytics, Third-Party Advertising |
| Identifiers → User ID | Shopify customer ID, also sent to the alert server | Yes | App Functionality |
| Identifiers → Device ID | Install ID and push token; pixel and visitor IDs | Yes | App Functionality, Analytics, Third-Party Advertising |
| Usage Data → Product Interaction | Pages, products, cart, wishlist, opened alerts | Yes | App Functionality, Analytics, Third-Party Advertising |

- **Used to track you**: with option B, Purchase History, Search History, Device ID, Product Interaction, and Email if a
  pixel sends it. With option A, none, and take "Third-Party Advertising" out of the table.
- Not collected: precise location, contacts, health, browsing outside the shop, crash data (no crash reporting yet).
- Privacy manifest (`PrivacyInfo.xcprivacy`): added to the build by Expo.

### Known privacy problem: order alerts go to the phone, not the account (Android and iPhone)

**To decide before submitting.** The server links an app order to the phone it was paid from (its cart), not to the
shop account. So when a customer signs out and someone else uses the app on that phone (a shared or passed-on phone),
the pushes about the first customer's order ("shipped", "out for delivery", "delivered", with the order number and a
product picture) still arrive on that phone. This is how it already works on Android today.

The notification centre is not affected: since 25 Dec (server migration `019_order_alert_account.sql`) it shows order
alerts only while the account that placed the order is signed in on the phone, and never guest orders. Only the pushes
themselves are left. Ways to fix, for the server: send order pushes only while the order's account is still signed in
on that phone (a guest order would then get none), or leave out the order number and picture from the push text.
Mention whichever is chosen in the privacy page and the App Privacy answers.

### Account deletion (guideline 5.1.1(v))

In the app: **Shop tab → More → Delete my account**, which opens the request form. Apple accepts finishing on the
web, but may object to a request handled by hand within 30 days. Say in the review notes how long it takes.

### Permissions the app asks for

| Permission | When |
|---|---|
| Notifications | After a screen that explains alerts, at the first wishlist item or first followed artist, never at launch |
| Camera | When the customer chooses "Take a photo" in the shop's photo search |

No Face ID or barcode scanner in the app, so neither is declared. Photos: iOS's own picker, no permission needed.

## 4. Store listing

| Field | Text |
|---|---|
| Name (30) | Kool Seoul |
| Subtitle (30) | K-beauty & K-pop from Seoul |
| Category | Shopping |
| Keywords (100) | `korean,skincare,kbeauty,kpop,makeup,cosmetics,album,lightstick,sunscreen,serum,beauty,korea` |
| Support URL | https://koolseoul.com/pages/contact |
| Marketing URL | https://koolseoul.com |
| Description | `listing.md`, **without** "and Android Back works the way you expect" (Apple refuses texts naming other platforms) |
| Japanese | The same from `listing.md`, without the Android sentence |
| What's New | Not asked for on the first version |
| Price | Free. Countries: where the shop ships |
| Age rating | Questionnaire: shopping, no violence, no gambling. Photo search and web content: answer as asked |
| Icon | 1024×1024, no transparency: already in the build |

**Screenshots** (portrait, PNG or JPEG, up to 10 per size). The Play ones (1080×2160, Android) cannot be used.

| Size | Pixels | Simulator |
|---|---|---|
| 6.9" | 1320×2868 (or 1290×2796, 1260×2736) | iPhone 17 Pro Max |
| 6.5" | 1284×2778 or 1242×2688 | iPhone 14 Plus; Apple asks for it only when there is no 6.9" set |

Take them with `xcrun simctl io booted screenshot 1-home.png`, save in `graphics/screenshots/ios/`. Show the native
parts first: Shop menu, cart badge, a notification; then product and home. Check the sizes on the upload page.

## 5. App Review

### Guideline 4.2 (minimum functionality): the main risk

Apple refuses apps that are a repackaged website. **What is native today**: the tab bar with cart badge, the Shop menu,
the cart reminder notification, alerts from the server (back in stock, price drop, orders), the offline and error
screens, loading placeholders, the Safari checkout sheet, the Wishlist tab (native list, 18 Dec), the notification centre
(bell on the Wishlist tab) and alert settings (also in Shop → More), built 25 Dec, the K-pop tab with followed artists,
artist pages and a concert calendar, built 28 Dec (branch `ios-kpop`; empty until the server has `KPOP_ENABLED=1`).
**Order tracking** is built (28 Dec): to test with a real test order. Built 28 Dec too (branch `ios`): the app's own bar on
Home (search, bell) with the website's header hidden, the search screen with recent searches, Help from an order
(Telegram, email), Delete my account (Shop → More), and the heart and alert switches under product pages.
**Account deletion (guideline 5.1.1(v))**: Shop → More → Delete my account erases the app's data on our server at once; the shop
account is a request sent from the website's form, which the shop's team must handle.
Submitting without them is a real risk of refusal. The server already has the API for the wishlist, notification centre
and alert settings (`server/README.md`).

### Notes for the reviewer (only what is in the build; add the new screens when they exist)

> Kool Seoul is a K-beauty and K-pop store that ships from Seoul. Besides the store, the app provides features that the
> website does not have:
> – Wishlist alerts: add a product with the heart, accept notifications, and the app tells you when it is back in stock
> or its price drops. Order alerts are sent the same way.
> – Cart reminder: a notification the day after items are left in the cart; it opens the Cart tab.
> – A native Shop menu (categories, brands, skin concerns, K-pop) and a live cart count on the tab bar.
> – [Only if K-pop is in the build and the server has K-pop data:] K-pop tab: follow artists to see their pre-orders,
> new releases and concerts, and get an alert when something drops.
> – Offline detection that reloads the page when the connection returns.
> Physical goods only, paid through our Shopify checkout, so in-app purchase does not apply. On the checkout page,
> "Pay in Safari" opens the same checkout in a Safari sheet.
> The app can be used without an account. Demo account: [see below]. Account deletion: Shop tab → More → Delete my
> account.

Only promise the alerts once `api.koolseoul.com` is sending them for real.

### Demo account

- The shop signs customers in with a **code sent by email**, so there is no password to give Apple. Create
  `appreview@koolseoul.com` (or similar) in a mailbox the reviewer can open, and write the mailbox's address and
  password in the review notes. Use it for nothing else, and change its password after the review.
- Prepare it: a few wishlist products, one past test order, an address. Never a real customer's account.
- Also write that everything except order history works without signing in.

**Contact**: name, phone and email of someone who answers within a day.

## 6. Export compliance

The app only uses HTTPS from iOS, which is exempt. `ITSAppUsesNonExemptEncryption: false` in `app.json` answers the
question for every build. Review this if the app ever adds its own encryption.

## 7. TestFlight

1. Check first: `cd app && npm ci && npm run typecheck && npm run lint && npm run check:scripts`.
2. `npx eas-cli@latest build -p ios --profile production` (uses the EAS build quota), then
   `npx eas-cli@latest submit -p ios --profile production`.
3. App Store Connect → TestFlight: the build appears after processing (usually under an hour).
4. **Internal testing**: a group with the team (up to 100 people with App Store Connect access), no review.
5. **External testing**: needs a short beta review, a test description and a contact email.
6. Test on real iPhones, one of them small (SE), before submitting:
   - [ ] Tabs, Shop menu, page header with its back arrow, offline screen, placeholders: nothing cut off or under the
         Dynamic Island / home indicator, on an SE and a Pro Max.
   - [ ] First launch: no permission prompt. First launch in airplane mode: offline screen, no crash.
   - [ ] First heart on a product, and first followed artist: the screen that explains alerts appears. "Not now": the item or artist stays saved. "Continue": the notification prompt appears. Refuse it: everything still works.
   - [ ] Push from https://expo.dev/notifications with data `{"path":"/products/<handle>"}`: opens the product with the
         app closed, in the background and open. Also `{"path":"app:/wishlist"}` and `{"url":"/cart"}`.
   - [ ] Cart left for 24 h: the reminder opens the Cart tab.
   - [ ] Checkout in the page with a card, **Apple Pay** and **PayPal**; then the same from "Pay in Safari". After
         paying in Safari, the cart in the app is empty.
   - [ ] "Buy it now" checkout: no "Pay in Safari" bar there (its address cannot be opened outside the app).
   - [ ] Sign in with the email code; Account tab; order history.
   - [ ] Swipe back in pages, pull to refresh, photo search with the camera.
   - [ ] koolseoul.com links from Notes or Messages, once section 2 is done.
   - [ ] Largest text size; a phone set to Japanese.

## 8. Submit

App Store Connect → the version → add the build, screenshots, privacy answers and review notes → **Add for Review**.
Choose **Manually release this version**: Arthur presses the final button. Do not announce a date before approval.
If refused, answer in Resolution Center; for 4.2, see section 5.
