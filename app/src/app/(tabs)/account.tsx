import { Platform } from 'react-native';

import { NativeAccount } from '@/components/native-account';
import { WebTab } from '@/components/web-tab';

export default function AccountTab() {
  if (Platform.OS === 'ios') return <NativeAccount />;
  return <WebTab path="/pages/my-account" backToPathFirst />;
}
