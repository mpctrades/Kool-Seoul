# Trackers on koolseoul.com, and what the iPhone app does with them

Checked on 30 December 2026 on a product page and on the checkout page, first as a normal phone browser, then with the
app's scripts. The block is only in the iPhone app (`NO_TRACKERS_SCRIPT` in `app/src/lib/app-mode.ts`). The website, the
theme, Shopify settings and the Android app are not changed.

| Tracker | Where it loads from | In the iPhone app |
|---|---|---|
| Meta (Facebook) pixel 1101279351227259 | Shopify pixel, app "Facebook & Instagram" | Off |
| Google Analytics 4, Google Ads, Merchant Center (G-J4ESS69F3J, AW-16650848681, GT-WP4468PT) | Shopify pixel, app "Google & YouTube" | Off |
| DoubleClick / Google audiences | Loaded by the Google tag | Off |
| wetracked.io | Custom pixel, and a script the app adds to every page | Off |
| "MPC Trades — Signaux" (staff.mapetitecoree.com/api/mkt) | Custom pixel | Off |
| Omnisend | Shopify pixel, theme app block, pop-up form | Off (its pop-up too) |
| Brevo / PushOwl (app 1615517, from its settings) | Shopify pixel | Off |
| UpPromote (app 2773553, affiliate links) | Shopify pixel | Off |
| Judge.me tracking | Shopify pixel | Off. The reviews still show. |
| App 2361312 (account 5493726672699, name not known) | Shopify pixel | Off |
| CartWatch (app 356527079425) | Shopify pixel, theme app block | Pixel off. Its page script stays (protection, no advertising). |
| Shopify's own statistics | Shopify | **On**: visits and sales in Shopify reports |
| Shop's own counters (staff.mapetitecoree.com: visitor, presence, add to cart) | Theme code | **On**: page, random number, screen size, time zone. No advertising. |

## Checked with the block on

- Product page, reviews, cart and checkout work as before. The checkout has the same fields, buttons and payment frames.
- No request goes to Meta, Google, Omnisend, wetracked.io, Judge.me tracking or `/api/mkt`.
- Not checked: a real payment on a real iPhone (PayPal, Apple Pay).

## What the app cannot turn off

- **Orders sent by Shopify's servers.** The Meta and Google apps can also send orders directly from Shopify ("data sharing"
  in each app's settings). No app or theme code can stop that. It has to be checked in Shopify before the App Privacy
  answers are sent to Apple: see `app-store-checklist.md`.
- **Checkout opened in Safari** ("Pay in Safari") is the normal website, with its trackers and cookie banner.

## Side effect

An order made in the iPhone app is no longer credited to an UpPromote affiliate or to a Meta or Google ad.
