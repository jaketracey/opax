# Free GitHub iOS builds

`.github/workflows/ios-testflight.yml` is manual only, restricted to Jake in
`jaketracey/opax`, and serializes all runs through `ios-release` without cancelling
an in-progress release. It uses the standard `xcode-27` Apple Silicon runner.
The [runner-images table](https://github.com/actions/runner-images#available-images)
and [GA announcement](https://github.com/actions/runner-images/issues/15397)
confirm the label. Do not use `xcode-27-xlarge`: larger runners are paid, including
in public repos. The [image inventory](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md)
includes stable Xcode 27.2 (`27B52`), which the release script already allows.
The workflow selects that installation explicitly, since the image's default
Xcode can differ. Node is 24.21.0, matching the existing mobile gates.

## Land and dispatch

Merge the workflow PR into `main` before dispatching: GitHub requires a
`workflow_dispatch` file on the default branch. `--ref main` selects the workflow;
the separate `-f ref=...` selects the app checkout. The workflow's helper code is
checked out at `github.workflow_sha`, separately from the clean app checkout.
`main` currently has no mobile source tree and is not an app build ref.

TestFlight additionally requires the companion **ci/ios-asc-api** PR to be merged
into `ad/b78-int` (or cherry-picked into the app ref being released). The workflow
fails before accessing secrets if the selected app lacks `asc-api` support. No
source overlays, synthetic commits or clean-worktree exemptions are used.

Compile the current integration branch, without any secrets:

```sh
gh workflow run ios-testflight.yml --repo jaketracey/opax --ref main \
  -f ref=ad/b78-int -f mode=compile -f voice_mode=1
```

To compile the native Swift / ObjC++ changes in PR #584 before they merge:

```sh
gh workflow run ios-testflight.yml --repo jaketracey/opax --ref main \
  -f ref=ios/fade-bars-on-scroll -f mode=compile -f voice_mode=1 \
  -f expected_commit=e844da6041d999c6f8798e67a42c6c59317f0e2c
```

Compile checks that CocoaPods links `OpaxRootBar` and includes every Swift / ObjC++
source from that ref in its Sources build phases before running the unsigned
Release device build. It also runs all mobile Jest suites with three workers.

TestFlight requires the **full SHA that passed QA**, including the CI support
change. Obtain and review the SHA, then pass it explicitly; do not approve a
moving branch name. For example, after QA has approved `$APPROVED_SHA`:

```sh
gh workflow run ios-testflight.yml --repo jaketracey/opax --ref main \
  -f ref=ad/b78-int -f mode=testflight -f voice_mode=1 \
  -f expected_commit="$APPROVED_SHA"
```

Both modes accept `-f build_number=123` and `-f voice_mode=0`. Compile defaults to
build number 1. TestFlight queries ASC for the next build when omitted and retains
the existing refusal to upload a number older than ASC's next number. A supplied
expected SHA is checked in either mode, before installing dependencies; upload
also retains the script's exact-commit, clean-worktree and verified-IPA-hash checks.

## Secrets

Configure repository Actions secrets under Settings → Secrets and variables →
Actions. Compile uses none of these.

| Secret | Value |
| --- | --- |
| `ASC_KEY_ID` | App Store Connect **team** API key ID |
| `ASC_ISSUER_ID` | That team's issuer UUID |
| `ASC_KEY_P8` | Entire downloaded `.p8` PEM, with real newlines |
| `APPLE_TEAM_ID` | Apple Developer team ID used by the existing release script; distinct from the issuer UUID |
| `POSTHOG_CLI_API_KEY` (optional) | Personal key with `error_tracking:write` for OPAX project 507367 |
| `POSTHOG_CLI_HOST` (optional) | PostHog host if different from the CLI's US default |

Create a **team API key with the Admin role** for this signing workflow. An
upload-only App Manager key is insufficient for this runner's cloud-managed
distribution certificate/provisioning requirements. Apple's
[cloud certificate documentation](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/)
requires Account Holder or Admin for certificate management; its
[API key documentation](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)
explains team-key roles and says individual keys cannot use provisioning endpoints.
The account must have access to Certificates, Identifiers & Profiles and
cloud-managed distribution certificates, active membership, and accepted Apple
agreements. The app record and registered bundle ID must already exist.

`ASC_KEY_P8` is written under `$RUNNER_TEMP/opax-asc` with umask 077 (directory 700,
files 600). `ASC_KEY_PATH`, `ASC_KEY_ID`, and `ASC_ISSUER_ID` are exported under the
names the existing ASC helper reads. Private steps reload the private JSON record
after the public-environment boundary strips signing variables. No local Mac
`asc.env`, certificate export, `.p12`, keychain import or Apple ID login is needed.
Both Xcode archive and export retain `-allowProvisioningUpdates` and the three
`-authenticationKey*` flags, automatic signing and automatic export options.
Xcode manages signing assets and uses cloud-managed distribution signing at
export. The first signed run must establish end-to-end Apple access; local tests
do not prove Apple account permissions or a successful upload.

## Differences from the Mac path

| Area | Hosted runner |
| --- | --- |
| Signing source | Explicit `OPAX_SIGNING=asc-api`; private CI JSON/key under `RUNNER_TEMP` replaces the mode-600 Mac `~/.config/opax/asc.env`. Unset/default `local` keeps the original Mac path and Xcode arguments. |
| Xcode | `/Applications/Xcode_27.2.app`, rather than `/Applications/Xcode.app`; same stable-build allow-list and artifact Xcode verification. |
| Host admission | Shared-Mac capacity, build and simulator gate configuration is absent; the workflow logs why these admission controls are skipped on its isolated VM. GitHub concurrency serializes CI releases. |
| QA | Full `npm run qa` remains mandatory: offline release/privacy/lock/Android/simulator/retry/pass-record/lenient harness tests, design tokens, typecheck, lint, all mobile Jest suites, static QA, advisories and Android production JS export. The signing selector is removed only from QA's environment so offline tests use their synthetic local credentials. Pass-record reuse and TestFlight lenient mode are disabled. No QA stage is skipped by the CI switch. |
| Live device QA | `release-ios.sh` does not itself run live fixture-server, Duo or Maestro UI tests on either host. CI logs this explicitly and runs their offline harness self-tests. The approved commit remains a prerequisite; this workflow adds no claim of live UI/device coverage. |
| Release verification | Native configuration, signed archive verification, archived production JS policy, signed IPA verification, privacy scans, source-map checks, HEAD/clean-tree checks and exact verified-byte upload are retained. |
| Crash symbols | Optional `POSTHOG_CLI_API_KEY`; installs pinned CLI 0.20.0 when configured. Without it, the existing uploader logs its clean skip. Upload failure remains nonfatal as on the Mac. |
| Evidence retention | No artifact or cache upload at all. IPA, xcarchive, dSYMs, source maps, export options and all command/export logs stay on the ephemeral VM. Only status, commit and voice mode enter the text job summary. Local release evidence remains retained on the Mac. |

Signing runs with tracing disabled. Credentials arrive as `secrets.*`, which the
runner masks itself (every line of the .p8 included), and nothing prints them;
the release logger still scrubs signing output, and the existing export cleanup
still removes export options/distribution-log bundles. No signing or export log
is uploaded, even on failure. CI credentials are removed by an `always()` step.

## Validation

```sh
python3 -m unittest discover -s scripts/ci -p test_ios_dispatch.py
actionlint .github/workflows/ios-testflight.yml
shellcheck scripts/ci/ios-compile.sh
# In the companion app checkout (includes release_inputs/release_support tests):
cd mobile
python3 scripts/test-release-tooling.py
shellcheck -e SC1091 scripts/release-ios.sh
```

`.github/actionlint.yaml` adds the verified `xcode-27` label until actionlint's
built-in runner list catches up with runner-images. Its additional-labels setting
is named `self-hosted-runner`; this workflow still uses a GitHub-hosted runner.
