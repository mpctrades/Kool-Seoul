// Firebase (google-services.json) lets Android receive push alerts from the Kool Seoul notification server
// (Expo push → FCM). Without the file the app still builds; cart reminders work, server alerts do not.
// OneSignal (shop announcements) is added only once it is set up too (see plugins/onesignal-enabled.js).
const fs = require('fs');
const path = require('path');

const oneSignalEnabled = require('./plugins/onesignal-enabled');

module.exports = ({ config }) => {
  const hasFirebase = fs.existsSync(path.join(__dirname, 'google-services.json'));
  const withFirebase = hasFirebase
    ? { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } }
    : config;
  if (!oneSignalEnabled()) return withFirebase;
  return {
    ...withFirebase,
    ios: {
      ...config.ios,
      infoPlist: { ...config.ios?.infoPlist, UIBackgroundModes: ['remote-notification'] },
    },
    // OneSignal must come first (its docs).
    plugins: [['onesignal-expo-plugin', { mode: 'production', disableLocation: true }], ...config.plugins, './plugins/with-onesignal-links'],
  };
};
