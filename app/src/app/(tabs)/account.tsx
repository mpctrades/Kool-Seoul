import { AccountBar } from '@/components/orders';
import { WebTab } from '@/components/web-tab';
import { t } from '@/lib/i18n';

export default function AccountTab() {
  // iPhone: the app's bar, order tracking, help and account deletion above the website's account page. Android: the page alone, as before.
  return <WebTab path="/pages/my-account" backToPathFirst title={t('tabs.account')} header={<AccountBar />} />;
}
