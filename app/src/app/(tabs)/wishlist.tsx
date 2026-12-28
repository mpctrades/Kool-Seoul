import { Platform } from 'react-native';

import { NativeWishlist } from '@/components/native-wishlist';
import { WebTab } from '@/components/web-tab';

export default function WishlistTab() {
  // iPhone only (App Store guideline 4.2): a native list. Android: the website's wishlist page, as before.
  if (Platform.OS === 'ios') return <NativeWishlist />;
  return <WebTab path="/pages/wishlist" backToPathFirst refreshOnFocus="wishlist-changed" />;
}
