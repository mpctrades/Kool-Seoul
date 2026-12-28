import type { Alert } from './rules';
import type { Language } from './shopify';

const usd = (fractionDigits: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits });

/**
 * Written exactly like on the shop, in both languages: "$26", "$1", "$30.50", "$1,200"
 * (no decimals when the price is whole). Prices are in cents.
 */
export function price(cents: number) {
  const whole = cents % 100 === 0;
  return `$${usd(whole ? 0 : 2).format(cents / 100)}`;
}

/**
 * Push text in the device language; product is the title in that language.
 * Short and personal: the title fits the lock screen, the body says why it matters to them.
 * Japanese: polite です/ます, like the shop speaks to its customers.
 */
export function messageFor(alert: Alert, product: string, newPrice: number, language: Language) {
  switch (alert.kind) {
    case 'back_in_stock':
      return {
        en: { title: "It's back!", body: `${product} from your wishlist is in stock again. Restocks go fast.` },
        ja: { title: '再入荷しました！', body: `お気に入りの${product}が再入荷しました。人気商品のため、お早めにどうぞ。` },
      }[language];
    case 'preorder_arrived':
      return {
        en: { title: 'It has arrived in Seoul', body: `${product}, the one you were waiting for, is now available.` },
        ja: { title: 'ソウルに入荷しました', body: `お待たせしました。${product}をご購入いただけるようになりました。` },
      }[language];
    case 'price_drop': {
      const from = price(alert.oldPrice);
      const to = price(newPrice);
      return {
        en: { title: 'Price drop on your wishlist', body: `${product} goes from ${from} to ${to}.` },
        ja: { title: 'お気に入り商品が値下がりしました', body: `${product}が${from}から${to}になりました。` },
      }[language];
    }
    case 'target_price': {
      const target = price(alert.target);
      const to = price(newPrice);
      return {
        en: { title: `Under ${target}!`, body: `${product} is now ${to}, below the price you were waiting for.` },
        ja: { title: `${target}以下になりました！`, body: `${product}が${to}になり、ご希望の価格を下回りました。` },
      }[language];
    }
    case 'almost_sold_out':
      return {
        en: { title: `Only ${alert.left} left`, body: `${product} in your wishlist is going fast.` },
        ja: { title: `残り${alert.left}点です`, body: `お気に入りの${product}は残りわずかです。` },
      }[language];
    case 'new_variant': {
      const n = alert.count;
      return {
        en: { title: n > 1 ? 'New shades available' : 'New shade available', body: `${product} now comes in ${n} new version${n > 1 ? 's' : ''}.` },
        ja: { title: '新しいカラーが登場しました', body: `${product}に新しいバリエーションが${n}種類追加されました。` },
      }[language];
    }
  }
}

/** Brand promotion: grouped per brand, "Deals" family. */
export function brandPromotionMessage(brand: string, count: number, language: Language) {
  return {
    en: { title: `${brand} on promotion this week`, body: count > 1 ? `${count} products in your wishlist are included.` : 'A product in your wishlist is included.' },
    ja: { title: `${brand}が今週セール中です`, body: count > 1 ? `お気に入りの商品${count}点が対象です。` : 'お気に入りの商品が対象です。' },
  }[language];
}

/** Gentle reminder: once a month at most, one grouped message. */
export function wishlistReminderMessage(count: number, language: Language) {
  return {
    en: { title: 'Still want it?', body: count > 1 ? `${count} products in your wishlist are available right now.` : 'A product in your wishlist is available right now.' },
    ja: { title: 'まだ気になっていますか？', body: count > 1 ? `お気に入りの商品${count}点が、現在ご購入いただけます。` : 'お気に入りの商品が、現在ご購入いただけます。' },
  }[language];
}

/** Cart reminder, sent once 24 h after the cart last changed. Gentle: no pressure, no discount. */
export function cartReminderMessage(firstTitle: string, count: number, language: Language) {
  const others = count - 1;
  return {
    en: {
      title: 'Still thinking about it?',
      body: others > 0
        ? `${firstTitle} and ${others} more item${others > 1 ? 's' : ''} are waiting in your cart.`
        : `${firstTitle} is waiting in your cart.`,
    },
    ja: {
      title: 'お買い忘れはありませんか？',
      body: others > 0
        ? `カートに${firstTitle}ほか${others}点が入っています。`
        : `カートに${firstTitle}が入っています。`,
    },
  }[language];
}

/** One new K-pop product from a followed group. First-press gifts come with albums, not with merch. */
export function kpopProductMessage(group: string, product: string, preorder: boolean, language: Language, merch = false) {
  if (preorder) {
    return {
      en: { title: `${group}: pre-order open`, body: `${product} is available to pre-order${merch ? '' : ', with first-press gifts'}.` },
      ja: { title: `${group}：予約受付中`, body: `${product}の予約を受け付けています。${merch ? '' : '初回特典付きです。'}` },
    }[language];
  }
  return {
    en: { title: `New from ${group}`, body: `${product} has just arrived.` },
    ja: { title: `${group}の新商品`, body: `${product}が入荷しました。` },
  }[language];
}

/** Several products from a followed group at once; the official lightstick is named when it is one of them. */
export function kpopNewItemsMessage(group: string, count: number, withLightstick: boolean, language: Language) {
  return {
    en: { title: `New from ${group}`, body: `${count} products have just arrived${withLightstick ? ', including the official lightstick' : ''}.` },
    ja: { title: `${group}の新商品`, body: `新商品${count}点が入荷しました${withLightstick ? '（公式ペンライトを含む）' : ''}。` },
  }[language];
}

export function concertAnnouncedMessage(group: string, city: string, date: string, language: Language) {
  return {
    en: { title: `${group} in ${city} on ${date}`, body: 'Get your lightstick ready for the concert.' },
    ja: { title: `${group} ${city}公演（${date}）`, body: 'コンサートに向けて、ペンライトをご準備ください。' },
  }[language];
}

/** Sent 30 or 15 days before, so a lightstick ordered now arrives in time. */
export function concertReminderMessage(group: string, city: string, days: number, language: Language) {
  return {
    en: { title: `${days} days until ${group} in ${city}`, body: 'Order now to get your lightstick in time.' },
    ja: { title: `${group} ${city}公演まであと${days}日`, body: '今ご注文いただくと、ペンライトが公演に間に合います。' },
  }[language];
}

export function preorderLastDayMessage(group: string, product: string, language: Language) {
  return {
    en: { title: `Last day to pre-order: ${group}`, body: `${product}: first-press gifts end tonight.` },
    ja: { title: `${group}：本日予約締切`, body: `${product}の初回特典は本日までです。` },
  }[language];
}

/** A best-seller of a followed group is back (a lightstick above all). */
export function groupRestockMessage(product: string, language: Language) {
  return {
    en: { title: `${product} is back`, body: 'Limited stock.' },
    ja: { title: `${product}が再入荷しました`, body: '数量限定です。' },
  }[language];
}

/** Several restocks within the hour: one message. */
export function groupedRestockMessage(count: number, language: Language) {
  return {
    en: { title: 'Back in stock', body: `${count} products from your wishlist are back.` },
    ja: { title: '再入荷のお知らせ', body: `お気に入りの商品${count}点が再入荷しました。` },
  }[language];
}

/** A pre-order leaves Seoul: its own message, eagerly awaited by fans. */
export function preorderShippedMessage(product: string, name: string, language: Language) {
  return {
    en: { title: 'Your pre-order is on its way!', body: `${product} (order ${name}) has left Seoul.` },
    ja: { title: 'ご予約商品を発送しました！', body: `${product}（ご注文${name}）がソウルから発送されました。` },
  }[language];
}

export type OrderStep = 'confirmed' | 'shipped' | 'out_for_delivery' | 'delivered' | 'problem';

/** Order tracking: one push per key step. Parcels ship from Seoul. */
export function orderMessage(step: OrderStep, name: string, language: Language) {
  const texts: Record<OrderStep, Record<Language, { title: string; body: string }>> = {
    confirmed: {
      en: { title: `Order ${name} confirmed`, body: "Thank you! We're preparing it in Seoul and will tell you when it ships." },
      ja: { title: `ご注文${name}を承りました`, body: 'ありがとうございます！ソウルで準備を進め、発送時にお知らせします。' },
    },
    shipped: {
      en: { title: 'Your parcel has left Seoul', body: `Order ${name} shipped. Tap to follow its journey.` },
      ja: { title: 'ソウルから発送しました', body: `ご注文${name}を発送しました。タップして配送状況をご確認ください。` },
    },
    out_for_delivery: {
      en: { title: 'Out for delivery today', body: `Order ${name} arrives today.` },
      ja: { title: '本日お届け予定です', body: `ご注文${name}は本日お届け予定です。` },
    },
    delivered: {
      en: { title: 'Delivered!', body: `Order ${name} has arrived. Enjoy!` },
      ja: { title: 'お届けしました！', body: `ご注文${name}が配達されました。どうぞお楽しみください！` },
    },
    problem: {
      en: { title: 'Delivery problem', body: `The carrier couldn't deliver order ${name}. Check the tracking for next steps.` },
      ja: { title: '配達できませんでした', body: `ご注文${name}を配達できませんでした。今後の流れは配送状況をご確認ください。` },
    },
  };
  return texts[step][language];
}

/** One piece of website news, its title already in the device language. */
export type NewsItem = { title: string; price?: number; oldPrice?: number };
export type NewsKind = 'new_arrival' | 'store_sale' | 'store_restock' | 'store_article' | 'store_event';

/** "A, B and 3 more": the first titles of a group, short enough for the lock screen. */
function firstTitles(items: NewsItem[], language: Language) {
  const shown = items.slice(0, 2).map((i) => i.title);
  const more = items.length - shown.length;
  if (language === 'ja') return `${shown.join('、')}${more > 0 ? `ほか${more}点` : ''}`;
  if (more <= 0) return shown.join(' and ');
  return `${shown.join(', ')} and ${more} more`;
}

/** Website news for customers who said yes to new arrivals and deals: one item, or a batch told together. */
export function storeNewsMessage(kind: NewsKind, items: NewsItem[], language: Language) {
  const n = items.length;
  const one = items[0]!;
  const list = firstTitles(items, language);
  switch (kind) {
    case 'new_arrival':
      return n === 1
        ? {
            en: { title: 'Just arrived', body: `${one.title} is new in the shop. Be the first to see it.` },
            ja: { title: '新商品が入荷しました', body: `${one.title}が新登場しました。ぜひいち早くチェックしてください。` },
          }[language]
        : {
            en: { title: `${n} new arrivals`, body: `${list} just arrived.` },
            ja: { title: `新商品${n}点が入荷しました`, body: `${list}が入荷しました。` },
          }[language];
    case 'store_sale': {
      const prices = one.price != null && one.oldPrice != null ? `${price(one.oldPrice)} → ${price(one.price)}` : null;
      return n === 1
        ? {
            en: { title: 'On sale now', body: prices ? `${one.title}: ${prices}. While stocks last.` : `${one.title} is on sale. While stocks last.` },
            ja: { title: 'セール開催中', body: prices ? `${one.title}：${prices}。在庫がなくなり次第終了です。` : `${one.title}がセール中です。在庫がなくなり次第終了です。` },
          }[language]
        : {
            en: { title: `${n} products on sale`, body: `${list} are now reduced.` },
            ja: { title: `${n}点の商品がセール中です`, body: `${list}がお得な価格になっています。` },
          }[language];
    }
    case 'store_restock':
      return n === 1
        ? {
            en: { title: 'Best seller is back', body: `${one.title} is back in stock. Restocks go fast.` },
            ja: { title: '人気商品が再入荷しました', body: `${one.title}が再入荷しました。お早めにどうぞ。` },
          }[language]
        : {
            en: { title: `${n} best sellers are back`, body: `${list} are back in stock.` },
            ja: { title: `人気商品${n}点が再入荷しました`, body: `${list}が再入荷しました。` },
          }[language];
    case 'store_article':
      return n === 1
        ? {
            en: { title: 'New on the blog', body: one.title },
            ja: { title: 'ブログを更新しました', body: one.title },
          }[language]
        : {
            en: { title: `${n} new blog posts`, body: list },
            ja: { title: `ブログ記事を${n}件公開しました`, body: list },
          }[language];
    // The website's own words for the offer (its announcement bar), e.g.
    // "Black Friday: 20% off everything with code BLACKFRIDAY".
    case 'store_event':
      return {
        en: { title: 'Offer on now at Kool Seoul', body: items.map((i) => i.title).join(' · ') },
        ja: { title: 'Kool Seoulでキャンペーン開催中', body: items.map((i) => i.title).join(' · ') },
      }[language];
  }
}
