import { getLocales } from 'expo-localization';

/** The site's languages: English at /, Japanese at /ja. The phone's language picks one. */
export type Language = 'en' | 'ja';

export const language: Language = getLocales()[0]?.languageCode === 'ja' ? 'ja' : 'en';

const strings = {
  en: {
    'tabs.home': 'Home',
    'tabs.shop': 'Shop',
    'tabs.wishlist': 'Wishlist',
    'tabs.cart': 'Cart',
    'tabs.account': 'Account',
    'tabs.cartCount': 'Cart, {n} items',
    'offline.title': 'No connection',
    'offline.text': 'Check your internet connection. The page will come back by itself.',
    'offline.retry': 'Try again',
    'error.title': 'This page didn’t load',
    'error.text': 'The shop is not answering right now. Please try again in a moment.',
    'common.loading': 'Loading',
    'login.googleTitle': 'Google sign-in',
    'login.googleText': 'Google does not allow signing in inside apps. Please sign in with your email instead.',
    'common.ok': 'OK',
    'common.back': 'Back',
    'checkout.safari': 'Apple Pay or PayPal not working? Pay in Safari',
    'notif.channel': 'Cart reminders',
    'notif.alertsChannel': 'Wishlist, orders and new arrivals',
    'notif.cartTitle': 'Your cart is waiting 🛍️',
    'notif.cartBody1': 'You left 1 item in your Kool Seoul cart. Tap to finish your order.',
    'notif.cartBodyN': 'You left {n} items in your Kool Seoul cart. Tap to finish your order.',
    'shop.seeAll': 'See all',
    'shop.categories': 'Categories',
    'shop.kpop': 'K-pop & Characters',
    'shop.concerns': 'Skin concerns',
    'shop.brands': 'Popular brands',
    'shop.more': 'More',
    'shop.allProducts': 'All products',
    'shop.allBrands': 'All brands',
    'shop.skinAnalysis': 'Find your K-skin routine',
    'shop.track': 'Track my order',
    'shop.faq': 'FAQ',
    'shop.contact': 'Contact us',
    'shop.privacy': 'Privacy policy',
    'shop.deleteAccount': 'Delete my account',
    'shop.search': 'Search',
  },
  ja: {
    'tabs.home': 'ホーム',
    'tabs.shop': 'ショップ',
    'tabs.wishlist': 'お気に入り',
    'tabs.cart': 'カート',
    'tabs.account': 'アカウント',
    'tabs.cartCount': 'カート、{n}点',
    'offline.title': '接続がありません',
    'offline.text': 'インターネット接続を確認してください。接続が戻るとページが自動で再読み込みされます。',
    'offline.retry': '再試行',
    'error.title': 'ページを読み込めませんでした',
    'error.text': 'ショップが応答していません。しばらくしてからもう一度お試しください。',
    'common.loading': '読み込み中',
    'login.googleTitle': 'Googleでログイン',
    'login.googleText': 'Googleはアプリ内でのログインを許可していません。メールアドレスでログインしてください。',
    'common.ok': 'OK',
    'common.back': '戻る',
    'checkout.safari': 'Apple Pay・PayPalが使えない場合はSafariで支払う',
    'notif.channel': 'カートのお知らせ',
    'notif.alertsChannel': 'お気に入り・ご注文・新着のお知らせ',
    'notif.cartTitle': 'カートに商品が残っています 🛍️',
    'notif.cartBody1': 'Kool Seoul のカートに商品が1点残っています。タップしてご注文を完了しましょう。',
    'notif.cartBodyN': 'Kool Seoul のカートに商品が{n}点残っています。タップしてご注文を完了しましょう。',
    'shop.seeAll': 'すべて見る',
    'shop.categories': 'カテゴリー',
    'shop.kpop': 'K-POP・キャラクター',
    'shop.concerns': '肌悩み',
    'shop.brands': '人気ブランド',
    'shop.more': 'その他',
    'shop.allProducts': 'すべての商品',
    'shop.allBrands': 'すべてのブランド',
    'shop.skinAnalysis': 'あなたに合うKスキンケアを探す',
    'shop.track': '注文を追跡',
    'shop.faq': 'よくある質問',
    'shop.contact': 'お問い合わせ',
    'shop.privacy': 'プライバシーポリシー',
    'shop.deleteAccount': 'アカウントの削除',
    'shop.search': '検索',
  },
} as const;

export type StringKey = keyof (typeof strings)['en'];

/** The text in the phone's language; `{n}`-style placeholders are filled from `vars`. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const text: string = strings[language][key] ?? strings.en[key];
  return vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : text;
}
