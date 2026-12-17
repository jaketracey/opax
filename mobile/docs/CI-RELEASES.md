# GitHub-hosted iOS releases

The manual iOS workflow and complete runbook live on `main`:
[docs/IOS-GITHUB-BUILDS.md](https://github.com/jaketracey/opax/blob/main/docs/IOS-GITHUB-BUILDS.md).
The workflow must be merged there before it can be dispatched. Its independent
app checkout must include this branch's CI signing support.

`OPAX_SIGNING=asc-api` explicitly selects GitHub Actions credential loading and
stable Xcode 27.2 (`27B52`). The workflow writes `credentials.json` and `AuthKey.p8`
under `$RUNNER_TEMP/opax-asc`, mode 600 in a mode-700 directory. Required secrets:
`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` and `APPLE_TEAM_ID`. Use an Admin **team**
API key with cloud-managed distribution/certificate access; an individual key
cannot use Apple's provisioning endpoints. Optional `POSTHOG_CLI_API_KEY` and
`POSTHOG_CLI_HOST` configure crash-symbol upload. See the main runbook for Apple's
role documentation and dispatch commands.

The local allow-list includes [Xcode 27.3 (27C47)](https://developer.apple.com/news/releases/)
released on 14 December 2026. The hosted runner still selects 27.2.

Unset/default `OPAX_SIGNING=local` retains the original local ASC file,
`/Applications/Xcode.app`, archive/export commands and QA behavior. Both modes
use automatic signing and API authentication on archive and export. No local
certificate import is required for CI; Xcode manages signing assets and uses
cloud-managed distribution signing at export.

The CI switch does not skip any QA or verification stage. QA receives no signing
selector, so offline tests continue to use their synthetic local credentials
instead of the enclosing release's real CI credentials. Shared-Mac host
admission gates are unconfigured on the isolated runner, with an explicit log
message. Live fixture/Duo/Maestro UI QA remains outside `release-ios.sh`; their
offline harness tests still run, and upload requires a QA-approved full commit
and explicit voice mode. CI publishes only a text status summary: no IPA,
archive, dSYM, source map, export option or command log is uploaded or cached.

Run `python3 scripts/test-release-tooling.py` from `mobile` for the existing
release_inputs/release_support coverage and the new CI signing tests. Install
the locked npm dependencies first: the verifier tests resolve the real Metro
policy and app.config.ts through Node.
