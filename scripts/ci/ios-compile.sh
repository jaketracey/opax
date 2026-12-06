#!/usr/bin/env bash
# Run from the selected checkout's mobile directory. No signing credentials.
set -euo pipefail
umask 077
export OPAX_BUILD_NUMBER=${OPAX_CI_BUILD_NUMBER:-1}
python3 - <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, 'scripts')
from release_inputs import dependency_command
import subprocess
subprocess.run(dependency_command(Path.cwd()), check=True)
PY
python3 scripts/apply-privacy-patches.py
node node_modules/@shopify/react-native-skia/scripts/install-libs.js
./node_modules/.bin/expo prebuild --platform ios --clean --no-install
pod install --project-directory=ios
./node_modules/.bin/tsx scripts/native-config.ts
python3 - <<'PY'
from pathlib import Path
import re
lock = Path('ios/Podfile.lock').read_text()
if not re.search(r'^  - OpaxRootBar \(', lock, re.M):
    raise SystemExit('Compile refused: OpaxRootBar was not linked by CocoaPods.')
project = Path('ios/Pods/Pods.xcodeproj/project.pbxproj').read_text()
sources = [p for p in Path('modules/opax-root-bar/ios').rglob('*')
           if p.suffix in {'.swift', '.m', '.mm', '.cpp', '.cc'}]
if not sources or any(f'{p.name} in Sources' not in project for p in sources):
    raise SystemExit('Compile refused: root bar native sources are missing from the Pods build phases.')
print(f'Compiling all {len(sources)} OpaxRootBar Swift / Objective-C++ sources from this app ref.')
PY
# A generic device build compiles every linked native module, including the
# Swift / ObjC++ in modules/opax-root-bar; it does not produce an IPA/archive.
xcodebuild -jobs 3 -workspace ios/OPAX.xcworkspace -scheme OPAX \
  -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath "$RUNNER_TEMP/opax-compile" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
# Jest runs after the native compile so a slow runner can't hide the compile
# result. The hosted runner is several times slower than the Macs: run 47520264911
# took 26 min and 16 suites hit Jest's 5 s default timeout. Use the app's retry
# wrapper and its own maxWorkers, with a CI-only default timeout.
npm test -- --testTimeout=30000
