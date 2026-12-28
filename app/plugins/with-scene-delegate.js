// iPhone only. Apps built with the iOS 27 SDK must use UIKit's scene life cycle, or iOS stops them at launch
// ("UIScene life cycle is required for apps built with this SDK"). Expo 57 ships the scene delegate
// (ExpoAppSceneDelegate, Objective-C name EXExpoAppSceneDelegate), but its project template does not use it yet:
//  - Info.plist: one window scene, handled by EXExpoAppSceneDelegate;
//  - AppDelegate: conforms to ExpoReactNativeFactoryProvider and no longer makes its own window. The scene
//    delegate makes the window and starts React Native in it (links and universal links included).
// Android is not affected.
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const SCENE_DELEGATE = 'EXExpoAppSceneDelegate';

function withSceneManifest(config) {
  return withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          { UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: SCENE_DELEGATE },
        ],
      },
    };
    return cfg;
  });
}

function withSceneAppDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    if (cfg.modResults.language !== 'swift') throw new Error('with-scene-delegate: expected a Swift AppDelegate');
    let src = cfg.modResults.contents;
    if (!src.includes('ExpoReactNativeFactoryProvider')) {
      const declaration = 'class AppDelegate: ExpoAppDelegate {';
      if (!src.includes(declaration)) throw new Error('with-scene-delegate: AppDelegate declaration not found');
      src = src.replace(declaration, 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {');
    }
    // The template's own window: the scene delegate makes it now (a second one would start React Native twice).
    src = src.replace(
      /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([\s\S]*?\)\n#endif\n/,
      '\n    // The window and React Native start in the scene delegate (plugins/with-scene-delegate.js).\n',
    );
    if (src.includes('UIWindow(frame: UIScreen.main.bounds)')) throw new Error('with-scene-delegate: could not remove the template window');
    cfg.modResults.contents = src;
    return cfg;
  });
}

module.exports = function withSceneDelegate(config) {
  return withSceneAppDelegate(withSceneManifest(config));
};
