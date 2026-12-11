// Leave the OneSignal SDK (and the Firebase libraries it pulls in) out of the native app until OneSignal is
// set up. Otherwise it is linked just because the package is installed: about 20 extra permissions and SDKs
// that Google Play expects to see declared in the Data safety form.
const oneSignalEnabled = require('./plugins/onesignal-enabled');

module.exports = {
  dependencies: oneSignalEnabled() ? {} : { 'react-native-onesignal': { platforms: { android: null, ios: null } } },
};
