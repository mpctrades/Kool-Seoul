# Privacy policy: the app's own page

Shopify admin → Online Store → Pages → Add page. Title **Kool Seoul app privacy**, handle `app-privacy`,
visible. Its address, https://koolseoul.com/pages/app-privacy, goes in Play Console → App content →
Privacy policy. The shop's own policy (https://koolseoul.com/policies/privacy-policy) stays as it is.
Facts come from `data-safety.md`; change both together.

**Before publishing**: the company is filled in as the site footer shows it (MPC Trades, Seoul); add the full
street address if you want it shown. Published on 17 December 2026.

**Version of 30 December 2026 (adds iPhone): not published yet.** Publish it only once the server with the order alert
rule ("only while the account that placed the order is signed in") is live: until then that sentence is not true.
That rule is live since 30 December.
The text says the advertising tools are off in the iPhone app: check the Meta and Google "data sharing" first
(`app-store-listing.md`, App Privacy answers).

---

## Kool Seoul mobile app

The Kool Seoul app (iPhone and Android) shows our shop, koolseoul.com, with native tabs, a cart badge and a cart reminder.
The iPhone app also has its own wishlist, search, K-pop, order tracking and notification screens.

**What the app keeps**

- **Alerts server** (api.koolseoul.com, run by MPC Trades): to send you alerts, the app registers with our
  server. It sends a random install number made by the app, the notification address of your phone (a push
  token, delivered through Expo's push service and Apple on iPhone or Google Firebase on Android), the app language, your phone's time zone and
  country setting, and:
  - the products in your wishlist (also without an account, on iPhone) and their prices, for "back in stock" and "price drop" alerts;
  - when you are signed in, your shop customer number (signed by the shop), and the cart you pay in the app, so
    we can tell you when your order is confirmed, shipped and delivered. Shopify then sends our server that
    order's number, items, total and delivery status;
  - on iPhone, the K-pop artists you follow;
  - your alert settings, and which alerts you opened.

  Order alerts are sent only while the account that placed the order is signed in on that phone. Guest orders get
  no order alerts in the app; the shop's emails still come. On iPhone, My orders lists the orders paid in the app
  on that phone by the account that is signed in, and no guest orders.

  No name, email, address or phone number is sent to this server. An install the app has not opened for 12
  months is deleted with all its data. We use this only to send your alerts and show your orders in the app;
  it is not used for advertising and not sold.
- The app adds no tracking of its own. The shop pages it shows send visit
  statistics to our own server (staff.mapetitecoree.com, run by MPC Trades, which runs Kool Seoul): a random
  visitor number, the pages and products you open, your searches in the shop, items added to the cart and
  orders placed, screen size and time zone.
  No name or email is attached to them. We use them only to see how the shop is used.
- **Search by photo**: when you choose this, the photo you pick is sent to our server to find the product.
- **"Product not found" form**: if you fill it in, we keep your email and the product you asked for, to tell
  you when it arrives (and to send our newsletter only if you tick it).
- **Wishlist without an account (iPhone)**: products you save are kept on your phone. When you sign in, they are added to
  the wishlist of your shop account.
- **Cart reminder**: when your cart has items, the app schedules one reminder on your phone for the next day.
  It keeps a short note of which cart it reminded you about, on the phone only.
- **Searches on iPhone**: the app keeps your last 8 searches on the phone only. The results are pages of our shop
  (see below).
- **Language**: phones set to Japanese open the Japanese pages of the shop. No location is used.
- The first page of each screen carries `utm_source=app`, so the shop's statistics can count visits from the
  app. It carries no identifier.
- **Camera**: only when you choose "Take a photo" on the shop's photo search, the phone's camera opens.
  The app itself keeps no photo.

**Shop pages in the app**

The account, wishlist, cart and checkout pages are our Shopify shop's own pages. What you type there (name,
email, address, phone, payment) is handled as described in our privacy policy,
https://koolseoul.com/policies/privacy-policy. Card details are entered in Shopify's checkout and never reach
us.

- **iPhone app**: the advertising, affiliate and email marketing trackers of the website (such as Meta, Google, Omnisend and
  UpPromote) are blocked. Shopify's shop statistics, our own visit statistics above and the product reviews still work. If
  you choose "Pay in Safari", the page opens in your browser and works like our website, with its cookies.
- **Android app**: the pages use the same tools as the website (statistics, advertising with Meta and Google, reviews,
  email marketing, affiliate tracking), also described in that policy.

**Notifications**: the app sends alerts about your wishlist (back in stock, price drop), your orders
(confirmed, shipped, delivered), new arrivals and shop news. The cart reminder is created on your phone. You can
turn notifications off in your phone's settings (iPhone or Android) at any time; the app then stops receiving them.

**Deleting your data**: uninstalling the app erases everything it kept on the phone; our alerts server deletes
that install's data 12 months after its last use, or straight away if you ask at contact@koolseoul.com. On iPhone
you can also delete it yourself, at once: Account tab → Delete my account → Delete app data. To delete your shop
account and its data, see https://koolseoul.com/pages/delete-account or write to contact@koolseoul.com.

**Contact**: contact@koolseoul.com · MPC Trades, Seoul, South Korea

_Last updated: 30 December 2026_ (put the day you publish it)

---

**Not part of the page. When automatic deletion is on** (`ACCOUNT_ERASURE=1`), add this to "Deleting your data":

> On iPhone, you can delete your shop account in the app: Account tab → Delete my account. We ask you to sign in again,
> to be sure it is you. Your name, email, phone and addresses are erased about 5 days later. Past orders stay without
> them, because the law requires us to keep our accounts.
