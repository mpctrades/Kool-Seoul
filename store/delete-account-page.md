# Shopify page: /pages/delete-account

Shopify admin → Online Store → Pages → Add page. Title **Delete my account**, handle `delete-account`,
visible. Then enter https://koolseoul.com/pages/delete-account in Play Console → App content → Data deletion.

The app opens this page from **Shop tab → More → Delete my account** (and the privacy page from
**Privacy policy** just above it), so both pages must be live before the app is released.

**Final text of 30 December 2026: waits for approval, not published.** Staff: a request also means deleting the person's skin
analysis on our server and in Brevo.

---

## Delete my account and data

**Kool Seoul app**: uninstalling the app erases what it kept on your phone. Our alerts server keeps your wishlist,
followed artists, alerts, alert settings and the orders paid in the app, to send your alerts. On iPhone, delete it at once in
**Account tab → Delete my account → Delete app data**. On Android, ask at **contact@koolseoul.com**. Without a
request, it is deleted 12 months after the app was last opened.

**Shop customer account**: to delete your account (name, email, addresses, wishlist, order history), fill in
the form below, or email **contact@koolseoul.com** from your account's email address with the subject
"Account deletion". We confirm the deletion within 30 days. Invoices are kept for the period the law
requires, then deleted.

**AI skin analysis** (website and Android app): your email, first name, answers and results are deleted with the same request.
Write from the email address you used for the analysis.

---

**Not part of the page. When automatic deletion is on** (`ACCOUNT_ERASURE=1`), add this above the form:

> **On iPhone**, you can delete your account in the app, without this form: Account tab → Delete my account. You sign in
> again with a code sent by email, then confirm. Your name, email, phone and addresses are erased about 5 days later. Past
> orders stay without them, because the law requires us to keep our accounts.

---

## Request form (bottom of the page)

A plain Shopify contact form in the page HTML (Ma Petite Corée uses the same): it posts to `/contact` with
the tag `account-deletion`, subject "Account deletion", the account email (required) and a prefilled
message. Staff check the request comes from the account's address, then Shopify admin → Customers → the
customer → **Erase personal data**.

```html
<form method="post" action="/contact#delete-request" accept-charset="UTF-8">
  <input type="hidden" name="form_type" value="contact">
  <input type="hidden" name="utf8" value="✓">
  <input type="hidden" name="contact[tags]" value="account-deletion">
  <input type="hidden" name="contact[subject]" value="Account deletion">
  <label for="del-email">Your account email</label>
  <input id="del-email" type="email" name="contact[email]" required autocomplete="email">
  <textarea name="contact[body]" rows="3">Please delete my Kool Seoul account and its data.</textarea>
  <button type="submit">Send deletion request</button>
</form>
```
