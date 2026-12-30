// iPhone only: product pictures in notifications. iOS shows one only when a small extension of the app fetches it
// (plugins/notification-images/, no package needed). This adds the extension to the Xcode project and tells EAS about it,
// so it makes its Apple identifier (com.koolseoul.app.NotificationImages) and signing by itself.
// Android shows pictures without it and is not affected.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');

const NAME = 'NotificationImages';
const FILES = ['NotificationService.swift', 'Info.plist'];
const MIN_IOS = '16.4';

function withFiles(config) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const target = path.join(cfg.modRequest.platformProjectRoot, NAME);
      fs.mkdirSync(target, { recursive: true });
      for (const f of FILES) fs.copyFileSync(path.join(__dirname, 'notification-images', f), path.join(target, f));
      return cfg;
    },
  ]);
}

function withTarget(config, bundleId) {
  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    if (project.pbxTargetByName(NAME)) return cfg;
    // Without these sections the library cannot link the extension to the app.
    project.hash.project.objects.PBXTargetDependency ??= {};
    project.hash.project.objects.PBXContainerItemProxy ??= {};
    const target = project.addTarget(NAME, 'app_extension', NAME, bundleId);
    project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);
    const group = project.addPbxGroup([], NAME, NAME);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addSourceFile('NotificationService.swift', { target: target.uuid }, group.uuid);
    project.addFile('Info.plist', group.uuid);
    // Apple wants the extension to have the app's own version and build number, which EAS writes in the app's Info.plist.
    const app = cfg.modRequest.projectName;
    project.addBuildPhase([], 'PBXShellScriptBuildPhase', 'Same version as the app', target.uuid, {
      shellPath: '/bin/sh',
      inputPaths: ['"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)"', `"$(SRCROOT)/${app}/Info.plist"`],
      shellScript:
        `for key in CFBundleShortVersionString CFBundleVersion; do\n` +
        `  value=$(/usr/libexec/PlistBuddy -c "Print :$key" "$SRCROOT/${app}/Info.plist")\n` +
        `  case "$value" in *'$('*|'') ;; *) /usr/libexec/PlistBuddy -c "Set :$key $value" "$TARGET_BUILD_DIR/$INFOPLIST_PATH" ;; esac\n` +
        `done\n`,
    });
    const configurations = project.pbxXCBuildConfigurationSection();
    for (const c of Object.values(configurations)) {
      if (c.buildSettings?.PRODUCT_NAME !== `"${NAME}"`) continue;
      Object.assign(c.buildSettings, {
        INFOPLIST_FILE: `${NAME}/Info.plist`,
        IPHONEOS_DEPLOYMENT_TARGET: MIN_IOS,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1"',
        CODE_SIGN_STYLE: 'Automatic',
        GENERATE_INFOPLIST_FILE: 'NO',
        MARKETING_VERSION: cfg.version ?? '1.0.0',
        CURRENT_PROJECT_VERSION: cfg.ios?.buildNumber ?? '1',
        ENABLE_USER_SCRIPT_SANDBOXING: 'NO',
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      });
    }
    return cfg;
  });
}

module.exports = function withNotificationImages(config) {
  const bundleId = `${config.ios?.bundleIdentifier}.${NAME}`;
  config.extra ??= {};
  config.extra.eas ??= {};
  config.extra.eas.build ??= {};
  config.extra.eas.build.experimental ??= {};
  const ios = (config.extra.eas.build.experimental.ios ??= {});
  ios.appExtensions = [...(ios.appExtensions ?? []).filter((e) => e.targetName !== NAME), { targetName: NAME, bundleIdentifier: bundleId }];
  return withTarget(withFiles(config), bundleId);
};
