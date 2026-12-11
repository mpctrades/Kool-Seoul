// Adds OneSignal (shop announcements) only once it is set up (see plugins/onesignal-enabled.js).
// Without it the app builds without OneSignal; cart reminders still work.
const oneSignalEnabled = require('./plugins/onesignal-enabled');

module.exports = ({ config }) => {
  if (!oneSignalEnabled()) return config;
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
