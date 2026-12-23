import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { AccountRowsScreen } from '../src/features/account/AccountRows';
import { AccountScreen } from '../src/features/account/AccountScreen';
import ProductionAccount from '../src/features/account/entry.production';

// Production builds with the voice switch off draw the Account sheet without
// its account groups (specs/account.md 9): Metro resolves entry.production.ts,
// and metro.config.js keeps the sign-in routes and every other account file
// out of the bundle.
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react');
  const Link = ({ children, ...props }: { children: unknown }) =>
    createElement('Link', props, children);
  Link.Trigger = function Trigger({ children }: { children: unknown }) {
    return children;
  };
  Link.Preview = function Preview() {
    return null;
  };
  Link.Menu = function Menu() {
    return null;
  };
  Link.MenuAction = function MenuAction() {
    return null;
  };
  return { router: { push: jest.fn() }, Link, useFocusEffect: jest.fn() };
});
jest.mock('../src/voice', () => ({
  status: jest.fn(async () => ({ ok: false, error: 'unavailable' })),
  subscribe: jest.fn(() => () => {}),
}));
jest.mock('../src/design/environment', () => ({
  ...jest.requireActual('../src/design/environment'),
  isProduction: true,
}));

const root = resolve(__dirname, '..');
function metro(variant: string, script: string, voiceMode = '0') {
  return JSON.parse(
    execFileSync(process.execPath, ['-e', script], {
      cwd: root,
      env: {
        ...process.env,
        OPAX_VARIANT: variant,
        OPAX_PRODUCTION_VOICE: voiceMode,
      },
      encoding: 'utf8',
    }),
  );
}
const blockList = (variant: string, voiceMode = '0') =>
  (
    metro(
      variant,
      'const c = require("./metro.config.js"); process.stdout.write(JSON.stringify([c.resolver.blockList].flat().filter(Boolean).map((r) => r.source)))',
      voiceMode,
    ) as string[]
  ).map((source) => new RegExp(source));
const blocked = (list: RegExp[], path: string) =>
  list.some((pattern) => pattern.test(resolve(root, path)));

test('the production entry is the sheet without its account groups', async () => {
  expect(ProductionAccount).toBe(AccountRowsScreen);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<ProductionAccount />);
  });
  const text = JSON.stringify(renderer.toJSON());
  expect(text).not.toContain('Signing in is not in this version');
  expect(text).toContain('About OPAX');
  expect(text).toContain('Sources and licences');
  for (const absent of [
    'Sign in for voice',
    'Send code',
    'Delete account',
    'Sign out',
    'Design workbench',
  ])
    expect(text).not.toContain(absent);
});

test('production never draws the Development section, placeholder or not', async () => {
  // The placeholder ships today; the full sheet ships once the voice switch
  // flips. Neither may show development UI in a production build.
  for (const Sheet of [ProductionAccount, AccountScreen]) {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Sheet />);
    });
    // Host text and test IDs: the full sheet's pull-to-refresh is an element
    // prop, which JSON cannot hold.
    const text = renderer.root
      .findAll((node) => typeof node.type === 'string')
      .flatMap((node) => [node.props.testID, [node.props.children]].flat(2))
      .filter((value) => typeof value === 'string')
      .join('\n');
    expect(text).toContain('About OPAX');
    expect(text).not.toContain('Development');
    expect(text).not.toContain('Design workbench');
    expect(text).not.toContain('account-workbench');
    act(() => renderer.unmount());
  }
});

test.each(['production', 'e2e', 'development'])(
  '%s resolves the Account entry at build time',
  (variant) => {
    const [entry, other] = metro(
      variant,
      `
      const path = require('node:path');
      const config = require('./metro.config.js');
      const context = {
        originModulePath: path.resolve('src/app/account/index.tsx'),
        resolveRequest: (_context, name) => ({
          type: 'sourceFile', filePath: path.resolve('src/app/account', name + '.tsx'),
        }),
      };
      const resolve = name => config.resolver.resolveRequest(context, name, 'ios');
      process.stdout.write(JSON.stringify([resolve('../../features/account/entry'), resolve('./about')]));
    `,
    ) as { filePath: string }[];
    expect(entry!.filePath).toBe(
      resolve(
        root,
        'src/features/account',
        variant === 'production' ? 'entry.production.ts' : 'entry.tsx',
      ),
    );
    expect(other!.filePath).toBe(resolve(root, 'src/app/account/about.tsx'));
  },
);

test('production bundles cannot see the sign-in or deletion screens', () => {
  const list = blockList('production');
  for (const path of [
    'src/app/account/sign-in.tsx',
    'src/app/account/delete.tsx',
    'src/features/account/entry.tsx',
    'src/features/account/AccountScreen.tsx',
    'src/features/account/SignInFlow.tsx',
    'src/features/account/DeleteAccountFlow.tsx',
    'src/features/account/copy.ts',
    'src/features/account/store.ts',
    'src/features/account/AccountGroups.tsx',
    'src/features/account/code.ts',
  ])
    expect([path, blocked(list, path)]).toEqual([path, true]);
  for (const path of [
    'src/features/account/entry.production.ts',
    'src/features/account/store.production.ts',
    'src/features/account/AccountRows.tsx',
    'src/features/account/AccountLinks.tsx',
    'src/app/account/index.tsx',
    'src/app/account/about.tsx',
    'src/app/account/_layout.tsx',
    'src/features/About.tsx',
  ])
    expect([path, blocked(list, path)]).toEqual([path, false]);
});

// Review P2-3: Ask reads the account store, which the voice-off release
// leaves out, so that release resolved nothing and failed to bundle.
test.each([
  ['0', 'src/features/account/store.production.ts'],
  ['1', 'src/features/account/store.tsx'],
])(
  'production with voice %s resolves Ask’s account read at build time',
  (voiceMode, expected) => {
    const resolved = metro(
      'production',
      `
      const path = require('node:path');
      const c = require('./metro.config.js');
      const context = { originModulePath: path.resolve('src/features/ask/AskScreen.tsx'),
        resolveRequest: (_context, name) => ({ filePath: path.resolve('src/features/ask', name + '.tsx') }) };
      process.stdout.write(JSON.stringify(['ios', 'android'].map((platform) =>
        c.resolver.resolveRequest(context, '../account/store', platform).filePath)));
    `,
      voiceMode,
    ) as string[];
    expect(resolved).toEqual([
      resolve(root, expected),
      resolve(root, expected),
    ]);
  },
);

test('the voice-off store holds no account, so Ask never syncs or offers sign-in', async () => {
  const stub = jest.requireActual('../src/features/account/store.production');
  const real = jest.requireActual('../src/features/account/store');
  expect(Object.keys(stub).sort()).toEqual([
    'accountSnapshot',
    'useAccount',
    'useAccountSignedIn',
  ]);
  for (const name of Object.keys(stub))
    expect(typeof real[name]).toBe('function');
  const state = stub.accountSnapshot();
  expect(stub.useAccount()).toBe(state);
  expect(state.status).toMatchObject({
    signedIn: false,
    accountHeld: false,
    activeSession: null,
  });
  expect(real.accountView(state)).toEqual({ kind: 'signedOut' });
  // A submitted conversation is not pushed: no native request is attempted.
  const { syncSubmittedChat } = jest.requireActual('../src/features/ask/sync');
  await expect(
    syncSubmittedChat(
      {
        id: 'fixture',
        title: 'Fixture',
        kind: 'all',
        speaker: '',
        created: 1,
        updated: 1,
        thread: [],
      },
      state.status,
    ),
  ).resolves.toBeUndefined();
});

test('voice-off Android shows the one list of rows, not the placeholder', () => {
  jest.isolateModules(() => {
    const { Platform } = jest.requireActual('react-native');
    Object.defineProperty(Platform, 'OS', {
      value: 'android',
      configurable: true,
    });
    const Entry = jest.requireActual(
      '../src/features/account/entry.production',
    ).default;
    const { AccountRowsScreen } = jest.requireActual(
      '../src/features/account/AccountRows',
    );
    expect(Entry).toBe(AccountRowsScreen);
    const React = jest.requireActual('react') as typeof import('react');
    const Renderer = jest.requireActual(
      'react-test-renderer',
    ) as typeof TestRenderer;
    let renderer!: TestRenderer.ReactTestRenderer;
    React.act(() => {
      renderer = Renderer.create(React.createElement(Entry));
    });
    const text = JSON.stringify(renderer.toJSON());
    for (const row of ['About OPAX', 'Sources and licences', 'Replay welcome'])
      expect(text).toContain(row);
    for (const absent of [
      'Signing in is not in this version',
      'Sign in',
      'Delete account',
      'Design workbench',
    ])
      expect(text).not.toContain(absent);
    React.act(() => renderer.unmount());
  });
});

test('development and e2e builds keep them', () => {
  for (const variant of ['development', 'e2e'])
    for (const path of [
      'src/app/account/sign-in.tsx',
      'src/app/account/delete.tsx',
      'src/features/account/SignInFlow.tsx',
    ])
      expect(blocked(blockList(variant), path)).toBe(false);
});

test('switch-on production resolves the real Account entry and permits its flows', () => {
  const entry = metro(
    'production',
    `
    const path = require('node:path');
    const c = require('./metro.config.js');
    const context = { originModulePath: path.resolve('src/app/account/index.tsx'),
      resolveRequest: (_context, name) => ({ filePath: path.resolve('src/app/account', name + '.tsx') }) };
    process.stdout.write(JSON.stringify(c.resolver.resolveRequest(context, '../../features/account/entry', 'ios')));
  `,
    '1',
  );
  expect(entry.filePath).toBe(resolve(root, 'src/features/account/entry.tsx'));
  const list = blockList('production', '1');
  for (const path of [
    'src/app/account/sign-in.tsx',
    'src/app/account/delete.tsx',
    'src/features/account/AccountScreen.tsx',
    'src/features/account/SignInFlow.tsx',
    'src/features/account/DeleteAccountFlow.tsx',
  ])
    expect(blocked(list, path)).toBe(false);
  expect(blocked(list, 'src/app/voice-bridge-test.tsx')).toBe(true);
});

test('release bundles exclude build tools, test parsers and unused SVG CSS dependencies', () => {
  const list = blockList('production', '1');
  for (const name of [
    'glob',
    'minimatch',
    'css-what',
    'domutils',
    'parse5',
    'plist',
  ]) {
    expect(blocked(list, `node_modules/${name}/index.js`)).toBe(true);
    expect(
      blocked(list, `node_modules/tool/node_modules/${name}/lib/index.js`),
    ).toBe(true);
  }
  expect(
    blocked(list, 'node_modules/react-native-svg/src/ReactNativeSVG.ts'),
  ).toBe(false);
  expect(blocked(list, 'node_modules/glob-parent/index.js')).toBe(false);
});

test('the exclusions are valid in the release verifier’s Python syntax', () => {
  const sources = blockList('production').map((rule) => rule.source);
  const output = execFileSync(
    'python3',
    [
      '-c',
      'import json, re, sys; [re.compile(s, re.ASCII) for s in json.load(sys.stdin)]; print("ok")',
    ],
    { input: JSON.stringify(sources), encoding: 'utf8' },
  );
  expect(output.trim()).toBe('ok');
});
