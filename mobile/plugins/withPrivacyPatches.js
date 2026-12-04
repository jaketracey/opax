const {
  withDangerousMod,
  withPodfile,
  withPodfileProperties,
} = require('expo/config-plugins');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

const replay = async (mod) => {
  execFileSync(
    'python3',
    [join(mod.modRequest.projectRoot, 'scripts/apply-privacy-patches.py')],
    {
      cwd: mod.modRequest.projectRoot,
      stdio: 'inherit',
    },
  );
  return mod;
};

module.exports = (config) => {
  // React's prebuilt framework cannot include our reviewed native colour fix.
  config = withPodfileProperties(config, (mod) => {
    mod.modResults['ios.buildReactNativeFromSource'] = 'true';
    return mod;
  });
  // Direct `expo prebuild` must replay before pod installation too, and
  // before Gradle compiles the patched PostHog plugin module on Android.
  config = withDangerousMod(config, ['ios', replay]);
  config = withDangerousMod(config, ['android', replay]);
  return withPodfile(config, (mod) => {
    const sourceMarker =
      '# OPAX: compile the reviewed React Native colour patch';
    if (!mod.modResults.contents.includes(sourceMarker))
      mod.modResults.contents =
        sourceMarker +
        "\nENV['RCT_USE_RN_DEP'] = '0'\nENV['RCT_USE_PREBUILT_RNCORE'] = '0'\n" +
        mod.modResults.contents;
    const patchMarker = '# OPAX: pinned privacy patches before any pod install';
    if (!mod.modResults.contents.includes(patchMarker))
      mod.modResults.contents =
        patchMarker +
        '\n' +
        'system("python3", File.join(__dir__, "../scripts/apply-privacy-patches.py")) or raise "Privacy patches failed"\n' +
        mod.modResults.contents;
    const marker = '# OPAX: prebuilt React executable-bundle privacy manifest';
    if (!mod.modResults.contents.includes(marker)) {
      const end = mod.modResults.contents.lastIndexOf('  end\nend');
      if (end < 0 || !mod.modResults.contents.includes('post_install do'))
        throw new Error(
          'Podfile post_install layout changed; review privacy staging',
        );
      mod.modResults.contents =
        mod.modResults.contents.slice(0, end) +
        '    ' +
        marker +
        '\n' +
        '    system("python3", File.join(__dir__, "../scripts/stage-privacy-manifests.py")) or raise "React privacy staging failed"\n' +
        mod.modResults.contents.slice(end);
    }
    const buildMarker = '# OPAX: React privacy survives build-time replacement';
    if (!mod.modResults.contents.includes(buildMarker)) {
      const end = mod.modResults.contents.lastIndexOf('  end\nend');
      if (end < 0 || !mod.modResults.contents.includes('post_install do'))
        throw new Error(
          'Podfile post_install layout changed; review privacy staging',
        );
      mod.modResults.contents =
        mod.modResults.contents.slice(0, end) +
        `    ${buildMarker}\n` +
        "    require_relative '../plugins/privacy-staging'\n" +
        '    install_react_privacy_staging(installer)\n' +
        mod.modResults.contents.slice(end);
    }
    return mod;
  });
};
