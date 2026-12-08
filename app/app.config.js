// Adds OneSignal (shop announcements) only once it is set up:
//  1. the OneSignal App ID in app.json → expo.extra.oneSignalAppId
//  2. the Firebase file for Android saved as ./google-services.json
// Without them the app builds without OneSignal; cart reminders still work.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const appId = config.extra?.oneSignalAppId;
  const firebaseFile = path.join(__dirname, 'google-services.json');
  if (!appId || !fs.existsSync(firebaseFile)) return config;
  return {
    ...config,
    android: { ...config.android, googleServicesFile: './google-services.json' },
    ios: {
      ...config.ios,
      infoPlist: { ...config.ios?.infoPlist, UIBackgroundModes: ['remote-notification'] },
    },
    // OneSignal must come first (its docs).
    plugins: [['onesignal-expo-plugin', { mode: 'production', disableLocation: true }], ...config.plugins, './plugins/with-onesignal-links'],
  };
};
