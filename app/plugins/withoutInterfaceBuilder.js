const fs = require('fs');
const path = require('path');
const { withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require('expo/config-plugins');
const { generateImageAsync } = require('@expo/image-utils');

/**
 * Ships the app icon as plain PNG files and the launch screen as an Info.plist entry.
 *
 * Xcode 16.1 compiles asset catalogs and storyboards with helpers that macOS 26 refuses to start, so every iOS build stops
 * at "Failed to launch AssetCatalogSimulatorAgent" or "CompileStoryboard failed". Remove this plugin once Xcode 26 is
 * installed; an App Store upload needs the catalog.
 */
const ICONS = { 'Icon60@2x.png': 120, 'Icon60@3x.png': 180, 'Icon76@2x.png': 152 };

module.exports = function withoutInterfaceBuilder(config) {
  config = withDangerousMod(config, ['ios', async (mod) => {
    const { projectRoot, platformProjectRoot, projectName } = mod.modRequest;
    for (const [name, size] of Object.entries(ICONS)) {
      const { source } = await generateImageAsync(
        { projectRoot, cacheType: 'loose-icon' },
        { src: mod.icon, name, width: size, height: size, resizeMode: 'cover', removeTransparency: true, backgroundColor: '#ffffff' },
      );
      await fs.promises.writeFile(path.join(platformProjectRoot, projectName, name), source);
    }
    return mod;
  }]);

  config = withInfoPlist(config, (mod) => {
    mod.modResults.CFBundleIcons = { CFBundlePrimaryIcon: { CFBundleIconFiles: ['Icon60'] } };
    delete mod.modResults.UILaunchStoryboardName;
    mod.modResults.UILaunchScreen = {};
    mod.modResults['CFBundleIcons~ipad'] = { CFBundlePrimaryIcon: { CFBundleIconFiles: ['Icon60', 'Icon76'] } };
    return mod;
  });

  return withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const { projectName } = mod.modRequest;
    for (const { buildSettings } of Object.values(project.pbxXCBuildConfigurationSection())) {
      if (!buildSettings?.INFOPLIST_FILE) continue;
      delete buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME;
      buildSettings.EXCLUDED_SOURCE_FILE_NAMES = '"Images.xcassets SplashScreen.storyboard"';
    }
    for (const name of Object.keys(ICONS)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: `${projectName}/${name}`, groupName: projectName, isBuildFile: true, project,
      });
    }
    return mod;
  });
};
