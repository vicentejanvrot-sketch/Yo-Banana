// Lets glasses plugged into the iPhone get their own screen instead of a mirror
// of the phone: registers the scene the GlassesDisplay module draws on. From
// iOS 27 the module must also register a scene accessory at runtime.
const { withInfoPlist } = require('expo/config-plugins');

const ROLE = 'UIWindowSceneSessionRoleExternalDisplayNonInteractive';

module.exports = function withGlassesScreen(config) {
  return withInfoPlist(config, cfg => {
    const plist = cfg.modResults;
    const manifest = plist.UIApplicationSceneManifest || { UIApplicationSupportsMultipleScenes: false, UISceneConfigurations: {} };
    // External display scenes need this (iOS 27); an iPhone still shows one app window.
    manifest.UIApplicationSupportsMultipleScenes = true;
    manifest.UISceneConfigurations = manifest.UISceneConfigurations || {};
    manifest.UISceneConfigurations[ROLE] = [
      { UISceneConfigurationName: 'Glasses', UISceneDelegateClassName: 'GlassesSceneDelegate' },
    ];
    plist.UIApplicationSceneManifest = manifest;
    return cfg;
  });
};
