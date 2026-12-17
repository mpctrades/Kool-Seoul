import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isEurope, reminderLeadDays } from './delivery';
import { isBestSeller, preorderEnd, titleIn } from './kpop';
import {
  brandPromotionMessage,
  cartReminderMessage,
  concertAnnouncedMessage,
  concertReminderMessage,
  groupedRestockMessage,
  groupRestockMessage,
  kpopNewItemsMessage,
  messageFor,
  orderMessage,
  price,
  wishlistReminderMessage,
} from './messages';
import { allows, DEFAULT_PREFS, isValidTimezone, prefsOf } from './preferences';
import { alertsFor, dropPercent, restockFirstWave, type TrackedItem } from './rules';


test('messages in each language', () => {
  const drop = { kind: 'price_drop', percent: 20, oldPrice: 3050 } as const;
  assert.equal(messageFor(drop, 'Mask', 2600, 'en').body, 'Mask goes from $30.50 to $26.');
  assert.equal(messageFor(drop, 'マスク', 2600, 'ja').body, 'マスクが$30.50から$26になりました。');
  assert.equal(messageFor({ kind: 'back_in_stock' }, 'マスク', 0, 'ja').title, '再入荷しました！');
  assert.equal(messageFor({ kind: 'back_in_stock' }, 'Mask', 0, 'en').title, "It's back!");
});

test('prices written like on the shop: dollars, no decimals when whole', () => {
  assert.equal(price(2600), '$26');
  assert.equal(price(100), '$1');
  assert.equal(price(3050), '$30.50');
  assert.equal(price(1999), '$19.99');
  assert.equal(price(5), '$0.05');
  assert.equal(price(120000), '$1,200');
});

test('alert settings: defaults, promotions off, stored choices win', () => {
  assert.equal(allows({}, 'back_in_stock'), true);
  assert.equal(allows({}, 'promotion'), false);
  assert.equal(allows({}, 'almost_sold_out'), false);
  assert.equal(allows({ priceDrop: false }, 'price_drop'), false);
  assert.equal(allows({ promotions: true }, 'promotion'), true);
  assert.deepEqual(prefsOf({ promotions: 'yes' } as never), DEFAULT_PREFS); // not a boolean: ignored
  assert.equal(isValidTimezone('Europe/Paris'), true);
  assert.equal(isValidTimezone("Paris'; DROP TABLE"), false);
});

test('cart reminder: one product, several, each language', () => {
  assert.equal(cartReminderMessage('Mask', 1, 'en').body, 'Mask is waiting in your cart.');
  assert.equal(cartReminderMessage('Mask', 3, 'en').body, 'Mask and 2 more items are waiting in your cart.');
  assert.equal(cartReminderMessage('マスク', 1, 'ja').body, 'カートにマスクが入っています。');
  assert.equal(cartReminderMessage('マスク', 3, 'ja').body, 'カートにマスクほか2点が入っています。');
  assert.equal(cartReminderMessage('Mask', 2, 'ja').title, 'お買い忘れはありませんか？');
});

test('K-pop messages match the brief', () => {
  assert.deepEqual(concertReminderMessage('ATEEZ', 'Berlin', 30, 'en'), { title: '30 days until ATEEZ in Berlin', body: 'Order now to get your lightstick in time.' });
  assert.equal(concertAnnouncedMessage('STRAY KIDS', 'Paris', '14 November', 'en').title, 'STRAY KIDS in Paris on 14 November');
  assert.equal(kpopNewItemsMessage('ATEEZ', 3, true, 'en').body, '3 products have just arrived, including the official lightstick.');
  assert.equal(groupRestockMessage('SEVENTEEN lightstick', 'en').title, 'SEVENTEEN lightstick is back');
  assert.equal(groupedRestockMessage(3, 'en').body, '3 products from your wishlist are back.');
  assert.equal(groupedRestockMessage(3, 'ja').body, 'お気に入りの商品3点が再入荷しました。');
  assert.equal(kpopNewItemsMessage('ATEEZ', 3, true, 'ja').body, '新商品3点が入荷しました（公式ペンライトを含む）。');
});

test('order messages in both languages', () => {
  assert.equal(orderMessage('confirmed', '#1001', 'en').title, 'Order #1001 confirmed');
  assert.equal(orderMessage('confirmed', '#1001', 'ja').title, 'ご注文#1001を承りました');
  assert.equal(orderMessage('shipped', '#1001', 'ja').body, 'ご注文#1001を発送しました。タップして配送状況をご確認ください。');
});

test('concert reminder lead time follows delivery time; Europe only; tags', () => {
  assert.equal(reminderLeadDays('FR'), 15);
  assert.equal(reminderLeadDays('KH'), 30);
  assert.equal(reminderLeadDays(null), 30);
  assert.equal(isEurope('France'), true);
  assert.equal(isEurope('de'), true);
  assert.equal(isEurope('Japan'), false);
  assert.equal(preorderEnd(['preorder', 'preorder-end:2026-11-05']), '2026-11-05');
  assert.equal(preorderEnd(['preorder-end:soon']), null);
  assert.equal(isBestSeller({ tags: [], title: 'SEVENTEEN Official Light Stick' }), true);
  assert.equal(isBestSeller({ tags: ['best-seller'], title: 'Album' }), true);
  assert.equal(isBestSeller({ tags: [], title: 'Album' }), false);
});

const item: TrackedItem = { priceAdded: 2000, lastPrice: 2000, lastAvailable: false, alertBackInStock: true, alertPriceDrop: true };
const kinds = (r: { alerts: { kind: string }[] }) => r.alerts.map((a) => a.kind);

test('back in stock: once, only when the alert is on', () => {
  assert.deepEqual(kinds(alertsFor(item, { price: 2000, available: true })), ['back_in_stock']);
  assert.deepEqual(kinds(alertsFor({ ...item, lastAvailable: true }, { price: 2000, available: true })), []);
  assert.deepEqual(kinds(alertsFor({ ...item, alertBackInStock: false }, { price: 2000, available: true })), []);
  assert.deepEqual(kinds(alertsFor(item, { price: 2000, available: false })), []);
});

test('pre-order arrived replaces back in stock (no duplicate)', () => {
  const preorder = { ...item, lastPreorder: true };
  assert.deepEqual(kinds(alertsFor(preorder, { price: 2000, available: true, preorder: false })), ['preorder_arrived']);
  assert.deepEqual(kinds(alertsFor(preorder, { price: 2000, available: true, preorder: true })), ['back_in_stock']); // still a pre-order
  assert.equal(alertsFor(preorder, { price: 2000, available: true, preorder: false }).next.lastPreorder, false);
});

test('price drop: from 5% below the price when added, once per drop, not for every cent', () => {
  const inStock = { ...item, lastAvailable: true };
  assert.deepEqual(kinds(alertsFor(inStock, { price: 1920, available: true })), []); // −4%
  const first = alertsFor(inStock, { price: 1900, available: true });
  assert.deepEqual(first.alerts, [{ kind: 'price_drop', percent: 5, oldPrice: 2000 }]);
  const told = { ...inStock, lastNotifiedPrice: first.next.lastNotifiedPrice };
  assert.deepEqual(kinds(alertsFor(told, { price: 1890, available: true })), []); // 10 cents less: not a new drop
  assert.deepEqual(kinds(alertsFor(told, { price: 1950, available: true })), []); // a bit higher: still the same drop, nothing
  assert.deepEqual(kinds(alertsFor(told, { price: 1700, available: true })), ['price_drop']); // a further 5%+
  const over = alertsFor(told, { price: 2000, available: true }); // promotion over
  assert.equal(over.next.lastNotifiedPrice, null);
  assert.deepEqual(kinds(alertsFor({ ...told, lastNotifiedPrice: null }, { price: 1900, available: true })), ['price_drop']); // a new drop later
  assert.deepEqual(kinds(alertsFor({ ...inStock, alertPriceDrop: false }, { price: 1500, available: true })), []);
  assert.deepEqual(kinds(alertsFor(inStock, { price: 1500, available: false })), []); // sold out: no drop alert
  assert.equal(dropPercent(2000, 2500), 0);
});

test('target price: told once under the target, again after it went back above', () => {
  const t = { ...item, lastAvailable: true, targetPrice: 1800 };
  assert.deepEqual(kinds(alertsFor(t, { price: 1850, available: true })), ['price_drop']); // −7.5%, above the target
  const hit = alertsFor(t, { price: 1790, available: true });
  assert.deepEqual(hit.alerts, [{ kind: 'target_price', target: 1800 }]); // target wins over the plain drop
  assert.deepEqual(kinds(alertsFor({ ...t, targetNotified: true, lastNotifiedPrice: 1790 }, { price: 1780, available: true })), []);
  assert.equal(alertsFor({ ...t, targetNotified: true }, { price: 1900, available: true }).next.targetNotified, false);
});

test('almost sold out: only tracked stock, once at 3 or fewer, again after a restock', () => {
  const inStock = { ...item, lastAvailable: true };
  assert.deepEqual(kinds(alertsFor(inStock, { price: 2000, available: true })), []); // stock not tracked
  assert.deepEqual(alertsFor(inStock, { price: 2000, available: true, stockLeft: 3 }).alerts, [{ kind: 'almost_sold_out', left: 3 }]);
  assert.deepEqual(kinds(alertsFor({ ...inStock, lowStockNotified: true }, { price: 2000, available: true, stockLeft: 2 })), []);
  assert.equal(alertsFor({ ...inStock, lowStockNotified: true }, { price: 2000, available: true, stockLeft: 10 }).next.lowStockNotified, false);
  assert.deepEqual(kinds(alertsFor(inStock, { price: 2000, available: false, stockLeft: 0 })), []);
});

test('new shade: only new variants, at most once a month, first event just records', () => {
  const inStock = { ...item, lastAvailable: true };
  const first = alertsFor(inStock, { price: 2000, available: true, variantIds: [1, 2] });
  assert.deepEqual(kinds(first), []);
  assert.deepEqual(first.next.knownVariantIds, [1, 2]);
  const known = { ...inStock, knownVariantIds: [1, 2] };
  assert.deepEqual(alertsFor(known, { price: 2000, available: true, variantIds: [1, 2, 3, 4, 5] }).alerts, [{ kind: 'new_variant', count: 3 }]);
  const recently = { ...known, lastNewVariantAt: new Date(Date.now() - 10 * 86400_000) };
  assert.deepEqual(kinds(alertsFor(recently, { price: 2000, available: true, variantIds: [1, 2, 3] })), []);
});

test('brand promotion starts when the product goes on sale', () => {
  assert.equal(alertsFor(item, { price: 2000, available: true, onSale: true }).next.wentOnSale, true);
  assert.equal(alertsFor({ ...item, lastOnSale: true }, { price: 2000, available: true, onSale: true }).next.wentOnSale, false);
});

test('small restock: longest-waiting first', () => {
  assert.equal(restockFirstWave(50, 3), 6);
  assert.equal(restockFirstWave(4, 3), 4);
  assert.equal(restockFirstWave(50, null), 50); // stock unknown: everyone
  assert.equal(restockFirstWave(50, 0), 1);
});

test('new alert messages', () => {
  assert.deepEqual(messageFor({ kind: 'almost_sold_out', left: 3 }, 'STRAY KIDS lightstick', 0, 'en'), { title: 'Only 3 left', body: 'STRAY KIDS lightstick in your wishlist is going fast.' });
  assert.equal(messageFor({ kind: 'preorder_arrived' }, 'Album', 0, 'en').title, 'It has arrived in Seoul');
  assert.equal(messageFor({ kind: 'new_variant', count: 3 }, 'Lipstick', 0, 'en').body, 'Lipstick now comes in 3 new versions.');
  assert.equal(messageFor({ kind: 'target_price', target: 2500 }, 'Mask', 2490, 'en').title, 'Under $25!');
  assert.equal(messageFor({ kind: 'target_price', target: 2500 }, 'マスク', 2490, 'ja').body, 'マスクが$24.90になり、ご希望の価格を下回りました。');
  assert.equal(brandPromotionMessage('LANEIGE', 2, 'en').body, '2 products in your wishlist are included.');
  assert.equal(wishlistReminderMessage(4, 'en').body, '4 products in your wishlist are available right now.');
});

test('K-pop product names follow the customer language, English when not translated', () => {
  const p = { title: 'minini Silent Wireless Mouse — BT21', titles: { ja: 'minini 静音ワイヤレスマウス — BT21' } };
  assert.equal(titleIn(p, 'ja'), 'minini 静音ワイヤレスマウス — BT21');
  assert.equal(titleIn(p, 'en'), p.title);
  assert.equal(titleIn({ ...p, titles: { ja: '' } }, 'ja'), p.title);
  assert.equal(titleIn({ title: 'X', titles: null }, 'ja'), 'X');
});
