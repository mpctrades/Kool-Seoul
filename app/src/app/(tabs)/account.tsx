import { MyOrdersBar } from '@/components/orders';
import { WebTab } from '@/components/web-tab';
import { t } from '@/lib/i18n';

export default function AccountTab() {
  // iPhone: the app's bar and order tracking above the website's account page. Android: the page alone, as before.
  return <WebTab path="/pages/my-account" backToPathFirst title={t('tabs.account')} header={<MyOrdersBar />} />;
}
