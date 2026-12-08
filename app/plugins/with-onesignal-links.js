// A link in a OneSignal notification opens inside the app (see src/lib/notifications.ts),
// not in the phone's browser.
const { withAndroidManifest, withInfoPlist, AndroidConfig } = require('expo/config-plugins');

module.exports = function withOneSignalLinks(config) {
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'com.onesignal.suppressLaunchURLs', 'true');
    return c;
  });
  return withInfoPlist(config, (c) => {
    c.modResults.OneSignal_suppress_launch_urls = true;
    return c;
  });
};
