import { execFileSync } from 'node:child_process';

test('prebuild compiles patched React Native even when the environment asks for prebuilt React', () => {
  const output = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '-e',
        `
        const { execFileSync } = require('node:child_process');
        const plugin = require('./plugins/withPrivacyPatches');
        const config = plugin({ name: 'OPAX', slug: 'opax' });
        const contents = execFileSync('tar', ['-xOf', require.resolve('expo/template.tgz'),
          'package/ios/Podfile'], { encoding: 'utf8' });
        const modRequest = {
          projectRoot: process.cwd(), platformProjectRoot: process.cwd() + '/ios',
          platform: 'ios', introspect: true,
        };
        (async () => {
          const properties = await config.mods.ios.podfileProperties({
            ...config, modRequest: { ...modRequest, modName: 'podfileProperties' },
            modResults: { 'ios.buildReactNativeFromSource': 'false' },
          });
          const run = (contents) => config.mods.ios.podfile({
            ...config, modRequest: { ...modRequest, modName: 'podfile' },
            modResults: { language: 'ruby', contents },
          });
          const once = await run(contents);
          const twice = await run(once.modResults.contents);
          console.log(JSON.stringify({
            properties: properties.modResults,
            once: once.modResults.contents, twice: twice.modResults.contents,
          }));
        })().catch(error => { console.error(error); process.exit(1); });
        `,
      ],
      { encoding: 'utf8' },
    ),
  ) as {
    properties: Record<string, string>;
    once: string;
    twice: string;
  };
  expect(output.properties['ios.buildReactNativeFromSource']).toBe('true');
  expect(output.twice).toBe(output.once);

  // Execute the generated prefix before Expo loads React's pod helpers.
  // Only the dependency replay is stubbed; the environment assignments run.
  const prefix = output.once.slice(0, output.once.indexOf('require File.join'));
  const environment = JSON.parse(
    execFileSync(
      'ruby',
      [
        '-rjson',
        '-e',
        `def system(*); true; end\n${prefix}\nputs JSON.generate(ENV.to_h.slice('RCT_USE_RN_DEP', 'RCT_USE_PREBUILT_RNCORE'))`,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          RCT_USE_RN_DEP: '1',
          RCT_USE_PREBUILT_RNCORE: '1',
        },
      },
    ),
  );
  expect(environment).toEqual({
    RCT_USE_RN_DEP: '0',
    RCT_USE_PREBUILT_RNCORE: '0',
  });
});
