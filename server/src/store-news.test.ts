import assert from 'node:assert/strict';
import test from 'node:test';

import { decide } from './ground-rules';
import { storeNewsMessage } from './messages';
import { parseAnnouncements, parseAtom, productChange } from './store-news';

const now = new Date().toISOString();
const old = '2025-01-01T00:00:00Z';

test('website news: new only when just published and for sale; first sight never a sale or restock', () => {
  const after = { available: true, onSale: true, bestSeller: true, publishedAt: now };
  assert.deepEqual(productChange(null, after), { newArrival: true, sale: false, restock: false });
  assert.deepEqual(productChange(null, { ...after, publishedAt: old }), { newArrival: false, sale: false, restock: false });
  assert.deepEqual(productChange(null, { ...after, available: false }), { newArrival: false, sale: false, restock: false });
  assert.deepEqual(productChange(null, { ...after, publishedAt: null }), { newArrival: false, sale: false, restock: false });
});

test('website news: marked down, and best sellers back in stock', () => {
  const before = { available: false, onSale: false };
  const after = { available: true, onSale: true, bestSeller: true, publishedAt: old };
  assert.deepEqual(productChange(before, after), { newArrival: false, sale: true, restock: true });
  // Not a best seller: no restock news (its wishlist alert still goes).
  assert.equal(productChange(before, { ...after, bestSeller: false }).restock, false);
  // Already on sale / already available: nothing new.
  assert.deepEqual(productChange({ available: true, onSale: true }, after), { newArrival: false, sale: false, restock: false });
});

test('website news messages: one item or a batch, each language', () => {
  const one = storeNewsMessage('store_sale', [{ title: 'Madeca Cream', price: 1790, oldPrice: 2400 }], 'en');
  assert.equal(one.title, 'On sale now');
  assert.equal(one.body, 'Madeca Cream: $24 → $17.90. While stocks last.');
  const ja = storeNewsMessage('store_sale', [{ title: 'マデカクリーム', price: 1790, oldPrice: 2400 }], 'ja');
  assert.equal(ja.body, 'マデカクリーム：$24 → $17.90。在庫がなくなり次第終了です。');
  assert.equal(storeNewsMessage('store_sale', [{ title: 'Madeca Cream' }], 'en').body, 'Madeca Cream is on sale. While stocks last.');
  const batch = storeNewsMessage('new_arrival', [{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }], 'en');
  assert.deepEqual(batch, { title: '4 new arrivals', body: 'A, B and 2 more just arrived.' });
  assert.equal(storeNewsMessage('new_arrival', [{ title: 'A' }, { title: 'B' }], 'ja').body, 'A、Bが入荷しました。');
  assert.deepEqual(storeNewsMessage('new_arrival', [{ title: 'A' }, { title: 'B' }, { title: 'C' }], 'ja'), { title: '新商品3点が入荷しました', body: 'A、Bほか1点が入荷しました。' });
  assert.deepEqual(storeNewsMessage('store_article', [{ title: 'Rejuran' }], 'ja'), { title: 'ブログを更新しました', body: 'Rejuran' });
});

test('website news: every update goes outside the caps; the switch puts it back under them', () => {
  const at = new Date();
  const news = [1, 2, 3].map((id) => ({ id, kind: 'new_arrival' as const, createdAt: at }));
  const full = { commercialToday: 2, promotionsThisWeek: 1 };
  // Outside the commercial caps (full here), under their own 2 a day.
  assert.deepEqual(decide(news, full, at, true).map((d) => d.action), ['send', 'send', 'defer']);
  assert.deepEqual(decide(news, full, at, false).map((d) => d.action), ['skip', 'skip', 'skip']);
});

test('website news at every update: 2 a day at most, the rest waits for the morning', () => {
  const at = new Date();
  const news = [1, 2, 3].map((id) => ({ id, kind: 'store_sale' as const, createdAt: at }));
  assert.deepEqual(decide(news, { commercialToday: 0, promotionsThisWeek: 0 }, at, true).map((d) => d.action), ['send', 'send', 'defer']);
  assert.deepEqual(decide(news, { commercialToday: 0, promotionsThisWeek: 0, newsToday: 2 }, at, true).map((d) => d.action), ['defer', 'defer', 'defer']);
});

test('blog feed: posts with their path without the language, titles decoded', () => {
  const xml = `<feed><entry><id>x</id><published>2026-11-17T16:01:11+09:00</published>
    <link rel="alternate" type="text/html" href="https://koolseoul.com/ja/blogs/news/rejuran"/>
    <title>REJURAN &amp; PDRN: what&#39;s new</title></entry></feed>`;
  assert.deepEqual(parseAtom(xml), [{ path: '/blogs/news/rejuran', title: "REJURAN & PDRN: what's new", publishedAt: '2026-11-17T16:01:11+09:00' }]);
});

test('announcement bar: offers with their page, not other messages', () => {
  const html = `<div>x</div><section id="shopify-section-announcement-bar" class="shopify-section"><style>a{}</style>
<a class="bft" id="bft" href="/collections/black-friday" aria-label="Black Friday: 20% off everything with code BLACKFRIDAY">
  <span class="l"><em>Black Friday</em> is here</span><span class="bft-t"><b>00</b><i>d</i></span></a>
<a href="/ja/pages/shipping">Free shipping on orders over $50</a>
<script>var s = '<a href="/x">-50 %</a>';</script></section><a href="/collections/sale">Sale -30%</a>`;
  assert.deepEqual(parseAnnouncements(html), [
    { path: '/collections/black-friday', text: 'Black Friday: 20% off everything with code BLACKFRIDAY' },
  ]);
  assert.deepEqual(parseAnnouncements('<section id="shopify-section-announcement-bar"><a href="/ja/collections/sale"><span>全品20%オフ セール開催中</span></a></section>'), [
    { path: '/collections/sale', text: '全品20%オフ セール開催中' },
  ]);
  assert.deepEqual(parseAnnouncements('<html>no bar</html>'), []);
  const bar = (text: string) => `<section id="shopify-section-announcement-bar"><a href="/pages/x">${text}</a></section>`;
  assert.deepEqual(parseAnnouncements(bar('Zip code required for delivery')), []);
  assert.deepEqual(parseAnnouncements(bar('送料無料：$50以上のご注文')), []);
  assert.deepEqual(parseAnnouncements(bar('Use code WELCOME10 at checkout')), [
    { path: '/pages/x', text: 'Use code WELCOME10 at checkout' },
  ]);
  assert.deepEqual(parseAnnouncements(bar('クーポンコード：WELCOME10')), [{ path: '/pages/x', text: 'クーポンコード：WELCOME10' }]);
});

test('announcement bar offer: the website words as the text', () => {
  const m = storeNewsMessage('store_event', [{ title: 'Black Friday: 20% off everything with code BLACKFRIDAY' }], 'en');
  assert.equal(m.title, 'Offer on now at Kool Seoul');
  assert.equal(m.body, 'Black Friday: 20% off everything with code BLACKFRIDAY');
  assert.equal(storeNewsMessage('store_event', [{ title: '全品20%オフ' }], 'ja').title, 'Kool Seoulでキャンペーン開催中');
});
