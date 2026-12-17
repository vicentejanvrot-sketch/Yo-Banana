// Lets glasses plugged into the iPhone get their own screen instead of a mirror
// of the phone: registers the scene the GlassesDisplay module draws on.
const { withInfoPlist } = require('expo/config-plugins');

const ROLE = 'UIWindowSceneSessionRoleExternalDisplayNonInteractive';

module.exports = function withGlassesScreen(config) {
  return withInfoPlist(config, cfg => {
    const plist = cfg.modResults;
    const manifest = plist.UIApplicationSceneManifest || { UIApplicationSupportsMultipleScenes: false, UISceneConfigurations: {} };
    manifest.UISceneConfigurations = manifest.UISceneConfigurations || {};
    manifest.UISceneConfigurations[ROLE] = [
      { UISceneConfigurationName: 'Glasses', UISceneDelegateClassName: 'GlassesSceneDelegate' },
    ];
    plist.UIApplicationSceneManifest = manifest;
    return cfg;
  });
};
