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
Sign in and save products with the heart. The Wishlist tab shows today's price and what is sold out. Turn on alerts and we tell you when a saved product is back in stock or its price drops. You choose the alerts for each product.

FOLLOW YOUR K-POP ARTISTS
Find your artists in the K-pop tab and follow them with one tap. Each artist's page shows pre-orders, new items and lightsticks. Choose which alerts you want for each artist.

KNOW WHERE YOUR ORDER IS
Pay in the app while signed in, and My orders shows each step, from confirmed to delivered, with a link to follow your parcel.

YOUR ALERTS, YOUR RULES
Every alert stays in the notification centre. Turn each type on or off. At night, alerts wait until morning. News and deals are off until you turn them on.

HELP
Write to us on Telegram or by email, with your order number already filled in.

You can shop without an account. You need one for the wishlist and order tracking. You can ask us to delete your account at any time from the Account tab.

Available in English and Japanese.

Questions? contact@koolseoul.com
```

Left out on purpose: concerts (until the calendar fix is live on the server), pre-order countdown (no product has a
closing date yet), Apple Pay and PayPal (until tested on a real iPhone).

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

**Decide first: the advertising pixels.** The shop pages load Meta, Google, wetracked.io and UpPromote. While they run in
the app, the honest answer is "**Yes, used to track you**", and Apple then requires its tracking question (ATT), which
the app does not have. The table is for **pixels switched off in the app** (the plan). Do not submit it before they are off.

| Data type | Linked to the person | Used for |
|---|---|---|
| Name, Email Address, Phone Number, Physical Address | Yes | App Functionality; Email also Developer's Advertising or Marketing (newsletter) |
| Payment Info | Yes | App Functionality (Shopify checkout) |
| Purchase History | Yes | App Functionality, Analytics |
| Search History | Yes | Analytics |
| Photos or Videos | No | App Functionality (search by photo) |
| Customer Support | Yes | App Functionality (contact forms) |
| User ID | Yes | App Functionality (shop customer number) |
| Device ID | Yes | App Functionality (push address, install number), Analytics (visitor number) |
| Product Interaction | Yes | App Functionality, Analytics |

- **Tracking**: No, only once the ad pixels are off.
- **Not collected**: precise or coarse location, contacts, health, browsing outside the shop, crash data (the app has no
  crash tool; Apple's own reports do not count).
- App SDKs: Expo (push goes through Expo's service, then Apple), WebView, NetInfo. OneSignal and Firebase are **not** in
  the iPhone build.

## Review notes

Replace the parts in [brackets]. Send only after the steps in `app-store-checklist.md` are done.

```
Kool Seoul is a K-beauty and K-pop store that ships physical goods from Seoul. Payment is on our Shopify checkout, so in-app purchase does not apply (3.1.3(e)).

Native features, beyond the store pages:
- Wishlist tab: saved products with current price and stock. Alerts for back in stock and price drops, set for each product under its page.
- K-pop tab: follow artists; each artist has a page with pre-orders, new items and lightsticks, and its own alert settings.
- Notification centre (bell on Home and Wishlist) and alert settings, with quiet hours.
- My orders (Account tab): tracking for orders paid in the app.
- Search, Help and offline screens.

SIGN IN
Our shop signs customers in with a one-time code sent by email; there is no password. Please use this test account:
Email: [review mailbox address]
To read the code, open [mailbox web address] and sign in with the same address and this password: [mailbox password]
Steps: Account tab > Sign in > enter the email > open the mailbox > type the 6-digit code.
The account already has saved products, followed artists and an order. K-pop, search, the shop and the cart work without signing in.

NOTIFICATIONS
The app asks only after a screen that explains alerts, when a first product is saved or a first artist is followed. The app works fully if refused. News and deals are off by default (4.5.4).

ACCOUNT DELETION (5.1.1(v))
Account tab > Delete my account (also Shop > More). The deletion form opens in the app. The account is deleted within 30 days at most and we confirm by email. "Delete app data" on the same screen erases the app's data on our server at once.

Contact: [name, phone, email]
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
