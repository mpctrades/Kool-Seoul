import { Platform } from 'react-native';

import { MyOrdersBar } from '@/components/orders';
import { WebTab } from '@/components/web-tab';

export default function AccountTab() {
  // iPhone: the app's order tracking above the website's account page. Android: the page alone, as before.
  return <WebTab path="/pages/my-account" backToPathFirst header={Platform.OS === 'ios' ? <MyOrdersBar /> : undefined} />;
}
