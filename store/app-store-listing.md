# App Store listing: Kool Seoul for iPhone

Ready to paste into App Store Connect. Written 30 December 2026. It names only what works in the iPhone app of that day.
Primary language **English (U.S.)**. Limits checked: name 30, subtitle 30, keywords 100 bytes, promotional text 170,
description 4,000, review notes 4,000 bytes.

| Field | Text |
|---|---|
| Name | `Kool Seoul` |
| Subtitle | `K-beauty & K-pop from Seoul` (27) |
| Bundle ID / SKU | `com.koolseoul.app` / `kool-seoul-ios` |
| Primary category | **Shopping** (no second one needed) |
| Price | Free, no in-app purchase |
| Support URL | https://koolseoul.com/pages/contact |
| Marketing URL | https://koolseoul.com |
| Privacy policy URL | https://koolseoul.com/pages/app-privacy |
| Copyright | `2026 MPC Trades` |
| Release | **Manually release this version** |

**Keywords** (no spaces after commas; words already in the name and subtitle are not repeated):

```
korean,skincare,makeup,cosmetics,sunscreen,serum,album,lightstick,preorder,merch,wishlist,restock
```

**Promotional text**:

```
Korean skincare, makeup and K-pop, shipped worldwide from Seoul. Save what you love and hear when it is back in stock or cheaper.
```

**Description**:

```
Korean skincare, makeup and K-pop, picked in Seoul and shipped to your door.

SHOP THE WHOLE STORE
Browse by category, brand or skin concern, or search by name. Prices are in US dollars, and you pay on our secure checkout.

A WISHLIST THAT TELLS YOU
Save products with the heart, no account needed. The Wishlist tab shows today's price and what is sold out, and you can add everything in stock to your cart in one tap. Sign in and your list joins the one in your account. Turn on alerts and we tell you when a saved product is back in stock or its price drops. You choose the alerts for each product.

FOLLOW YOUR K-POP ARTISTS
Find your artists in the K-pop tab and follow them with one tap. Each artist's page shows pre-orders, new items and lightsticks. Choose which alerts you want for each artist, and see the dates of their upcoming concerts.

KNOW WHERE YOUR ORDER IS
Pay in the app while signed in, and My orders shows each step, from confirmed to delivered, with a link to follow your parcel.

YOUR ALERTS, YOUR RULES
Every alert stays in the notification centre. Turn each type on or off. At night, alerts wait until morning. News and deals are off until you turn them on.

HELP
Write to us on Telegram or by email, with your order number already filled in.

You can shop and save products without an account. You need one for order tracking. You can delete your account at any time from the Account tab.

Available in English and Japanese.

Questions? contact@koolseoul.com
```

Left out on purpose: the AI skin analysis (hidden on iPhone), concert **alerts** (off in version 1; only the
list of dates is shown), the days left before a release (could be read as the last day to order), "last day of a pre-order" (no product has a closing date), Apple Pay and PayPal
(until tested on a real iPhone).

**What's New**: not asked for on the first version.

## Age rating answers

| Question | Answer |
|---|---|
| Parental controls, age assurance | No |
| Unrestricted web access | **No** (our shop only; other sites open in Safari's sheet) |
| User-generated content | **Yes if the question covers product reviews** shown on shop pages, else No |
| Messaging or chat | No (Help opens Telegram or Mail) |
| Advertising | **Yes** while the shop shows promotions of its own products, if the question covers them |
| Violence, sexual content, nudity, horror, profanity, drugs, alcohol, tobacco | None |
| Medical or wellness | None: cosmetics, no medical advice |
| Gambling, contests, loot boxes | None |

Read each question as App Store Connect words it. Do not lower the rating by hand.

## App Privacy answers

Data the shop's pages collect inside the app counts as collected by the app. Facts: `data-safety.md` and the code.

**Advertising trackers are off in the iPhone app** (list and tests: `trackers.md`). So the answer to "used to track you" is
**No**, and the app needs no tracking question (ATT). **Check one thing before sending these answers**: in Shopify, the
"Facebook & Instagram" and "Google & YouTube" apps can send orders to Meta and Google straight from Shopify's servers. The
app cannot stop that. While it is on for orders made in the app, "No" is not true.

Same order as App Store Connect. First question, "Do you or your third-party partners collect data from this app?": **Yes**.
Tick only the types marked Yes. "Tracking" is **No** for every one.

| Group | Data type | Collected | Used for | Linked to the person |
|---|---|---|---|---|
| Contact Info | Name | **Yes** | App Functionality | Yes |
| | Email Address | **Yes** | Developer's Advertising or Marketing (newsletter), App Functionality | Yes |
| | Phone Number | **Yes** | App Functionality | Yes |
| | Physical Address | **Yes** | App Functionality | Yes |
| | Other User Contact Info | No | | |
| Health & Fitness | Health, Fitness | No | | |
| Financial Info | Payment Info | **Yes** | App Functionality (Shopify's checkout) | Yes |
| | Credit Info, Other Financial Info | No | | |
| Location | Precise Location, Coarse Location | No | | |
| Sensitive Info | Sensitive Info | No | | |
| Contacts | Contacts | No | | |
| User Content | Emails or Text Messages | No | | |
| | Photos or Videos | **Yes** | App Functionality (search by photo) | No |
| | Audio Data, Gameplay Content | No | | |
| | Customer Support | **Yes** | App Functionality (contact forms) | Yes |
| | Other User Content | **Yes** | App Functionality (product reviews) | Yes |
| Browsing History | Browsing History | No (only our own shop: Product Interaction) | | |
| Search History | Search History | **Yes** | Analytics | Yes |
| Identifiers | User ID | **Yes** | App Functionality (shop customer number) | Yes |
| | Device ID | **Yes** | Analytics, App Functionality (push address, install and visitor numbers) | Yes |
| Purchases | Purchase History | **Yes** | Analytics, App Functionality | Yes |
| Usage Data | Product Interaction | **Yes** | Analytics, App Functionality | Yes |
| | Advertising Data, Other Usage Data | No | | |
| Diagnostics | Crash Data | No (Apple's own reports do not count) | | |
| | Performance Data | **Yes** | Analytics (Shopify measures page speed) | No |
| | Other Diagnostic Data | No | | |
| Surroundings | Environment Scanning | No | | |
| Body | Hands, Head | No | | |
| Other Data | Other Data Types | **Yes** | Analytics, App Functionality (language, time zone, country setting, screen size) | Yes |

- These answers are for the app **without the AI skin analysis** (hidden on iPhone).
- Crash reports: Apple's own only (App Store Connect and Xcode). No Sentry.
- App SDKs: Expo (push goes through Expo's service, then Apple), WebView, NetInfo. OneSignal and Firebase are **not** in
  the iPhone build.

## Review notes

Replace the parts in [brackets]. Send only after the steps in `app-store-checklist.md` are done.

```
Kool Seoul is a K-beauty and K-pop store that ships physical goods from Seoul. Payment is on our Shopify checkout, so in-app purchase does not apply (3.1.3(e)).

Native features, beyond the store pages:
- Wishlist tab: works without an account; current price and stock, filters, add all to cart. It joins the account's list at sign-in. Alerts for back in stock and price drops, set for each product under its page.
- K-pop tab: follow artists; each artist has a page with pre-orders, new items and lightsticks, its own alert settings, and a list of upcoming concerts (information only, no tickets sold).
- Notification centre (bell on Home and Wishlist) and alert settings, with quiet hours.
- My orders (Account tab): tracking for orders paid in the app.
- Search, Help and offline screens.

SIGN IN
Our shop signs customers in with a one-time code sent by email; there is no password. Please use this test account:
Email: [review mailbox address]
To read the code, open [mailbox web address] and sign in with the same address and this password: [mailbox password]
Steps: Account tab > Sign in > enter the email > open the mailbox > type the 6-digit code.
The account already has saved products, followed artists and an order. The wishlist, K-pop, search, the shop and the cart work without signing in.

NOTIFICATIONS
The app asks only after a screen that explains alerts, when a first product is saved or a first artist is followed. The app works fully if refused. News and deals are off by default (4.5.4).

PRIVACY
The advertising trackers of our website are blocked in the app, so it does not ask for tracking permission.

ACCOUNT DELETION (5.1.1(v))
Account tab > Delete my account (also Shop > More). The deletion form opens in the app. The account is deleted within 30 days at most and we confirm by email. "Delete app data" on the same screen erases the app's data on our server at once.

Contact: [name, phone, email]
```

**When automatic deletion is on** (`ACCOUNT_ERASURE=1` on the live server, tested with a test account), replace the
ACCOUNT DELETION part with:

```
ACCOUNT DELETION (5.1.1(v))
Account tab > Delete my account (also Shop > More). For safety, the app signs you out and asks for a new sign-in with an emailed code, then a last confirmation. The account is erased about 5 days later, with no form and no contact with our team. Past orders stay without personal data, for our legal accounts. Please do this last: it removes the test account.
```

## Reviewer access

Customers sign in on Shopify's page (`account.koolseoul.com`) with a **code sent by email**. Apple's reviewer cannot get
a code sent to us. Safe way:

1. Make a new mailbox only for this, for example `appreview@koolseoul.com`, with web access and its own password. No
   two-step sign-in on it, no forwarding, nothing else in it, no rights in Shopify or any other tool.
2. Sign in to the app once with it. Save 4 products, follow 3 artists, place one low-price test order **in the app**.
   Use the office address, never a real customer's.
3. Test from another network, in a private window: the mailbox must open with only the address and the password.
4. Put them in App Store Connect only (App Review Information). Never in git, chat or email.
5. Change the mailbox password after each review, and check it again before each new version.

## Screenshots

See `graphics/screenshots/ios/README.md`.
