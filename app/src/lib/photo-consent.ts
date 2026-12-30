/**
 * iPhone only: before the first photo search, the app says who receives the photo and asks (App Store guideline
 * 5.1.2(i): sharing with an AI company needs a clear yes). The yes is kept on the phone; "Delete app data" forgets it.
 */
import { File, Paths } from 'expo-file-system';
import { Alert } from 'react-native';

import { t } from '@/lib/i18n';

const file = new File(Paths.document, 'photo-search-ok.json');
let agreed: boolean | null = null;

function hasAgreed() {
  if (agreed === null) {
    try {
      agreed = file.exists;
    } catch {
      agreed = false;
    }
  }
  return agreed;
}

/** Calls onYes at once when the customer already agreed; otherwise asks, and calls it only after "Continue". */
export function askPhotoSearch(onYes: () => void) {
  if (hasAgreed()) return onYes();
  Alert.alert(t('photo.askTitle'), t('photo.askText'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('photo.continue'),
      onPress: () => {
        agreed = true;
        try {
          file.write('true');
        } catch {}
        onYes();
      },
    },
  ]);
}

export function forgetPhotoConsent() {
  agreed = false;
  try {
    if (file.exists) file.delete();
  } catch {}
}
