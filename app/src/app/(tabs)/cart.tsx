import { WebTab } from '@/components/web-tab';

export default function CartTab() {
  return <WebTab path="/cart" backToPathFirst refreshOnFocus="cart-changed" />;
}
