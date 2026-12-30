# App Store Connect: Kool Seoul for iPhone, step by step

The iPhone version of [`play-console-checklist.md`](play-console-checklist.md). Same codebase (`app/`), bundle ID
`com.koolseoul.app`, iPhone only, free, no in-app purchase. Written 2026-12-17.

## Status

| Step | Who | State (30 Dec 2026) |
|---|---|---|
| iOS settings in `app.json`, team ID in `eas.json` | iOS dev | Done, with the app's Apple ID number (6853940066). iPhone only, version 1.0.0 |
| Same Apple account as Ma Petite Corée | Sophea | Decided |
| Bundle ID registered, app created in App Store Connect | Sophea | Done: Apple ID 6853940066, SKU `kool-seoul-ios` |
| Native features for guideline 4.2 (section 5) | iOS dev | Built, server and K-pop live |
| Order alerts and My orders only for the order's account | Server | **Live** since 30 Dec |
| Second server update: concert calendar, no late or false alerts, promotions off by default on iPhone, icon badge | Server | **Live** since 30 Dec |
| Third server update: release dates, concert alerts off, pictures in alerts, automatic deletion (stays off) | Server | **Live** since 30 Dec |
| AI skin analysis on iPhone | iOS dev | Hidden, not part of version 1 |
| Automatic account deletion | Sophea | Built and tested without a real customer. Needs the scope `write_customer_data_erasure`, then a test account |
| Privacy and delete-account pages | Sophea | Text ready, **to publish** (the live ones name Android only) |
| Ad trackers off inside the iPhone app ([`trackers.md`](trackers.md)) | iOS dev | Done, in the app only |
| **Check "data sharing"** in Shopify's Meta and Google apps | Sophea | **To do before the privacy answers** |
| Push key (APNs) | Sophea signs in | To do, at the first EAS build |
| Universal links (section 2) | Shopify | To do; nothing breaks without them |
| Listing, privacy answers, review notes | iOS dev | Done: [`app-store-listing.md`](app-store-listing.md) |
| Reviewer mailbox, test order | Sophea | To do |
| Screenshots, two sizes | iOS dev | Done, no customer data |
| TestFlight, tests on a real iPhone | Both | To do |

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
| `appleId` | Not in the file: EAS asks for it when you upload, so no email is in git |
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

### Tracking permission: not needed

Apple: tracking in a web view inside the app counts as the app's own tracking
(https://developer.apple.com/app-store/user-privacy-and-data-use/). The iPhone app blocks the advertising trackers of the
shop pages ([`trackers.md`](trackers.md)), so there is no permission question (ATT).

One check is left, in Shopify admin: the settings of "Facebook & Instagram" and "Google & YouTube" → data sharing. They
can send orders to Meta and Google from Shopify's servers, and the app cannot stop that. If it is on, either turn it off
(it also changes the website's ad results) or do not answer "No" to tracking.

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
- **Built, off for now**: the app asks for a new sign-in and a last confirmation, then our server asks Shopify to erase the
  customer (`customerRequestDataErasure`, done after 5 days; orders stay without personal data). To turn it on: add the
  scope `write_customer_data_erasure` to our Shopify app, test with a test account, set `ACCOUNT_ERASURE=1`. The app then
  shows it by itself, without a new version.

#### Turn automatic deletion on: exact steps

1. Shopify **Dev Dashboard** (dev.shopify.com) → Apps → the app whose keys our alerts server uses → **Versions** → new version →
   **Scopes**: add `write_customer_data_erasure`. Keep all the others. **Release**. If the app also asks for protected customer
   data access, stop and send a picture of that screen.
2. Shopify admin (koolseoul) → Settings → Apps → the same app → approve the new permission.
3. Ask Claude to check, read only, that the server now has it.
4. Make a **test customer**: a new email address only for this. Sign in on the website, place one cheap order, wait until it is
   sent or cancel and refund it. Never use a real customer.
5. With a "yes": back up, set `ACCOUNT_ERASURE=1` in the live settings, restart the server. **Everyone with the iPhone app gets
   it from that moment**, so do this before the app is public.
6. On a test iPhone: sign in as the test customer → Account → Delete my account → sign in again with the emailed code → confirm.
   Try once with another account at the second sign-in: it must be refused.
7. Check: the app is signed out and its lists are empty; in Shopify admin the test customer shows a pending erasure (it can still
   be cancelled there for 5 days). About 5 days later: name, email and address are gone, the order is still there.
8. All good: leave it on and publish the extra paragraphs in the privacy and delete-account pages. Anything wrong: set
   `ACCOUNT_ERASURE=0` and restart. The app shows the form again by itself.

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
