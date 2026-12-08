import type { Language } from '@/lib/i18n';

export type Label = Record<Language, string>;
export type MenuLink = { label: Label; path: string };

const l = (en: string, ja: string): Label => ({ en, ja });
const same = (name: string): Label => ({ en: name, ja: name });

// Taken from koolseoul.com's home page and footer (2026-11-12). Update when the site's menu changes.
export const CATEGORIES: MenuLink[] = [
  { label: l('Best-sellers', 'ベストセラー'), path: '/collections/best-selling-products' },
  { label: l('New arrivals', '新着'), path: '/collections/new-product' },
  { label: l('Deals', 'セール'), path: '/collections/skincare-sales' },
  { label: l('Skincare', 'スキンケア'), path: '/collections/skincare' },
  { label: l('Sun care', '日焼け止め'), path: '/collections/sunscreen' },
  { label: l('Makeup', 'メイク'), path: '/collections/makeup' },
  { label: l('Body & Hair', 'ボディ・ヘア'), path: '/collections/body' },
  { label: l('Hair', 'ヘア'), path: '/collections/hair' },
  { label: l('Wellness', 'ウェルネス'), path: '/collections/inner-beauty' },
  { label: l('Lifestyle', 'ライフスタイル'), path: '/collections/lifestyle' },
  { label: l('Gentleman', 'メンズ'), path: '/collections/homme' },
  { label: l('Pharmacy', 'ファーマシー'), path: '/collections/k-pharmacy' },
  { label: l('Baby & Kids', 'ベビー・キッズ'), path: '/collections/baby-care' },
];

export const KPOP: MenuLink[] = [
  { label: same('K-pop'), path: '/collections/k-pop' },
  { label: l('New albums', '新作アルバム'), path: '/collections/kpop-album' },
  { label: l('Pre-orders', '予約注文'), path: '/collections/kpop-pre-orders' },
  { label: l('Lightsticks', 'ペンライト'), path: '/collections/lightstick' },
  { label: same('BT21'), path: '/collections/bt21' },
  { label: same('Kakao Friends'), path: '/collections/kakao-friends' },
  { label: same('Line Friends'), path: '/collections/line-friends' },
];

export const CONCERNS: MenuLink[] = [
  { label: l('Hydration', '保湿'), path: '/collections/skinconcern-hydrating' },
  { label: l('Sensitive skin', '敏感肌'), path: '/collections/skinconcern-sensitive-skin' },
  { label: l('Blemish-prone', 'ニキビ肌'), path: '/collections/skinconcern-acne-care' },
  { label: l('Dark spots', 'シミ・くすみ'), path: '/collections/skinconcern-brightening' },
  { label: l('Fine lines', 'エイジングケア'), path: '/collections/skinconcern-anti-aging' },
  { label: l('Oily skin & pores', '脂性肌・毛穴'), path: '/collections/skintype-oily' },
];

export const BRANDS: MenuLink[] = [
  ['Laneige', 'laneige'], ['COSRX', 'cosrx'], ['Sulwhasoo', 'sulwhasoo'], ['Innisfree', 'innisfree'],
  ['Beauty of Joseon', 'beauty-of-joseon'], ['Medicube', 'medicube'], ['Anua', 'anua'], ['Torriden', 'torriden'],
  ['SKIN1004', 'skin1004'], ['Some By Mi', 'some-by-mi'], ['Isntree', 'isntree'], ['Abib', 'abib'],
  ['Rom&nd', 'romand'], ['Mediheal', 'mediheal'], ['Rejuran', 'rejuran'], ['Melixir', 'melixir'],
  ['fwee', 'fwee'], ['Osulloc', 'osulloc'], ['MLB', 'mlb'], ['Foodology', 'foodology'],
].map(([name, handle]) => ({ label: same(name), path: `/collections/${handle}` }));
