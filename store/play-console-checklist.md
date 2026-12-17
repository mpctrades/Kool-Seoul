# Google Play Console: Kool Seoul, step by step

Kool Seoul goes on the same verified **MPC Trades** organization account as Ma Petite Corée
(developer ID 8953238092339855905). Organization accounts need no 12-tester / 14-day closed test:
internal testing, then production. Written 2026-12-10, status updated 2026-12-16.

## Status

| Step | Who | State |
|---|---|---|
| Store texts, icon, feature graphic, 5 screenshots (this folder) | Dev | Done (10 Dec) |
| Production build `.aab`, version 1.0.0 (versionCode 3): OneSignal left out, in-app privacy and delete-account rows | Dev | Done (11 Dec): `~/Documents/kool-seoul-builds/kool-seoul-play-11dec.aab` (use this one, not the 10 Dec file) |
| Play policy check of the build: target API 36, 16 KB pages, permissions, no debug, in-app privacy policy and account deletion | Dev | Done (11 Dec) |
| Live theme: change the add-to-cart script's `STORE_ID = 'mpc'` to `'ks'` (or remove it) | Theme / owner | **To do before release** (still live on 16 Dec) |
| Publish `/pages/app-privacy` and `/pages/delete-account` on koolseoul.com (fill in company name/address first) | Owner | Done (17 Dec): both live and visible; the deletion form posts to /contact |
| Check Shopify → Settings → Customer events (pixels) and finish `data-safety.md` | Owner + dev | Done (17 Dec): 8 app pixels + 2 custom pixels active, declared in `data-safety.md` |
| Japanese (ja-JP) listing text and release notes | Dev | Done (16 Dec): `listing.md`, `release-notes/1.0.0.json` |
| Japanese screenshots (`graphics/screenshots/ja-JP/`) | Dev, on a phone set to Japanese | To do (optional: Play shows the English ones otherwise) |
| Launch day: announcement texts, Google Play badge in the website footer | Dev / owner | Ready (16 Dec): `launch-announcement.md`, `theme/snippets/ks-app-badge.liquid` |
| Create the app in Play Console (steps 1–4 below) | Account admin | To do |
| First release to internal testing, test on phones, then production | Account admin + dev | To do |

## 0. Before

- **Package name** `com.koolseoul.app` is fixed for ever after the first upload. It is already used by the
  test builds and the EAS signing key. Change it now or never.
- **Minimum functionality risk.** Play can refuse an app that only shows a website. Kool Seoul adds native
  tabs, a native Shop menu, a cart badge, a cart reminder notification, an offline screen and loading
  placeholders. If Play refuses it, the next step is shop announcements (OneSignal, see the app README).

## 1. Create the app

Play Console (MPC Trades) → Home → **Create app**: name **Kool Seoul**, default language **English (United
States) – en-US**, **App**, **Free**. Accept the declarations.

## 2. App content (Policy → App content)

| Section | Answer |
|---|---|
| Privacy policy | https://koolseoul.com/pages/app-privacy (live since 17 Dec: `privacy-policy-app.md`) |
| App access | All functions usable without an account. Signing in only for orders. Nothing to give reviewers. |
| Ads | No ads (no ad SDK in the app). |
| Content rating | Questionnaire: shopping app, no violence, no gambling, users can buy physical goods. |
| Target audience | 18 and over (as Ma Petite Corée). |
| Data safety | Answers in `data-safety.md` (finish the pixel check first). |
| Data deletion | https://koolseoul.com/pages/delete-account (`delete-account-page.md`). In the app: Shop tab → More → Delete my account |
| Government / financial / health / news apps | No. |

## 3. Store listing

Grow → Store presence → **Main store listing**: texts in `listing.md`; icon `graphics/icon-512.png`, feature
graphic `graphics/feature-graphic-1024x500.png`, phone screenshots `graphics/screenshots/` (5, 1080×2160).
Store settings: category **Shopping**, email contact@koolseoul.com, website https://koolseoul.com.
Manage translations → **Japanese (ja-JP)**: the texts at the end of `listing.md`. Optional, as Ma Petite
Corée: a short YouTube demo video in the "Video" field.

## 4. First release (internal testing)

1. Testing → **Internal testing** → Create release. Let Google manage the app signing key (default).
2. Upload `~/Documents/kool-seoul-builds/kool-seoul-play-11dec.aab` (or the newest production build from
   expo.dev → kool-seoul → Builds → Download). The first upload of a new app must be done by hand in Play Console; `eas submit` works only
   after that.
3. Release notes: `release-notes/1.0.0.json` (en-US and ja-JP).
4. Testers: create an email list (the team), roll out, open the opt-in link on each phone and install from Play.
5. Check on the phones: home, Shop menu, product, add to cart, cart badge, checkout up to payment, sign-in,
   Back button, offline screen.

## 5. Public release

Production → Create release → **Promote** the internal release (same `.aab`), countries: all where the
shop ships, roll out. Google reviews a new app in about 1–7 days. The app is public when the review passes.

## 6. Later: uploads from GitHub / the Mac

- `eas.json` → `submit.production.android` already uploads to the internal track as a draft.
- Give the existing MPC upload service account (project `mpc-play-upload-516710`) access to Kool Seoul in
  Play Console → Users and permissions (release rights on this app), then store its key in EAS once:
  `cd app && npx eas-cli credentials -p android` → Google Service Account → upload the key.
- After that, GitHub → Actions → **Android CI/CD** → Run workflow builds and uploads a new version by itself.
- Or upload one `.aab` from the Mac as a draft internal release with release notes, as for Ma Petite Corée:
  `python3 app/scripts/play-upload.py <key.json> com.koolseoul.app <file.aab> <versionCode> store/release-notes/<version>.json`
  (needs `pip install google-auth requests`; nothing is rolled out until someone publishes it in Play Console).

## 7. Launch day

1. Check https://play.google.com/store/apps/details?id=com.koolseoul.app opens.
2. Push the footer badge (`theme/snippets/ks-app-badge.liquid`, see its comment) to the live theme.
3. Send the newsletter and social posts in `launch-announcement.md`.
