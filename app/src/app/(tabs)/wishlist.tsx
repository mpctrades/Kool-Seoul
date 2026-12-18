import { WebTab } from '@/components/web-tab';

export default function WishlistTab() {
  return <WebTab path="/pages/wishlist" backToPathFirst refreshOnFocus="wishlist-changed" />;
}
