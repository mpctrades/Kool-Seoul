// OneSignal (shop announcements) is on only once it is set up:
//  1. the OneSignal App ID in app.json → expo.extra.oneSignalAppId
//  2. the Firebase file for Android saved as ./google-services.json
// Used by app.config.js (Expo plugins) and react-native.config.js (native linking), so both agree.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

module.exports = function oneSignalEnabled() {
  const appId = require(path.join(root, 'app.json')).expo?.extra?.oneSignalAppId;
  return Boolean(appId) && fs.existsSync(path.join(root, 'google-services.json'));
};
