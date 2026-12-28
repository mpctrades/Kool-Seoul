import { WebTab } from '@/components/web-tab';
import { t } from '@/lib/i18n';

export default function CartTab() {
  return <WebTab title={t('tabs.cart')} path="/cart" backToPathFirst refreshOnFocus="cart-changed" />;
}
