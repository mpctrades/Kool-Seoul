/**
 * "App mode" for the website: the page can tell it is inside the app by
 *  - the browser name (user agent) ending in APP_USER_AGENT,
 *  - window.KS_APP === true and the `ks-app` class on <html>.
 * The theme can use these later to hide its own header, footer or "download our app" banner.
 */
export const APP_USER_AGENT = 'KoolSeoulApp/1.0';

// Selectors hidden in the app. Prefixed with html.ks-app so they beat the theme's
// `.show-mobile{display:block!important}` (equal specificity would let the theme win).
const HIDDEN_IN_APP: string[] = [
  // The theme's fixed bottom bar (Home / Account / Wishlist / Cart): the app's own tabs replace it.
  'mobile-bottom-sticky',
  '.hdr-mobile-bottom',
  // Voice search: the app has no microphone access. The script below already makes the site leave the button
  // out; this hides it if the site's script ran first (the button is the first of two, then a separator).
  '.ks-sp-acts .ks-sp-b:first-child:not(:last-child)',
  '.ks-sp-acts .ks-sp-sep',
];

// Also hidden on pages opened over the tabs (Shop menu, links), where the app's own title bar with its back arrow
// is above the page: the shipping bar and the big logo only push the content down there. The search bar and the
// header icons stay (the header also holds the mini-cart, login and menu pop-ups, so it is not hidden as a whole).
const HIDDEN_ON_SUB_PAGES: string[] = ['#shopify-section-ks11-bar', '#shopify-section-header .hdr-logo'];

// Without the logo, the search bar and the header icons share one row. On phones the theme floats the search
// bar under the icon row (position:absolute) and keeps 60px free for it below the header: both undone here.
const SUB_PAGE_HEADER_CSS =
  'html.ks-app-sub #shopify-section-header .hdr-open-search{position:static!important;top:auto!important;left:auto!important;right:auto!important}' +
  'html.ks-app-sub #shopify-section-header .hdr-content{padding-bottom:0!important}';

const APP_MODE_CSS =
  (HIDDEN_IN_APP.length ? HIDDEN_IN_APP.map((s) => `html.ks-app ${s}`).join(',') + '{display:none!important}' : '') +
  HIDDEN_ON_SUB_PAGES.map((s) => `html.ks-app-sub ${s}`).join(',') +
  '{display:none!important}' +
  SUB_PAGE_HEADER_CSS;

/** Marks a page opened over the tabs (see HIDDEN_ON_SUB_PAGES). Runs before APP_MODE_SCRIPT. */
export const SUB_PAGE_SCRIPT = `document.documentElement.classList.add('ks-app-sub');`;

/**
 * The AI skin analysis (/pages/skin-analysis) in the iPhone app. Not part of version 1.
 * Off = no button on the Shop tab, no links to it in the store's pages, and its address opens the skincare page.
 * Android and the website keep it.
 */
export const SKIN_ANALYSIS_ON_IPHONE = false;
const HIDE_SKIN_ANALYSIS = `var skin = /^((?:[/][a-z]{2}(?:-[a-z]{2})?)?)[/]pages[/]skin(?:-|%2d)analysis/i.exec(location.pathname);
  if (skin) { location.replace(skin[1] + '/collections/skincare'); return; }`;

/** iPhone: the analysis itself (a program on another address, shown in a frame of that page) never loads, whatever leads to it. */
export function isSkinAnalysisProgram(url: string) {
  return !SKIN_ANALYSIS_ON_IPHONE && /^https?:\/\/staff\.mapetitecoree\.com(:\d+)?\/(ks)?diag([/?#-]|$)/i.test(url);
}

/**
 * iPhone only, on every store page, before APP_MODE_SCRIPT: the app has its own bars, search and menus, so the site's
 * shipping bar and its whole header (logo, search, icons, mobile menu) are hidden. The pop-ups that matter (photo search,
 * wishlist sign-in, cart) are outside the header and still work. The style goes on <html> at once: <head> does not
 * exist yet, and waiting for it would flash the header. The cookie banner is left alone: the app does not ask for consent.
 */
// The site's closed cart drawer waits just outside the screen: its shadow showed as a grey band on the right edge.
const IOS_CSS =
  'html.ks-ios .ks11-bar,html.ks-ios #shopify-section-header{display:none!important}' +
  'html.ks-ios #ks11dr{box-shadow:none!important}' +
  (SKIN_ANALYSIS_ON_IPHONE ? '' : 'html.ks-ios a[href*="/pages/skin-analysis"]{display:none!important}html.ks-ios .prd-grid>.col:has(a[href*="/pages/skin-analysis"]){display:none!important}');
export const IOS_APP_SCRIPT = `(function () {
  var root = document.documentElement;
  if (!root) return;
  ${SKIN_ANALYSIS_ON_IPHONE ? '' : HIDE_SKIN_ANALYSIS}
  root.classList.add('ks-ios');
  if (document.getElementById('ks-ios-style')) return;
  var s = document.createElement('style');
  s.id = 'ks-ios-style';
  s.textContent = ${JSON.stringify(IOS_CSS)};
  root.appendChild(s);
})();
`;

/**
 * iPhone only, first of all scripts: no advertising or marketing trackers inside the app, so nobody is followed across
 * other companies' apps and websites (App Store guideline 5.1.2). The website, the checkout outside the app and Android
 * keep theirs: nothing changes in the theme or in Shopify.
 *
 *  1. Shopify's pixel manager starts with its own two entries only (the shop's visits and sales reports). The pixels of
 *     Meta, Google, Omnisend, Brevo, Judge.me, UpPromote, wetracked.io and "Signaux" never start.
 *  2. Scripts and requests to the trackers' own addresses are dropped (some apps load theirs without the manager).
 *
 * Lists by address, on purpose: anything not named here (payment, reviews, the shop's own server) is left alone.
 * Their servers can still get orders from Shopify itself: PRIVACY_CHOICE_SCRIPT says no to that.
 */
const TRACKER_HOSTS =
  '(^|[.])(facebook[.]net|googletagmanager[.]com|google-analytics[.]com|googleadservices[.]com|googlesyndication[.]com|doubleclick[.]net|merchant-center-analytics[.]goog|wetracked[.]io|omnisnippet1[.]com|omnisrc[.]com|omnisend[.]com|omnisendlink[.]com|soundestlink[.]com|pushowl[.]com|brevo[.]com|uppromote[.]com|secomapp[.]com|tiktok[.]com|clarity[.]ms|hotjar[.]com)$|^analytics[.]google[.]com$|^tracking[.]aws[.]judge[.]me$';
// Part of a site that is needed otherwise: address + path.
const TRACKER_PATHS =
  '^([a-z0-9-]+[.])*facebook[.]com/(tr|privacy_sandbox)([/?]|$)|^(www[.])?google([.][a-z]{2,3}){1,2}/(pagead|ads|ccm)/|/pixel[.]wetracked[.]io/|^staff[.]mapetitecoree[.]com/api/mkt/';
export const NO_TRACKERS_SCRIPT = `(function () {
  if (window.__ksNoTrackers) return;
  window.__ksNoTrackers = 1;
  var HOSTS = new RegExp(${JSON.stringify(TRACKER_HOSTS)}, 'i'), PATHS = new RegExp(${JSON.stringify(TRACKER_PATHS)}, 'i');
  function tracker(url) {
    try {
      var u = new URL(String(url && url.url || url), location.href);
      return /^http/.test(u.protocol) && (HOSTS.test(u.hostname) || PATHS.test(u.hostname + u.pathname));
    } catch (e) { return false; }
  }

  // 1. The pixel manager: Shopify's own entries only.
  function own(config) {
    if (config && Array.isArray(config.webPixelsConfigList)) {
      config.webPixelsConfigList = config.webPixelsConfigList.filter(function (p) { return p && /^shopify-/.test(String(p.id)); });
    }
    return config;
  }
  function guard(m) {
    var init = m && m.init;
    if (typeof init !== 'function') return m;
    m.init = function (config) { arguments[0] = own(config); return init.apply(this, arguments); };
    return m;
  }
  // The manager publishes itself once, with defineProperty: guarded on the way in, before anything can start it.
  var define = Object.defineProperty;
  Object.defineProperty = function (target, name, d) {
    if (target === window && name === 'webPixelsManager') {
      try { if (d && d.value) d.value = guard(d.value); } catch (e) {}
      Object.defineProperty = define;
    }
    return define.apply(Object, arguments);
  };

  // 2. Requests and scripts. The caller gets an empty answer or a load error, as with any blocked address.
  var realFetch = window.fetch;
  if (realFetch) window.fetch = function (input) {
    return tracker(input) ? Promise.resolve(new Response(null, { status: 204 })) : realFetch.apply(this, arguments);
  };
  if (navigator.sendBeacon) {
    var beacon = navigator.sendBeacon;
    navigator.sendBeacon = function (url) { return tracker(url) ? true : beacon.apply(navigator, arguments); };
  }
  var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ksDropped = tracker(url);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (!this.__ksDropped) return send.apply(this, arguments);
    var x = this;
    setTimeout(function () { x.dispatchEvent(new Event('error')); x.dispatchEvent(new Event('loadend')); }, 0);
  };
  function failed(el) { setTimeout(function () { el.dispatchEvent(new Event('error')); }, 0); }
  [window.HTMLScriptElement, window.HTMLImageElement, window.HTMLIFrameElement].forEach(function (C) {
    var d = C && Object.getOwnPropertyDescriptor(C.prototype, 'src');
    if (!d || !d.set) return;
    Object.defineProperty(C.prototype, 'src', {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { if (tracker(v)) failed(this); else d.set.call(this, v); },
    });
  });
  var setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (/^src$/i.test(name) && /^(script|img|iframe)$/i.test(this.tagName) && tracker(value)) { failed(this); return; }
    return setAttribute.apply(this, arguments);
  };
})();
`;
/**
 * iPhone only, on every shop page: tells Shopify "no" to marketing, preferences and data sale or sharing for this visitor,
 * with Shopify's own Customer Privacy API. Shopify keeps the choice for the cart, the checkout and the order, so it also
 * covers what NO_TRACKERS_SCRIPT cannot see: sharing from Shopify's servers. Analytics is left as it is (the shop's own
 * visit reports). A "yes" given later in the cookie banner is turned back to "no": the app never tracks.
 * "Pay in Safari" has none of the app's cookies: lib/private-checkout.ts carries the choice there.
 */
export const PRIVACY_CHOICE_SCRIPT = `(function () {
  if (window.__ksPrivacyChoice || !/(^|[.])koolseoul[.]com$/.test(location.hostname)) return;
  window.__ksPrivacyChoice = 1;
  var NO = { marketing: false, preferences: false, sale_of_data: false }, saving = false, tries = 0;
  function save() {
    var api = window.Shopify && window.Shopify.customerPrivacy;
    if (!api || !api.setTrackingConsent || !api.currentVisitorConsent || saving) return;
    var now = api.currentVisitorConsent() || {};
    if (now.marketing === 'no' && now.preferences === 'no' && now.sale_of_data === 'no') return;
    if (tries++ > 4) return;
    saving = true;
    api.setTrackingConsent(NO, function (e) {
      saving = false;
      if (e && e.error) setTimeout(save, 2000);
    });
  }
  document.addEventListener('visitorConsentCollected', function () { setTimeout(save, 0); });
  var waited = 0;
  (function start() {
    var shop = window.Shopify;
    if (shop && shop.loadFeatures) {
      try { shop.loadFeatures([{ name: 'consent-tracking-api', version: '0.1' }], function (e) { if (!e) save(); }); } catch (e) {}
      return;
    }
    // Not on the checkout and account pages: Shopify already has the choice there.
    if ((waited += 100) < 15000) setTimeout(start, 100);
  })();
})();
`;

/**
 * iPhone only, on Shopify's sign-in page: the emailed code only, no "Continue with Google" (nor its "or" line) and no
 * "Continue with Shop". Google refuses to sign people in inside an app, and App Store guideline 4.8 asks for a private
 * alternative next to such buttons. Shop's button (<shop-login>) also watches the email box to open its own window: it is
 * never started, so the form works alone.
 * That page rebuilds <html> and drops what is added to it, so the style is attached to the document itself.
 */
export const EMAIL_SIGN_IN_ONLY_SCRIPT = `(function () {
  if (window.__ksEmailSignIn || !/^account[.]koolseoul[.]com$/.test(location.hostname)) return;
  window.__ksEmailSignIn = 1;
  try {
    var define = customElements.define;
    customElements.define = function (name) {
      if (name !== 'shop-login') return define.apply(customElements, arguments);
    };
  } catch (e) {}
  try {
    var sheet = new CSSStyleSheet();
    sheet.insertRule('shop-login,div:has(>shop-login){display:none!important}');
    sheet.insertRule('a[href*="/authentication/social/"]{display:none!important}');
    sheet.insertRule('#sign-in-options-extra:has(a[href*="/authentication/social/"]){display:none!important}');
    document.adoptedStyleSheets = [].concat(Array.from(document.adoptedStyleSheets || []), sheet);
  } catch (e) {}
})();
`;

/** The same list for frames, asked by the WebView before it loads one. */
export function isTrackerUrl(url: string) {
  const m = /^https?:\/\/([^/?#:]+)[^/?#]*([^?#]*)/i.exec(url);
  return !!m && (new RegExp(TRACKER_HOSTS, 'i').test(m[1]) || new RegExp(TRACKER_PATHS, 'i').test(m[1] + (m[2] || '/')));
}

/**
 * iPhone only, on every store page, before the theme's scripts: the wishlist without an account.
 *
 * The theme already keeps the list on the phone (localStorage "mpcWishlist") and adds it to the account at the first
 * sign-in; only its "sign in first" pop-up stops guests. That pop-up is switched off here (its own "already there"
 * mark), so every heart works at once.
 *
 * One case is not covered by the theme: a guest saves products on a phone where account A was used, then signs in as B.
 * The theme then shows B's list instead of the one on the phone (A's products must not go to B) and the guest's
 * products would be lost with it. So they are noted ("ksGuestWishlist": on the phone, not in A's account) as each page
 * starts, and once B's list has arrived the missing ones are saved with the theme's own heart. The note goes when B's
 * account has them.
 */
export const GUEST_WISHLIST_SCRIPT = `(function () {
  if (window.__ksGuestWl || window.top !== window || location.hostname.replace(/^www[.]/, '') !== 'koolseoul.com') return;
  window.__ksGuestWl = 1;
  window.__mpcWLG = 1;
  var LIST = 'mpcWishlist', NOTE = 'ksGuestWishlist';
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function text(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function write(v) { try { v ? localStorage.setItem(NOTE, JSON.stringify(v)) : localStorage.removeItem(NOTE); } catch (e) {} }
  function handles(a) {
    return (Array.isArray(a) ? a : []).map(function (i) { return i && i.h; }).filter(function (h) { return typeof h === 'string' && h; });
  }
  function note() {
    var n = read(NOTE);
    return n && typeof n.owner === 'string' && Array.isArray(n.items) ? n : null;
  }
  // The list was never on this phone, or iOS cleared the website's storage: the app may have its own copy.
  if (text(LIST) === null && window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'wishlistMissing' }));

  var owner = text('kswl_owner'), base = read('kswl_base'), old = note();
  if (owner && Array.isArray(base)) {
    var extra = handles(read(LIST)).filter(function (h) { return base.indexOf(h) < 0; });
    // Noted for another account and still to be merged: kept, with anything new.
    if (old && old.owner !== owner) old.items.forEach(function (h) { if (extra.indexOf(h) < 0) extra.push(h); });
    write(extra.length ? { owner: old ? old.owner : owner, items: extra.slice(0, 200), tries: old && old.tries || 0 } : null);
  }

  var added = false;
  document.addEventListener('mpcwl:sync', function () {
    var ks = window.MPCWL && window.MPCWL.ks, n = note();
    var id = ks && ks.s ? String(ks.s.cid) : '';
    // Not signed in, the account's list did not arrive, or the theme merges by itself (same account).
    if (!n || !id || text('kswl_owner') !== id || n.owner === id) return;
    var account = read('kswl_base') || [], list = handles(read(LIST));
    if (n.items.every(function (h) { return account.indexOf(h) >= 0; }) || n.tries >= 5) { write(null); return; }
    if (added) return;
    added = true;
    n.tries++;
    write(n);
    n.items.slice().reverse().forEach(function (h) {
      if (list.indexOf(h) >= 0) return; // a heart on it would remove it
      var b = document.createElement('button');
      b.className = 'mpcwl-h';
      b.style.display = 'none';
      b.setAttribute('data-h', h);
      document.body.appendChild(b);
      b.click();
      document.body.removeChild(b);
    });
  });
})();
`;

/** iPhone: opens the site's own "Search by photo" pop-up (its button is in the hidden header), once it is there. */
export const PHOTO_SEARCH_SCRIPT = `(function () {
  var tries = 0;
  (function open() {
    var b = document.querySelectorAll('.ks-sp-acts .ks-sp-b');
    if (b.length) b[b.length - 1].click();
    else if (++tries < 40) setTimeout(open, 250);
  })();
})();
true;`;

/**
 * iPhone only, on every store page: the site's photo search waits for the customer's yes (lib/photo-consent.ts). Its
 * camera button asks the app first ('photoAsk'); PHOTO_ALLOWED_SCRIPT is the app's yes, for this page. A photo sent
 * any other way is stopped too, should the site's button change one day.
 */
export const PHOTO_ASK_SCRIPT = `(function () {
  if (window.__ksPhotoAsk) return;
  window.__ksPhotoAsk = 1;
  var ok = false, button = null;
  function ask() { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'photoAsk' })); }
  window.__ksPhotoOk = function () {
    ok = true;
    var b = button;
    button = null;
    if (b) b.click();
  };
  document.addEventListener('click', function (e) {
    var b = !ok && e.target && e.target.closest && e.target.closest('.ks-sp-acts .ks-sp-b:last-child');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    button = b;
    ask();
  }, true);
  var realFetch = window.fetch;
  if (realFetch) window.fetch = function (input) {
    if (!ok && /[/]api[/]visual-search/.test(String(input && input.url || input))) { ask(); return Promise.reject(new Error('photo search not allowed yet')); }
    return realFetch.apply(this, arguments);
  };
})();
`;
export const PHOTO_ALLOWED_SCRIPT = `window.__ksPhotoOk && window.__ksPhotoOk(); true;`;

/**
 * Messages the page script below sends to the app (window.ReactNativeWebView.postMessage).
 * Kept next to the script that sends them; parsePageMessage() checks each one's shape.
 */
export type PageMessage =
  /** The script runs in this page (the app stops re-sending it). */
  | { type: 'ready' }
  /** Store page: whether the customer is signed in. */
  | { type: 'customer'; signedIn: boolean }
  /** Store page: what is in the cart (item count + a signature of its contents). */
  | { type: 'cart'; count: number; sig: string; token?: string; total?: number; image?: string | null }
  /** The website's wishlist (product handles, kept by the theme in localStorage "mpcWishlist"). */
  | { type: 'wishlist'; handles: string[] }
  /** iPhone: the website's storage has no wishlist at all (new, or cleared by iOS). */
  | { type: 'wishlistMissing' }
  /** iPhone: the customer tapped the site's photo search (PHOTO_ASK_SCRIPT). */
  | { type: 'photoAsk' }
  /** iPhone, answer to bagScript(): the variants that went into the bag. */
  | { type: 'bag'; token: number; added: number[] }
  /** Signed customer identity from the theme (snippet ks-app-customer-link), for order alerts. */
  | { type: 'customerLink'; customerId: string | null; ts?: number; sig?: string }
  /** Answer to Android Back: whether the page closed a pop-up itself. */
  | { type: 'back'; token: number; handled: boolean }
  /** 'shown': the page drew its first content. 'timings': it finished loading. Times in ms (for testing). */
  | { type: 'shown' | 'timings'; ttfb: number; fcp: number; dcl: number; load: number };

export function parsePageMessage(data: string): PageMessage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data);
  } catch {
    return null; // not one of ours
  }
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'ready':
      return { type: 'ready' };
    case 'customer':
      return typeof m.signedIn === 'boolean' ? { type: 'customer', signedIn: m.signedIn } : null;
    case 'cart':
      if (typeof m.count !== 'number' || typeof m.sig !== 'string') return null;
      return {
        type: 'cart',
        count: m.count,
        sig: m.sig,
        token: typeof m.token === 'string' && /^[A-Za-z0-9_-]{16,255}$/.test(m.token) ? m.token : undefined,
        total: typeof m.total === 'number' && m.total >= 0 ? Math.round(m.total) : undefined,
        image: typeof m.image === 'string' && /^https:\/\//.test(m.image) ? m.image.slice(0, 1000) : null,
      };
    case 'customerLink':
      if (m.customerId == null) return { type: 'customerLink', customerId: null };
      return /^\d{1,20}$/.test(String(m.customerId)) && typeof m.ts === 'number' && typeof m.sig === 'string' && /^[0-9a-f]{64}$/.test(m.sig)
        ? { type: 'customerLink', customerId: String(m.customerId), ts: m.ts, sig: m.sig }
        : null;
    case 'wishlist':
      return Array.isArray(m.handles) ? { type: 'wishlist', handles: m.handles.filter((h: unknown): h is string => typeof h === 'string').slice(0, 500) } : null;
    case 'wishlistMissing':
      return { type: 'wishlistMissing' };
    case 'photoAsk':
      return { type: 'photoAsk' };
    case 'bag':
      return typeof m.token === 'number' && Array.isArray(m.added) ? { type: 'bag', token: m.token, added: m.added.filter((v): v is number => typeof v === 'number') } : null;
    case 'back':
      return typeof m.token === 'number' ? { type: 'back', token: m.token, handled: m.handled === true } : null;
    case 'shown':
    case 'timings': {
      const n = (v: unknown) => (typeof v === 'number' ? v : 0);
      return { type: m.type, ttfb: n(m.ttfb), fcp: n(m.fcp), dcl: n(m.dcl), load: n(m.load) };
    }
    default:
      return null;
  }
}

/** Asks the page to close its open pop-up; it answers with a 'back' message carrying the same token. */
export function backScript(token: number) {
  return `window.__ksBack ? window.__ksBack(${token}) : window.ReactNativeWebView.postMessage(JSON.stringify({type:'back',token:${token},handled:false})); true;`;
}

/**
 * iPhone: puts one of each variant in the bag, from a store page (it has the shop's cart cookie). Shopify refuses the
 * whole request when one variant cannot be added (just sold out): then each is tried alone. The page reports the new
 * cart by itself (APP_MODE_SCRIPT).
 */
export function bagScript(token: number, variants: number[]) {
  return `(function () {
  var ids = ${JSON.stringify(variants)}, added = [];
  function add(list) {
    return fetch('/cart/add.js', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: list.map(function (id) { return { id: id, quantity: 1 }; }) }) })
      .then(function (r) { if (r.ok) added = added.concat(list); return r.status; });
  }
  function done() { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bag', token: ${token}, added: added })); }
  add(ids).then(function (status) {
    if (status !== 422 || ids.length < 2) return;
    return ids.reduce(function (p, id) { return p.then(function () { return add([id]); }); }, Promise.resolve());
  }).then(done, done);
})(); true;`;
}

// Safe to run many times: Android may inject it before <head> exists, or into the previous page.
export const APP_MODE_SCRIPT = `
(function () {
  window.KS_APP = true;
  document.documentElement.classList.add('ks-app');
  var css = ${JSON.stringify(APP_MODE_CSS)};
  function addStyle() {
    if (!css || document.getElementById('ks-app-style') || !document.head) return;
    var s = document.createElement('style');
    s.id = 'ks-app-style';
    s.textContent = css;
    document.head.appendChild(s);
  }
  addStyle();
  // No speech recognition in the app (no microphone access): the site then shows no voice-search button
  // instead of one that only says "Microphone blocked".
  ['SpeechRecognition', 'webkitSpeechRecognition'].forEach(function (k) {
    if (!window[k]) return;
    try { delete window[k]; } catch (e) {}
    if (window[k]) try { Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch (e) {}
  });
  if (window.__ksAppMode) return;
  window.__ksAppMode = true;
  document.addEventListener('DOMContentLoaded', addStyle);
  window.addEventListener('load', addStyle);
  function post(msg) {
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  post({ type: 'ready' });
  // Android Back: close the page's open pop-up (search by photo, wishlist sign-in…) instead of leaving the page.
  // Answers {type:'back', handled} so the app knows whether to go back itself.
  window.__ksBack = function (token) {
    // On screen and on top (side drawers wait off-screen, already "open" in the page).
    function shown(e) {
      var r = e.getBoundingClientRect(), s = getComputedStyle(e);
      if (!(r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0')) return false;
      var x1 = Math.max(r.left, 0), x2 = Math.min(r.right, innerWidth), y1 = Math.max(r.top, 0), y2 = Math.min(r.bottom, innerHeight);
      if (x2 - x1 < 20 || y2 - y1 < 20) return false;
      var top = document.elementFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
      return !!top && (e === top || e.contains(top));
    }
    var list = document.querySelectorAll('[aria-modal="true"], dialog[open]'), open = null;
    for (var i = list.length - 1; i >= 0 && !open; i--) {
      var d = list[i];
      // Cookie banners stay: closing one could count as an answer.
      if (!d.__ksBackTried && d.getAttribute('aria-hidden') !== 'true' && shown(d) && !/cookie|consent|pandectes/i.test((d.id || '') + ' ' + (d.getAttribute('class') || ''))) open = d;
    }
    if (open) {
      // Tried once: if it is still open next time, Back goes back a page instead (never stuck).
      open.__ksBackTried = true;
      var x = open.querySelector('.ks-sp-x, [data-gx], [data-close], [aria-label="Close"], [aria-label="close"], [aria-label="閉じる"], [data-dismiss], .close');
      if (x) x.click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    post({ type: 'back', token: token, handled: !!open });
  };
  // Store pages: tell the app whether the customer is signed in (the Account tab uses it).
  function reportCustomer() {
    if (!window.__st) return;
    var page = window.ShopifyAnalytics && window.ShopifyAnalytics.meta && window.ShopifyAnalytics.meta.page;
    post({ type: 'customer', signedIn: !!(window.__st.cid || (page && page.customerId)) });
  }
  // Store pages: tell the app what is in the cart (for the cart reminder notification), after each load
  // and each cart change the page makes (add, change, update, clear).
  var cartTimer = 0;
  function reportCart() {
    if (!window.__st || !window.fetch) return;
    clearTimeout(cartTimer);
    cartTimer = setTimeout(function () {
      fetch('/cart.js', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (c) {
          var sig = (c.token || '') + '|' + (c.items || []).map(function (i) { return i.key + 'x' + i.quantity; }).join(',');
          var first = (c.items || [])[0];
          var img = first && (first.featured_image && first.featured_image.url || first.image) || null;
          if (img && img.indexOf('//') === 0) img = 'https:' + img;
          post({ type: 'cart', count: c.item_count || 0, sig: sig, token: String(c.token || '').split('?')[0],
            total: c.total_price || 0, image: img });
        })
        .catch(function () {});
    }, 400);
  }
  function isCartChange(url) {
    return /\\/cart\\/(add|change|update|clear)(\\.js)?(\\?|$)/.test(String(url || ''));
  }
  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input) {
      var p = origFetch.apply(this, arguments);
      if (isCartChange(input && input.url ? input.url : input)) p.then(reportCart, reportCart);
      return p;
    };
  }
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (isCartChange(url)) this.addEventListener('loadend', reportCart);
    return origOpen.apply(this, arguments);
  };
  // Store pages: tell the app what is in the wishlist (for back-in-stock and price-drop alerts), after each
  // load and each change the page makes. The theme keeps it in localStorage "mpcWishlist": [{h: handle}, …].
  var WL = 'mpcWishlist', wlTimer = 0;
  function reportWishlist() {
    clearTimeout(wlTimer);
    wlTimer = setTimeout(function () {
      try {
        var a = JSON.parse(localStorage.getItem(WL) || '[]');
        if (!Array.isArray(a)) return;
        post({ type: 'wishlist', handles: a.map(function (i) { return i && i.h; }).filter(function (h) { return typeof h === 'string'; }) });
      } catch (e) {}
    }, 300);
  }
  try {
    var origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      var r = origSet.apply(this, arguments);
      if (k === WL && this === window.localStorage) reportWishlist();
      return r;
    };
  } catch (e) {}
  // This script can arrive after the page's "load" event on Android.
  if (document.readyState === 'complete') { reportCustomer(); reportCart(); reportWishlist(); }
  else window.addEventListener('load', function () { reportCustomer(); reportCart(); reportWishlist(); });
  // The page has drawn its first content (or finished reading its HTML): the app takes its loading
  // placeholder away now, while images and the remaining scripts keep loading underneath, like in a browser.
  // Also tells the timings (ms from the tap), for testing.
  var shownSent = false;
  function timings() {
    var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    var fcp = performance.getEntriesByName ? performance.getEntriesByName('first-contentful-paint')[0] : null;
    return {
      ttfb: nav ? Math.round(nav.responseStart) : 0,
      fcp: fcp ? Math.round(fcp.startTime) : 0,
      dcl: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
      load: nav ? Math.round(nav.loadEventEnd) : 0,
    };
  }
  function shown() {
    if (shownSent) return;
    shownSent = true;
    var t = timings();
    t.type = 'shown';
    post(t);
  }
  try {
    if (performance.getEntriesByName('first-contentful-paint').length) shown();
    else if (window.PerformanceObserver) new PerformanceObserver(function (list) {
      if (list.getEntriesByName('first-contentful-paint').length) shown();
    }).observe({ type: 'paint', buffered: true });
  } catch (e) {}
  if (document.readyState !== 'loading') shown();
  else document.addEventListener('DOMContentLoaded', shown);
  window.addEventListener('load', function () {
    setTimeout(function () { var t = timings(); t.type = 'timings'; post(t); }, 0);
  });
  // Sign-in page: "Continue with Google" cannot work inside an app (Google refuses app WebViews).
  // Hide it; "Continue with Shop" and the email code still work.
  // (Backslashes doubled: this script is a template string, which drops single ones.)
  if (/^account\\./.test(location.hostname) && /\\/authentication(\\/|$)/.test(location.pathname)) {
    var hideGoogle = function () {
      var els = document.querySelectorAll('button, a, [role="button"]');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.style.display !== 'none' && /google/i.test(el.textContent || el.getAttribute('aria-label') || '')) el.style.display = 'none';
      }
    };
    hideGoogle();
    new MutationObserver(hideGoogle).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
true;
`;
