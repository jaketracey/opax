#!/usr/bin/env python3
"""Negative privacy gates with synthetic binaries; no Apple/network access."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import privacy_scan as privacy
from release_support import ReleaseError


class PrivacyScanTests(unittest.TestCase):
    def test_each_sensitive_api_requires_its_purpose(self):
        symbols = {
            'CoreMotion': 'CMMotionManager', 'Camera': 'AVCaptureSession',
            'Microphone': 'requestRecordPermission:', 'CoreLocation': 'CLLocationManager',
            'Contacts': 'CNContactStore', 'PhotosRead': 'PHAsset', 'PhotosWrite': 'PHPhotoLibrary',
            'Bluetooth': 'CBCentralManager', 'HealthRead': 'HKHealthStore',
            'HealthWrite': 'HKWorkoutBuilder', 'Calendar': 'EKEventStore', 'EventKit': 'EventKit.framework',
            'CalendarFull': 'requestFullAccessToEventsWithCompletion:', 'Reminders': 'EKReminder',
            'Tracking': 'ASIdentifierManager', 'LocalNetwork': 'NSNetServiceBrowser',
            'SpeechRecognition': 'SFSpeechRecognizer', 'Bonjour': 'DNSServiceBrowse',
        }
        for name, symbol in symbols.items():
            with self.subTest(name=name):
                _, found = privacy.findings('_OBJC_CLASS_$_' + symbol)
                self.assertIn(name, found)
                self.assertTrue(privacy.check_purposes(found, {}, forbid_motion=False, forbid_photos=False))
                info = {keys[0]: ['_opax._tcp'] if keys[0] == 'NSBonjourServices' else 'Purpose'
                        for group in found for keys in privacy.PURPOSES[group][1]}
                self.assertEqual(privacy.check_purposes(found, info, forbid_motion=False, forbid_photos=False), [])
                self.assertTrue(privacy.check_purposes(found, {k: '' for k in info}, forbid_motion=False, forbid_photos=False))

    def test_former_unused_class_exceptions_are_detected_and_refused(self):
        for symbol in ('PHAsset', 'PHAssetResource', 'PHAssetResourceManager',
                       'PHAssetResourceRequestOptions', 'PHImageManager', 'PHPhotoLibrary',
                       'ALAssetsLibrary', 'CMMotionActivityManager', 'CMMotionActivity', 'CMMotionManager'):
            with self.subTest(symbol=symbol):
                _, found = privacy.findings('_OBJC_CLASS_$_' + symbol)
                self.assertTrue(found)
                self.assertTrue(privacy.check_purposes(found, {
                    'NSPhotoLibraryUsageDescription': 'Unused library code',
                    'NSMotionUsageDescription': 'Unused library code'}))
        self.assertEqual(privacy.findings('_OBJC_CLASS_$_UIPasteboard')[1], {})

    def test_photos_are_refused_even_with_a_purpose_or_only_an_unused_key(self):
        for symbol in ('Photos.framework/Photos', 'AssetsLibrary.framework/AssetsLibrary',
                       'PHAssetCreationRequest', 'UIImageWriteToSavedPhotosAlbum'):
            _, found = privacy.findings(symbol)
            self.assertTrue(privacy.check_purposes(found, {'NSPhotoLibraryUsageDescription': 'Unused'}))
        for key in ('NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription'):
            self.assertTrue(privacy.check_purposes({}, {key: 'Unused'}))

    def test_motion_is_refused_even_if_a_note_is_present(self):
        _, found = privacy.findings('/System/Library/Frameworks/CoreMotion.framework/CoreMotion')
        self.assertTrue(privacy.check_purposes(found, {'NSMotionUsageDescription': 'Unused code'}))
        self.assertTrue(privacy.check_purposes({}, {'NSMotionUsageDescription': 'Unused code'}))

    def test_a_bare_framework_name_string_is_not_motion_use(self):
        # posthog-ios lists system framework names to tell in-app frames apart.
        self.assertEqual(privacy.findings('strings -a\nFoundation\nCoreMotion\nCoreServices\n')[1], {})
        for use in ('_OBJC_CLASS_$_CMMotionManager', '/System/Library/Frameworks/CoreMotion.framework/CoreMotion',
                    'CoreMotionSensor', ' CoreMotion', 'import CoreMotion'):
            with self.subTest(use=use):
                self.assertIn('CoreMotion', privacy.findings('strings -a\n' + use + '\n')[1])

    def test_playback_and_internet_do_not_require_microphone_or_lan(self):
        _, found = privacy.findings('AVAudioSession AVPlayer CoreMedia CMTime Network.framework socket NSURLSession')
        self.assertEqual(found, {})

    def test_all_five_required_reason_categories_and_non_api_substrings(self):
        required, _ = privacy.findings('_stat$INODE64 _mach_absolute_time _statfs _OBJC_CLASS_$_NSUserDefaults activeInputModes')
        self.assertEqual(set(required), set(privacy.REASONS))
        required, _ = privacy.findings('fstatat getattrlist NSFileCreationDate NSURLVolumeAvailableCapacityForImportantUsageKey systemUptime')
        self.assertEqual(set(required), {'FileTimestamp', 'DiskSpace', 'SystemBootTime'})
        self.assertEqual(privacy.findings('station statistics thermostat myUserDefaultsController')[0], {})

    def test_invalid_reason_codes_fail(self):
        for category, codes in privacy.REASONS.items():
            entry = {'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategory' + category,
                     'NSPrivacyAccessedAPITypeReasons': [sorted(codes)[0]]}
            self.assertIn(category, privacy.declarations({'NSPrivacyAccessedAPITypes': [entry]}))
            for reasons in ([], ['WRONG.1'], ['CA92.1'] if category != 'UserDefaults' else ['C617.1']):
                with self.assertRaises(ReleaseError):
                    privacy.declarations({'NSPrivacyAccessedAPITypes': [{**entry, 'NSPrivacyAccessedAPITypeReasons': reasons}]})

    def test_framework_cannot_borrow_another_bundle_manifest_and_failure_is_reported(self):
        manifest = {'NSPrivacyAccessedAPITypes': [{
            'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategoryDiskSpace',
            'NSPrivacyAccessedAPITypeReasons': ['E174.1']}]}
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory) / 'OPAX.app'; app.mkdir()
            (app / 'Info.plist').write_bytes(plistlib.dumps({}))
            (app / 'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps(manifest))
            framework = app / 'Frameworks/SDK.framework'; framework.mkdir(parents=True)
            binary = framework / 'SDK'; binary.write_bytes(b'\xcf\xfa\xed\xfe' + b'code')
            out = Path(directory) / 'scan.json'
            tool = subprocess.CompletedProcess([], 0, '_statfs\n', '')
            with patch.object(privacy.subprocess, 'run', return_value=tool):
                with self.assertRaisesRegex(ReleaseError, 'executable bundle'):
                    privacy.scan(app, output=out)
                self.assertEqual(len(json.loads(out.read_text())['binaries']), 1)
                (framework / 'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps(manifest))
                self.assertFalse(privacy.scan(app)['errors'])
                (app / 'PrivacyInfo.xcprivacy').unlink()
                with self.assertRaisesRegex(ReleaseError, 'app-level'):
                    privacy.scan(app)

    def test_tool_failure_and_no_binaries_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory); (app / 'Info.plist').write_bytes(plistlib.dumps({}))
            with self.assertRaisesRegex(ReleaseError, 'No Mach-O'):
                privacy.scan(app)
            (app / 'OPAX').write_bytes(b'\xcf\xfa\xed\xfe')
            with patch.object(privacy.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, '', 'bad')):
                with self.assertRaisesRegex(ReleaseError, 'could not read'):
                    privacy.scan(app)


class ManifestStagingTests(unittest.TestCase):
    def test_source_build_requires_the_patched_view_in_a_sources_phase(self):
        mobile = Path(__file__).resolve().parent.parent
        harness = '''require ARGV.fetch(0)
FileRef = Struct.new(:path)
Sources = Struct.new(:files_references)
Target = Struct.new(:name, :source_build_phase)
Project = Struct.new(:targets)
Installer = Struct.new(:pods_project)
targets = [Target.new('React-RCTFabric', Sources.new([FileRef.new(ARGV.fetch(1))]))]
targets << Target.new('React-Core-prebuilt', nil) if ARGV[2] == 'prebuilt'
install_react_privacy_staging(Installer.new(Project.new(targets)))
'''
        def run(file, *extra):
            return subprocess.run(['ruby', '-e', harness, str(mobile / 'plugins/privacy-staging.rb'), file, *extra],
                                  env={**os.environ, 'RCT_USE_PREBUILT_RNCORE': '0'}, capture_output=True, text=True)
        self.assertEqual(run('Fabric/ComponentViews/View/RCTViewComponentView.mm').returncode, 0)
        missing = run('UnpatchedView.mm')
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn('missing from Sources', missing.stderr)
        prebuilt = run('RCTViewComponentView.mm', 'prebuilt')
        self.assertNotEqual(prebuilt.returncode, 0)
        self.assertIn('bypass the reviewed native colour patch', prebuilt.stderr)

    def test_source_build_skips_framework_staging_but_refuses_stale_prebuilt_pods(self):
        spec = importlib.util.spec_from_file_location('privacy_stage', Path(__file__).parent / 'stage-privacy-manifests.py')
        stage = importlib.util.module_from_spec(spec); spec.loader.exec_module(stage)
        with tempfile.TemporaryDirectory() as directory:
            mobile = Path(directory)
            pods = mobile / 'ios/Pods'; pods.mkdir(parents=True)
            (mobile / 'ios/Podfile.properties.json').write_text(json.dumps({'ios.buildReactNativeFromSource': 'true'}))
            stage.stage(mobile)
            (pods / 'React.xcframework/ios-arm64/React.framework').mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'reinstall Pods'):
                stage.stage(mobile)

    def test_build_replacement_restages_before_copy_and_preserves_failure(self):
        mobile = Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory(prefix='opax privacy ') as directory:
            root = Path(directory)
            (root / 'scripts').mkdir()
            shutil.copyfile(mobile / 'scripts/stage-privacy-manifests.py', root / 'scripts/stage-privacy-manifests.py')
            for name in ('React/Resources', 'ReactCommon/react/timing'):
                source = root / 'node_modules/react-native' / name
                source.mkdir(parents=True)
                (source / 'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps({'NSPrivacyAccessedAPITypes': [{
                    'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategoryUserDefaults',
                    'NSPrivacyAccessedAPITypeReasons': ['CA92.1']}]}))
            framework = root / 'ios/Pods/React.xcframework/ios-arm64/React.framework'
            framework.mkdir(parents=True)
            manifest = framework / 'PrivacyInfo.xcprivacy'
            manifest.write_bytes(plistlib.dumps({}))
            harness = root / 'hook.rb'
            harness.write_text('''require ARGV.fetch(0)
Phase = Struct.new(:name, :shell_script)
Target = Struct.new(:name, :build_phases)
Project = Struct.new(:targets)
Installer = Struct.new(:pods_project)
class Phases < Array
  def move_from(from, to)
    insert(to, delete_at(from))
  end
end
replacement = Phase.new('[CP-User] [RNCore] Replace React Native Core for the right configuration, if needed', ARGV.fetch(1))
copy = Phase.new('[CP] Copy XCFrameworks', 'test -f "$PODS_ROOT/React.xcframework/ios-arm64/React.framework/PrivacyInfo.xcprivacy"')
phases = Phases.new(ARGV[2] == 'reverse' ? [copy, replacement] : [replacement, copy])
phases.delete(copy) if ARGV[2] == 'missing'
installer = Installer.new(Project.new([Target.new('React-Core-prebuilt', phases)]))
2.times { install_react_privacy_staging(installer) }
raise 'replacement must precede copy' unless phases.index(replacement) < phases.index(copy)
puts replacement.shell_script
''')
            def hook(command, order='normal'):
                return subprocess.run(['ruby', str(harness), str(mobile / 'plugins/privacy-staging.rb'), command, order],
                                      capture_output=True, text=True)
            result = hook('rm "$PODS_ROOT/React.xcframework/ios-arm64/React.framework/PrivacyInfo.xcprivacy"\n')
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.count('# OPAX: restage privacy'), 1)
            env = {**os.environ, 'PODS_ROOT': str(root / 'ios/Pods')}
            # Execute the replacement and immediately simulate CocoaPods copying
            # the framework. The old post-install-only staging fails this case.
            copied = root / 'embedded.xcprivacy'
            result = subprocess.run(['/bin/sh'], input=result.stdout +
                                    'cp "$PODS_ROOT/React.xcframework/ios-arm64/React.framework/PrivacyInfo.xcprivacy" "$PODS_ROOT/../../embedded.xcprivacy"\n',
                                    env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(privacy.declarations(plistlib.loads(copied.read_bytes())),
                             {'UserDefaults': ['CA92.1'], 'SystemBootTime': ['35F9.1']})
            manifest.unlink()
            failure = hook('false\n')
            result = subprocess.run(['/bin/sh'], input=failure.stdout, env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
            self.assertFalse(manifest.exists())
            reversed_order = hook('true\n', 'reverse')
            self.assertEqual(reversed_order.returncode, 0, reversed_order.stderr)
            missing = hook('true\n', 'missing')
            self.assertNotEqual(missing.returncode, 0)
            self.assertIn('phases missing', missing.stderr)

    def test_react_manifest_is_inside_each_local_slice_and_shared_slice_is_refused(self):
        spec = importlib.util.spec_from_file_location('privacy_stage', Path(__file__).parent / 'stage-privacy-manifests.py')
        stage = importlib.util.module_from_spec(spec); spec.loader.exec_module(stage)
        with tempfile.TemporaryDirectory() as directory:
            mobile = Path(directory)
            for name in ('React/Resources', 'ReactCommon/react/timing'):
                source = mobile / 'node_modules/react-native' / name
                source.mkdir(parents=True)
                (source / 'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps({'NSPrivacyAccessedAPITypes': [{
                    'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategoryUserDefaults',
                    'NSPrivacyAccessedAPITypeReasons': ['CA92.1']}]}))
            target = mobile / 'ios/Pods/React.xcframework/ios-arm64/React.framework'
            target.mkdir(parents=True)
            stage.stage(mobile)
            local = plistlib.loads((target / 'PrivacyInfo.xcprivacy').read_bytes())
            self.assertEqual(privacy.declarations(local), {'UserDefaults': ['CA92.1'], 'SystemBootTime': ['35F9.1']})
            target.rename(target.with_name('Original.framework'))
            target.symlink_to(target.with_name('Original.framework'), target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'shared'):
                stage.stage(mobile)


class PatchReplayTests(unittest.TestCase):
    @staticmethod
    def clean_screens_source(text):
        # Worktrees may contain pristine, wave 10/11 or current patched sources.
        # Reconstruct the input, then require its exact upstream hash below.
        text = re.sub(r'  // Menu and target/action setup[\s\S]*?(?=  return self;)', '', text)
        text = re.sub(r'\n *// OPAX menu accessibility:[\s\S]*?// OPAX menu accessibility end\.\n', '', text)
        text = re.sub(r'\n  if \(dict\[@"testID"\]\) \{\n    (self|menu|actionElement)'
                      r'\.accessibilityIdentifier = dict\[@"testID"\];\n  }\n', '', text)
        # RNSSearchBar.mm: the marked placeholder sizer class, then exactly its
        # ivar, its creation in init and its relayout in setPlaceholder.
        text = re.sub(r'// OPAX placeholder fitting:[\s\S]*?// OPAX placeholder fitting end\.\n\n', '', text)
        text = re.sub(r'#if !TARGET_OS_TV\n(?:'
                      r'  RNSSearchPlaceholderSizer \*_placeholderSizer;\n|'
                      r'  UISearchTextField \*field = _controller\.searchBar\.searchTextField;\n'
                      r'  _placeholderSizer = \[\[RNSSearchPlaceholderSizer alloc\] initWithFrame:field\.bounds\];\n'
                      r'  \[field addSubview:_placeholderSizer\];\n|'
                      r'  \[_placeholderSizer setNeedsLayout\];\n'
                      r')#endif\n', '', text)
        return text.replace('  UIMenu *menu = [UIMenu menuWithTitle:',
                            '  return [UIMenu menuWithTitle:').replace('  return menu;\n', '\n')

    def test_screens_426_bar_button_and_menu_identifiers_apply_without_fuzz(self):
        mobile = Path(__file__).resolve().parent.parent
        entry = next(row for row in json.loads((mobile / 'patches/privacy-patches.json').read_text())
                     if row['package'] == 'react-native-screens')
        self.assertEqual(entry['version'], '4.26.0')
        self.assertEqual(json.loads((mobile / 'node_modules/react-native-screens/package.json').read_text())['version'],
                         entry['version'])
        reviewed_patch = mobile / 'patches' / entry['patch']
        self.assertEqual(hashlib.sha256(reviewed_patch.read_bytes()).hexdigest(), entry['sha256'],
                         'Follow-up: patches/privacy-patches.json must pin the reviewed menu-view patch')
        self.assertEqual({row['path'] for row in entry['files']},
                         {'ios/RNSBarButtonItem.mm', 'ios/RNSScreen.mm', 'ios/RNSSearchBar.mm'})
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for row in entry['files']:
                source = root / 'node_modules/react-native-screens' / row['path']
                source.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(mobile / 'node_modules/react-native-screens' / row['path'], source)
                source.write_text(self.clean_screens_source(source.read_text()))
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(), row['before'])
            args = ['/usr/bin/patch', '--batch', '--fuzz=0', '-p1', '-i', str(reviewed_patch)]
            # The clean input is the exact pinned upstream source, not just a
            # nearby hunk that happens to accept the diff.
            for extra in (['--dry-run'], []):
                result = subprocess.run(args + extra, cwd=root, capture_output=True, text=True, check=True)
                self.assertNotRegex(result.stdout + result.stderr, r'(?i)offset|fuzz')
            for row in entry['files']:
                source = root / 'node_modules/react-native-screens' / row['path']
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(), row['after'])
            patched = (root / 'node_modules/react-native-screens/ios/RNSBarButtonItem.mm').read_text()
            for target in ('menu', 'actionElement'):
                self.assertIn(f'{target}.accessibilityIdentifier = dict[@"testID"];', patched)
            self.assertIn('self.accessibilityIdentifier = testID;', patched)
            self.assertIn('self.menu.accessibilityIdentifier = testID;', patched)
            screen = (root / 'node_modules/react-native-screens/ios/RNSScreen.mm').read_text()
            self.assertIn('view.accessibilityIdentifier = item.accessibilityIdentifier;', screen)
            self.assertIn('navigationController.topViewController == self', screen)
            self.assertNotRegex(screen, r'valueForKey:|NSSelectorFromString|method_exchangeImplementations')
            search = (root / 'node_modules/react-native-screens/ios/RNSSearchBar.mm').read_text()
            self.assertEqual(search.count('@implementation RNSSearchPlaceholderSizer'), 1)
            self.assertIn('[field addSubview:_placeholderSizer];', search)
            self.assertIn('[_placeholderSizer setNeedsLayout];', search)
            self.assertIn('UIContentSizeCategoryIsAccessibilityCategory(', search)
            self.assertIn('field.attributedPlaceholder = placeholder;', search)
            # Only the placeholder is fitted: typed text keeps UIKit Dynamic Type.
            self.assertNotRegex(search, r'field\.font\s*=|adjustsFontForContentSizeCategory\s*=')
            self.assertNotRegex(search, r'valueForKey:|NSSelectorFromString|method_exchangeImplementations')

    @staticmethod
    def applicator():
        mobile = Path(__file__).resolve().parent.parent
        spec = importlib.util.spec_from_file_location('privacy_patches', mobile / 'scripts/apply-privacy-patches.py')
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        apply = module.apply
        def quiet(*args):
            with contextlib.redirect_stdout(io.StringIO()):
                return apply(*args)
        module.apply = quiet
        return module

    def pristine_tree(self, root, entries):
        """Every pinned file at its reviewed input, rebuilt without the applicator."""
        mobile = Path(__file__).resolve().parent.parent
        for entry in entries:
            package = root / 'node_modules' / entry['package']; package.mkdir(parents=True, exist_ok=True)
            (package / 'package.json').write_text(json.dumps({'version': entry['version']}))
            for row in entry['files']:
                dest = package / row['path']; dest.parent.mkdir(parents=True, exist_ok=True)
                if row['after'] is None:
                    dest.touch()
                else:
                    shutil.copyfile(mobile / 'node_modules' / entry['package'] / row['path'], dest)
            if entry['package'] == 'react-native-screens':
                for row in entry['files']:
                    dest = package / row['path']
                    dest.write_text(self.clean_screens_source(dest.read_text()))
                continue
            # Reconstruct pristine fixture inputs independently from the
            # reviewed diff; macOS patch cannot reverse-create /dev/null files.
            current = None; cursor = 0; original = []; after = []
            def finish():
                if current is not None:
                    current.write_text(''.join(original + after[cursor:]))
            for line in (mobile / 'patches' / entry['patch']).read_text().splitlines(True):
                if line.startswith('--- '):
                    finish()
                    current = root / line[4:].strip().removeprefix('a/')
                    after = current.read_text().splitlines(True)
                    original = []; cursor = 0
                elif line.startswith('+++ '):
                    continue
                elif line.startswith('@@ '):
                    start = max(0, int(re.search(r'\+(\d+)', line).group(1)) - 1)
                    original.extend(after[cursor:start]); cursor = start
                elif line.startswith(' '):
                    original.append(line[1:]); cursor += 1
                elif line.startswith('-'):
                    original.append(line[1:])
                elif line.startswith('+'):
                    cursor += 1
            finish()
        for entry in entries:
            for row in entry['files']:
                path = root / 'node_modules' / entry['package'] / row['path']
                self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), row['before'], row['path'])

    @staticmethod
    def snapshot(root, entries):
        """Bytes and mtime of every pinned file (None when absent)."""
        state = {}
        for entry in entries:
            for row in entry['files']:
                path = root / 'node_modules' / entry['package'] / row['path']
                state[entry['package'], row['path']] = (
                    (path.read_bytes(), path.stat().st_mtime_ns) if path.is_file() else None)
        return state

    @staticmethod
    def put(path, content):
        if content is None:
            path.unlink(missing_ok=True)
        else:
            # GNU patch also removes empty parent directories after deletions.
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)

    def assert_all_after(self, root, entries):
        for entry in entries:
            for row in entry['files']:
                path = root / 'node_modules' / entry['package'] / row['path']
                actual = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
                self.assertEqual(actual, row['after'], entry['package'] + '/' + row['path'])

    def test_clean_replay_idempotency_version_and_source_drift(self):
        mobile = Path(__file__).resolve().parent.parent
        applicator = self.applicator()
        entries = json.loads((mobile / 'patches/privacy-patches.json').read_text())
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.pristine_tree(root, entries)
            applicator.apply(root)
            self.assert_all_after(root, entries)
            patched = self.snapshot(root, entries)
            applicator.apply(root)
            self.assertEqual(self.snapshot(root, entries), patched)
            for entry in entries:
                package = root / 'node_modules' / entry['package']
                source = package / next(row['path'] for row in entry['files'] if row['after'])
                original = source.read_text()
                source.write_text(original + '\n// unexpected\n')
                with self.assertRaisesRegex(ValueError, 'Unexpected'):
                    applicator.apply(root)
                source.write_text(original)
                (package / 'package.json').write_text('{"version":"0.0.0"}')
                with self.assertRaisesRegex(ValueError, 'version changed'):
                    applicator.apply(root)
                (package / 'package.json').write_text(json.dumps({'version': entry['version']}))

    def test_a_tree_from_an_earlier_patch_release_upgrades_file_by_file(self):
        # 14 Nov: node_modules carrying the previous react-native-screens patch
        # (bar button and screen at their outputs, search bar still pristine)
        # was refused as "partially patched", so worktrees and Jest hosts could
        # not take the RNSSearchBar.mm hunk. Every package must upgrade this way.
        mobile = Path(__file__).resolve().parent.parent
        applicator = self.applicator()
        entries = json.loads((mobile / 'patches/privacy-patches.json').read_text())
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.pristine_tree(root, entries)
            before = {key: value and value[0] for key, value in self.snapshot(root, entries).items()}
            applicator.apply(root)
            after = {key: value and value[0] for key, value in self.snapshot(root, entries).items()}
            scenarios = [[('react-native-screens', 'ios/RNSSearchBar.mm')]]
            scenarios += [[key] for key in before]  # One file still at its input.
            scenarios += [[other for other in before if other[0] == key[0] and other != key]
                          for key in before]  # One file already at its output.
            for stale in scenarios:
                with self.subTest(stale=stale):
                    for key in before:
                        self.put(root / 'node_modules' / key[0] / key[1], after[key])
                    for key in stale:
                        self.put(root / 'node_modules' / key[0] / key[1], before[key])
                    untouched = {key: value for key, value in self.snapshot(root, entries).items()
                                 if key not in stale}
                    applicator.apply(root)
                    self.assert_all_after(root, entries)
                    upgraded = self.snapshot(root, entries)
                    # Only the stale files were replayed; outputs kept their mtime.
                    self.assertEqual({key: upgraded[key] for key in untouched}, untouched)
                    applicator.apply(root)
                    self.assertEqual(self.snapshot(root, entries), upgraded)
        # Each pinned patch splits into exactly its manifest files, and the
        # sections rejoin to the reviewed bytes, so a pristine tree replays
        # the whole reviewed patch.
        for entry in entries:
            parts = applicator.sections((mobile / 'patches' / entry['patch']).read_bytes())
            self.assertEqual(sorted(parts), sorted(f"node_modules/{entry['package']}/{row['path']}"
                                                   for row in entry['files']))
            self.assertEqual(b''.join(parts.values()), (mobile / 'patches' / entry['patch']).read_bytes())

    def test_a_planted_edit_in_any_one_file_is_refused_before_anything_changes(self):
        mobile = Path(__file__).resolve().parent.parent
        applicator = self.applicator()
        entries = json.loads((mobile / 'patches/privacy-patches.json').read_text())
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.pristine_tree(root, entries)
            before = {key: value and value[0] for key, value in self.snapshot(root, entries).items()}
            applicator.apply(root)
            after = {key: value and value[0] for key, value in self.snapshot(root, entries).items()}
            for base in (before, after):
                for target in before:
                    with self.subTest(base='before' if base is before else 'after', target=target):
                        for key in before:
                            self.put(root / 'node_modules' / key[0] / key[1], base[key])
                        planted = (base[target] or b'') + b'\n// unexpected\n'
                        self.put(root / 'node_modules' / target[0] / target[1], planted)
                        state = self.snapshot(root, entries)
                        with self.assertRaisesRegex(ValueError, 'Unexpected'):
                            applicator.apply(root)
                        self.assertEqual(self.snapshot(root, entries), state)

    def test_file_creation_and_deletion_sections_replay_on_their_own(self):
        applicator = self.applicator()
        files = {'created.txt': (None, b'created one\ncreated two\n'),
                 'kept.txt': (b'first\n-- comment\nlast\n', b'first\n++ comment\nlast\n'),
                 'removed.txt': (b'removed one\nremoved two\n', None)}
        # The removed and added lines look like "---"/"+++" headers.
        diff = (b'--- /dev/null\n+++ b/node_modules/opax-fixture/created.txt\n'
                b'@@ -0,0 +1,2 @@\n+created one\n+created two\n'
                b'--- a/node_modules/opax-fixture/kept.txt\n+++ b/node_modules/opax-fixture/kept.txt\n'
                b'@@ -1,3 +1,3 @@\n first\n--- comment\n+++ comment\n last\n'
                b'--- a/node_modules/opax-fixture/removed.txt\n+++ /dev/null\n'
                b'@@ -1,2 +0,0 @@\n-removed one\n-removed two\n')
        sha = lambda content: content and hashlib.sha256(content).hexdigest()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); patches = root / 'patches'; patches.mkdir()
            (patches / 'opax-fixture.patch').write_bytes(diff)
            def manifest(names):
                (patches / 'privacy-patches.json').write_text(json.dumps([{
                    'package': 'opax-fixture', 'version': '1.0.0', 'patch': 'opax-fixture.patch',
                    'sha256': sha(diff),
                    'files': [{'path': name, 'before': sha(files[name][0]), 'after': sha(files[name][1])}
                              for name in names]}]))
            manifest(files)
            package = root / 'node_modules/opax-fixture'; package.mkdir(parents=True)
            (package / 'package.json').write_text('{"version":"1.0.0"}')
            self.assertEqual(sorted(applicator.sections(diff)), [
                f'node_modules/opax-fixture/{name}' for name in sorted(files)])
            def state(**stages):
                for name, (old, new) in files.items():
                    self.put(package / name, new if stages.get(name) == 'after' else old)
            def contents():
                return {name: (package / name).read_bytes() if (package / name).is_file() else None
                        for name in files}
            outputs = {name: new for name, (_, new) in files.items()}
            for stages in ({}, {'kept.txt': 'after', 'removed.txt': 'after'},
                           {'created.txt': 'after', 'kept.txt': 'after'},
                           {'created.txt': 'after', 'removed.txt': 'after'}):
                with self.subTest(stages=stages):
                    state(**stages)
                    applicator.apply(root, patches)
                    self.assertEqual(contents(), outputs)
                    applicator.apply(root, patches)
                    self.assertEqual(contents(), outputs)
            state(**{'kept.txt': 'after', 'removed.txt': 'after'})
            (package / 'created.txt').write_bytes(b'created one\n')
            with self.assertRaisesRegex(ValueError, 'Unexpected'):
                applicator.apply(root, patches)
            manifest(['created.txt', 'kept.txt'])
            with self.assertRaisesRegex(ValueError, 'differ from the manifest'):
                applicator.apply(root, patches)


    def test_malformed_headers_and_counts_are_refused(self):
        applicator = self.applicator()
        good = b'--- a/node_modules/p/x\n+++ b/node_modules/p/x\n@@ -1 +1 @@\n-a\n+b\n'
        self.assertEqual(sorted(applicator.sections(good)), ['node_modules/p/x'])
        mismatch = good.replace(b'+++ b/node_modules/p/x', b'+++ b/node_modules/p/y')
        with self.assertRaisesRegex(ValueError, 'names differ'):
            applicator.sections(mismatch)
        # More removed lines than the hunk header counted drives a count negative.
        over = b'--- a/node_modules/p/x\n+++ b/node_modules/p/x\n@@ -1 +1,2 @@\n-a\n-b\n+c\n+d\n'
        with self.assertRaisesRegex(ValueError, 'malformed'):
            applicator.sections(over)

    def test_a_later_package_failing_its_dry_run_leaves_an_earlier_package_untouched(self):
        applicator = self.applicator()
        sha = lambda content: hashlib.sha256(content).hexdigest()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); patches = root / 'patches'; patches.mkdir()
            manifest = []
            for name, old in (('opax-first', b'one\n'), ('opax-second', b'two\n')):
                diff = (f'--- a/node_modules/{name}/f.txt\n+++ b/node_modules/{name}/f.txt\n'
                        '@@ -1 +1 @@\n-' + old.decode() + '+new\n').encode()
                (patches / f'{name}.patch').write_bytes(diff)
                package = root / 'node_modules' / name; package.mkdir(parents=True)
                (package / 'package.json').write_text('{"version":"1.0.0"}')
                # The second package's hash matches the manifest but its file
                # content differs from what the hunk expects, so only the dry
                # run can catch it.
                (package / 'f.txt').write_bytes(old if name == 'opax-first' else b'other\n')
                manifest.append({'package': name, 'version': '1.0.0', 'patch': f'{name}.patch',
                                 'sha256': sha(diff),
                                 'files': [{'path': 'f.txt', 'before': sha(package.joinpath('f.txt').read_bytes()),
                                            'after': sha(b'new\n')}]})
            (patches / 'privacy-patches.json').write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError, 'refused: opax-second'):
                applicator.apply(root, patches)
            self.assertEqual((root / 'node_modules/opax-first/f.txt').read_bytes(), b'one\n')
            self.assertEqual((root / 'node_modules/opax-second/f.txt').read_bytes(), b'other\n')


if __name__ == '__main__':
    unittest.main()
