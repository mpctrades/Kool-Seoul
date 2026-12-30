import { SITE_URL } from '@/constants/brand';

const QUERY =
  'query($id: ID!) @inContext(visitorConsent: { marketing: false, preferences: false, saleOfData: false }) { cart(id: $id) { checkoutUrl } }';

/**
 * iPhone, "Pay in Safari": Safari has none of the app's cookies, so the "no" to marketing and data sharing
 * (PRIVACY_CHOICE_SCRIPT) would be lost there. Shopify writes it into the checkout's address when the cart is asked with it:
 * https://shopify.dev/docs/storefronts/mobile/checkout-kit/privacy-compliance
 * `url` is the cart link of lib/cart.ts. No answer in time: the same link with the mark Shopify uses today.
 */
export async function privateCheckoutUrl(url: string): Promise<string> {
  const fallback = `${url}${url.includes('?') ? '&' : '?'}_cs=3mps.A`;
  const token = url.split('/cart/c/')[1];
  if (!token) return fallback;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4000);
  try {
    const res = await fetch(`${SITE_URL}/api/2026-04/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { id: `gid://shopify/Cart/${token}` } }),
      signal: stop.signal,
    });
    const link: unknown = (await res.json())?.data?.cart?.checkoutUrl;
    return typeof link === 'string' && link.startsWith(`${SITE_URL}/`) && /[?&]_cs=/.test(link) ? link : fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
