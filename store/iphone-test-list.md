# Tests on a real iPhone (TestFlight build)

Use the review account and a team account, never a customer's. Write OK or what happened. One phone should be small (SE).
Push tests: https://expo.dev/notifications, with the phone's push token.

| # | Do this | It must |
|---|---|---|
| **Push** | Allow notifications first (save a product or follow an artist) | Explain screen, then Apple's question |
| 1 | Close the app fully. Send a push with data `{"path":"/products/<handle>"}`, tap it | Open that product |
| 2 | Same, with the app in the background | Open that product |
| 3 | Same, with the app open | Show a banner; tapping it opens the product |
| 4 | Data `{"path":"app:/wishlist"}`, then `{"url":"/cart"}` | Open the Wishlist tab, then the Cart tab |
| 4b | Real alert with a product picture, app closed | The picture shows (cannot be checked on a simulator) |
| 5 | Receive 2 alerts, look at the app icon, then "Mark all as read" | Icon shows the number, then nothing |
| **Payment** (real, low price, then refund) | | |
| 6 | Pay with **Apple Pay** in the app | Order confirmed; the cart is empty |
| 7 | Pay with **PayPal** in the app | PayPal opens and comes back; order confirmed |
| 8 | Do 6 and 7 again from "Pay in Safari" | Same; the app's cart is empty after |
| 9 | Pay by card with a bank check (3-D Secure) | Bank page opens and comes back |
| 10 | Account → My orders, after a few minutes | The order shows; its page opens from the push |
| **Wishlist** | | |
| 11 | Signed out, save 3 products (one also saved in the account) | They are in the Wishlist tab, no sign-in asked |
| 12 | Sign in with the email code | The list has the phone's and the account's products, each once |
| 12b | Filters, then "Add all to cart" | Right products in each filter; the cart has each product once |
| 13 | Sign out, sign in with another account | The first account's wishlist and orders are not shown |
| 14 | Switch "back in stock" on and off under a product, reopen it | The choice is kept |
| **K-pop** | | |
| 15 | Search an artist, follow, close and reopen the app | Still followed |
| 16 | Artist page: change the alert switches, reopen | Choices are kept |
| 17 | No concerts for your artists | No concert section, no empty title, no concert alert switch |
| 17b | Pre-order with a release date | "Release D-12" and "Release date: 11 Jan", same days as the website |
| 17c | Follow an artist, look at its alert switches | No "Last day of a pre-order" |
| 17d | Shop tab, and links in the shop pages | No AI skin analysis |
| **No internet** | | |
| 18 | First launch in airplane mode | Offline screen, no crash |
| 19 | Airplane mode after using the app: Wishlist, K-pop, Notifications | Last content shows; back online it reloads |
| **Permission refused** | | |
| 20 | "Not now" on the explain screen | Product or artist stays saved |
| 21 | Refuse Apple's question | Everything works; "Turn on" leads to iPhone Settings |
| 22 | First photo search | The app says the photo goes to Anthropic, an AI company. Cancel: nothing opens. Continue: the photo choice opens, and the question does not come back |
| 22b | Photo search, refuse the camera | No crash; a picture can still be chosen |
| **Large text and small iPhone** | | |
| 23 | Settings → Accessibility → largest text: all tabs, Alert settings, an artist, Delete my account | Nothing cut off; every button can be tapped |
| 24 | The same screens on an iPhone SE | Same |
| 25 | iPhone in Japanese | Tabs and pages in Japanese |
| **Account** | | |
| 26 | Account tab → Delete my account | 3 steps, 30 days, then the form opens in the app |
| 26b | Same, once automatic deletion is on. **Test account only** | New sign-in asked; another account is refused; "erased in about 5 days" |
| 27 | "Delete app data", then open Notifications and My orders | Both are empty |
| 28 | Use the app one day | No crash (TestFlight → Crashes is empty) |
