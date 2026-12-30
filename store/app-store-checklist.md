# App Store Connect: Kool Seoul for iPhone, step by step

The iPhone version of [`play-console-checklist.md`](play-console-checklist.md). Same codebase (`app/`), bundle ID
`com.koolseoul.app`, iPhone only, free, no in-app purchase. Written 2026-12-17.

## Status

| Step | Who | State (30 Dec 2026) |
|---|---|---|
| iOS settings in `app.json`, team ID in `eas.json` | iOS dev | Done. Still to fill in: `appleId`, `ascAppId` (section 1) |
| Same Apple account as Ma Petite Corée | Sophea | Decided |
| Bundle ID registered, app created in App Store Connect | Sophea | **To do / confirm** |
| Native features for guideline 4.2 (section 5) | iOS dev | Built, server and K-pop live |
| Order alerts and My orders only for the order's account | Server | **Live** since 30 Dec |
| Second server update: concert calendar, no late or false alerts, promotions off by default on iPhone, icon badge | Server | In the code (branch `ios`), **waits for a "yes"** |
| Privacy and delete-account pages | Sophea | Text ready, **to publish** (the live ones name Android only) |
| **Ad pixels off inside the app** (section 3) | Shopify / theme | **To do before the privacy answers** |
| Push key (APNs) | Sophea signs in | To do, at the first EAS build |
| Universal links (section 2) | Shopify | To do; nothing breaks without them |
| Listing, privacy answers, review notes | iOS dev | Done: [`app-store-listing.md`](app-store-listing.md) |
| Reviewer mailbox, test order | Sophea | To do |
| TestFlight, tests on a real iPhone, screenshots | Both | To do |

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

Shopify serves this address itself, so a theme file cannot replace it. The supported way is the Admin API mutation
[`mobilePlatformApplicationCreate`](https://shopify.dev/docs/api/admin-graphql/latest/mutations/mobilePlatformApplicationCreate)
with `apple: { appId: "5AQ33B37J3.com.koolseoul.app", universalLinksEnabled: true, sharedWebCredentialsEnabled: false,
appClipsEnabled: false }`. It needs the scope `write_mobile_platform_applications`, which **Shopify Support** turns on for
our app. Shopify writes the file itself, so check afterwards which addresses it covers (checkout and `/account` should stay
in Safari). Until then links open in Safari and nothing in the app breaks. After a change, Apple can take a day to notice;
reinstall the app to test.

## 3. Privacy

**Privacy policy URL**: https://koolseoul.com/pages/app-privacy

### Pages to publish

The live page (17 Dec) describes the alert server but names Android only. The new text is in `privacy-policy-app.md`,
and `delete-account-page.md` is corrected too (it said the server keeps nothing). Publish both after the server deploy.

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

The table is in [`app-store-listing.md`](app-store-listing.md) ("App Privacy answers"). Privacy manifest
(`PrivacyInfo.xcprivacy`): added to the build by Expo, checked in a release build on 30 December 2026.

### Order alerts and My orders: only for the account that placed the order

Live since 30 December 2026, on Android and iPhone. Guest orders get no order push.

### Account deletion (guideline 5.1.1(v))

In the app: **Account tab → Delete my account** (also Shop → More). The screen gives the three steps and the time (30 days
at most), then opens the form inside the app. "Delete app data" erases our server's data at once.

Apple (https://developer.apple.com/support/offering-account-deletion-in-your-app/): finishing on a web page is accepted
with a direct link, and so is a manual process, if we say how long it takes and confirm when it is done. But the customer
must not have to email, call or "go through other support flows". Our form is a Shopify contact form read by staff: it
probably passes, but a reviewer may call it a support flow.

- **Must do now**: staff answer every request (tag `account-deletion`): Customers → Erase personal data, then an email.
- **Safer, to build if wanted**: the app asks our server, which checks the signed-in customer and calls
  `customerRequestDataErasure` in Shopify. No form, no staff. It needs the scope `write_customer_data_erasure`.

### Permissions the app asks for

| Permission | When |
|---|---|
| Notifications | After a screen that explains alerts, at the first wishlist item or first followed artist, never at launch |
| Camera | When the customer chooses "Take a photo" in the shop's photo search |

No Face ID or barcode scanner in the app, so neither is declared. Photos: iOS's own picker, no permission needed.

## 4. Store listing

Texts, age rating and privacy answers: [`app-store-listing.md`](app-store-listing.md). Screenshots:
[`graphics/screenshots/ios/README.md`](graphics/screenshots/ios/README.md).

## 5. App Review

### Guideline 4.2 (minimum functionality): the main risk

Apple refuses apps that are a repackaged website. **What is native today**: the tab bar with cart badge, the Shop menu,
the cart reminder notification, alerts from the server (back in stock, price drop, orders), the offline and error
screens, loading placeholders, the Safari checkout sheet, the Wishlist tab (native list, 18 Dec), the notification centre
(bell on the Wishlist tab) and alert settings (also in Shop → More), built 25 Dec, the K-pop tab with followed artists,
artist pages and a concert calendar, built 28 Dec (live on the server since 30 Dec).
**Order tracking** is built (28 Dec): to test with a real test order. Built 28 Dec too (branch `ios`): the app's own bar on
Home (search, bell) with the website's header hidden, the search screen with recent searches, Help from an order
(Telegram, email), Delete my account (Shop → More), and the heart and alert switches under product pages.
**Account deletion (guideline 5.1.1(v))**: Shop → More → Delete my account erases the app's data on our server at once; the shop
account is a request sent from the website's form, which the shop's team must handle.
Submitting without them is a real risk of refusal. The server already has the API for the wishlist, notification centre
and alert settings (`server/README.md`).

### Notes for the reviewer and demo account

In [`app-store-listing.md`](app-store-listing.md): "Review notes" and "Reviewer access".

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
6. Test on real iPhones, one of them small (SE), before submitting: [`iphone-test-list.md`](iphone-test-list.md).

## 8. Submit

App Store Connect → the version → add the build, screenshots, privacy answers and review notes → **Add for Review**.
Choose **Manually release this version**: Arthur presses the final button. Do not announce a date before approval.
If refused, answer in Resolution Center; for 4.2, see section 5.
