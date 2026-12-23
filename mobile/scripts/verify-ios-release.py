#!/usr/bin/env python3
"""Verify a signed OPAX archive app or exported IPA without disclosing signing IDs."""
import argparse
from functools import lru_cache
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import plistlib
import re
import struct
import socket
import subprocess
import sys
import tempfile
import zipfile
from urllib.parse import unquote, urlsplit

sys.dont_write_bytecode = True
from privacy_scan import scan as scan_binary_privacy
from release_support import (ANALYTICS_CONFIG, JS_CHUNK_ID, JS_SOURCE_MAP, PRIVATE_NAMES, ReleaseError,
                             load_credentials, matches, private_values, redact, scan_tracked)

GUARDS = (
    "Route is outside the public catalog allow-list",
    "Search requires one explicit non-bill catalog kind",
    "Cross-origin API requests are forbidden",
    "Redirects are not allowed for catalog data",
)
# PostHog is the one reviewed analytics SDK (docs/ANALYTICS.md): the JS SDK and
# its native crash plugin (scrubbed by its pinned privacy patch), sending to the
# embedded opax.com.au/ingest proxy. Every other SDK stays refused.
SDK_PATTERN = re.compile(rb"mixpanel|amplitude|segment\.com|(?-i:(?<![a-z]))sentry|appsflyer|"
                         rb"firebaseanalytics|appcenter|bugsnag|datadog|fbSDK|crashlytics|heapanalytics", re.I)
SHIPPED_FRAMEWORKS = {"ExpoModulesJSI.framework", "hermesvm.framework", "ExpoFont.framework",
                      "ExpoModulesCore.framework", "React.framework", "ReactNativeDependencies.framework",
                      "ExpoModulesWorklets.framework"}
ANALYTICS_HOSTS = {"segment.io", "segment.com", "segmentapis.com", "posthog.com", "mixpanel.com",
                   "amplitude.com", "sentry.io", "appsflyer.com", "adjust.com", "google-analytics.com",
                   "app-measurement.com", "crashlytics.com", "heap.io", "heapanalytics.com",
                   "appcenter.ms", "bugsnag.com", "datadoghq.com", "graph.facebook.com"}
# posthog-react-native's own strings: its default hosts, as bare constants the
# app overrides with ANALYTICS_CONFIG's host, and documentation links in its log
# messages. Any other PostHog URL (an endpoint path, a new host) is refused.
POSTHOG_SDK_HOSTS = {"us.i.posthog.com", "eu.i.posthog.com", "us-assets.i.posthog.com", "eu-assets.i.posthog.com"}
# Whole Hermes string entries that match SDK_PATTERN without being an SDK:
# posthog-core's list of bot user agents names Sentry's uptime monitor.
# Exact whole Hermes strings only: posthog-react-native's bot list entry, and
# react-native-svg's feFunc "amplitude" attribute (SVG filter spec). The
# Amplitude SDK is still refused by its hosts and any longer marker string.
SDK_PATTERN_EXEMPT = {b"sentryuptimebot", b"amplitude"}
POSTHOG_PACKAGES = {"node_modules/posthog-react-native", "node_modules/@posthog/core", "node_modules/@posthog/types",
                    "node_modules/@posthog/react-native-plugin"}
# ANALYTICS_CONFIG (release_support.py) is the one embedded analytics config.
# What analytics adds to the privacy manifest: not linked, not tracking, Analytics.
ANALYTICS_DATA_TYPES = ("ProductInteraction", "DeviceID")
# Anonymous crash and error reports: not linked, not tracking, App Functionality.
CRASH_DATA_TYPES = ("CrashData", "OtherDiagnosticData")
ROUTE_KEY = re.compile(r"\./[A-Za-z0-9_(),@%.\[\]/+~-]+\.(?:tsx?|jsx?)")
# Skia 2.6.2 reads Reanimated's package.json version, so Metro includes its
# pinned 4.5.1 sideEffects metadata. These eight exact dependency references
# are not Expo route keys. Never exempt an actual source route or a new path.
REANIMATED_METADATA_PATHS = {
    "./src/layoutReanimation/animationsManager.ts",
    "./lib/module/layoutReanimation/animationsManager.js",
    "./src/core.ts", "./lib/module/core.js",
    "./src/initializers.ts", "./lib/module/initializers.js",
    "./src/index.ts", "./lib/module/index.js",
}
# posthog-react-native 4.x reads the optional crash plugin's package.json for its
# version (dist/optional/OptionalPlugin.js), so Metro includes the pinned 2.13.0
# entry points. These exact dependency references are not Expo route keys either.
POSTHOG_PLUGIN_METADATA_PATHS = {
    "./src/index.tsx", "./lib/commonjs/index.js", "./lib/module/index.js",
    "./lib/typescript/commonjs/src/index.d.ts", "./lib/typescript/module/src/index.d.ts",
}
# Each exemption applies only while its package name and pinned version ship.
PINNED_METADATA = (
    (("react-native-reanimated", "4.5.1"), REANIMATED_METADATA_PATHS),
    (("@posthog/react-native-plugin", "2.13.0"), POSTHOG_PLUGIN_METADATA_PATHS),
)
PATH_TOKENS = re.compile(rb"[A-Za-z0-9_(),@%.\[\]/+~-]+")
HERMES_MAGIC = 0x1F1903C103BC1FC6
HERMES_HEADER_SIZE = 128
HERMES_FIELDS = ("fileLength", "globalCodeIndex", "functionCount", "stringKindCount", "identifierCount",
                 "stringCount", "overflowStringCount", "stringStorageSize", "bigIntCount", "bigIntStorageSize",
                 "regExpCount", "regExpStorageSize", "literalValueBufferSize", "objKeyBufferSize",
                 "objShapeTableCount", "numStringSwitchImms", "segmentID", "cjsModuleCount",
                 "functionSourceCount", "debugInfoOffset")
# Bytecode versions whose layout this reader knows (function header bytes).
# Any other version fails closed: check a shipped bundle before adding one.
HERMES_LAYOUTS = {98: {"function_header_size": 12}}
DEVELOPMENT_ROUTE = re.compile(r"workbench|source-destination|fixture|__tests__|\(dev\)|__dev|home-prototype|voice-bridge-test|test-screens", re.I)
DEVELOPMENT_PATHS = re.compile(rb"(?:src/app|app)/[^\x00\s\"']*(?:workbench|__tests__|fixtures?|\(dev\)|__dev|voice-bridge-test|test-screens)|"
                               rb"(?:src/)?test-screens/|ui-workbench|home-prototype|/__dev(?:/|\x00)", re.I)
SCENE_DELEGATE = "EXExpoAppSceneDelegate"
# Files under mobile/scripts/ that shape the shipped app (Metro reads the block
# list) are application inputs, not tooling, for artifact provenance.
APP_INPUTS_UNDER_SCRIPTS = {"mobile/scripts/production-block-list.json"}
VOICE_POLICY = json.loads((Path(__file__).resolve().parent.parent / "voice-production-policy.json").read_text())
# The App Privacy label for 1.0 (release/1.0/app-privacy.json, Community
# hidden): these seven types, all linked, none tracking, App Functionality only.
# IP addresses are Diagnostics (Jake, 10 October), not Other Data, and there is
# no Emails or Text Messages without Community. The policy must say the same.
LABEL_DATA_TYPES = ("EmailAddress", "UserID", "AudioData", "OtherUserContent", "ProductInteraction",
                    "SearchHistory", "OtherDiagnosticData")
@lru_cache(maxsize=1)
def location_purposes():
    """Read the approved app config through the CNG verifier, without prebuild."""
    root = Path(__file__).resolve().parent.parent
    result = subprocess.run(
        ["node", "--import", "tsx", "scripts/native-config.ts", "--location-purposes"],
        cwd=root, env={**os.environ, "OPAX_VARIANT": "production"},
        capture_output=True, text=True)
    require(result.returncode == 0, "approved location purpose strings loaded from app.config.ts")
    return json.loads(result.stdout)


def verify_location_info(info):
    require(all(info.get(key) == value for key, value in location_purposes().items()),
            "approved iPhone and iPad on-device location purpose strings")



def layout_probe_enabled(value=None):
    """The layout probe is for one measuring build: OPAX_LAYOUT_PROBE=1 at the
    release invocation, and the embedded config must say exactly the same."""
    value = os.environ.get("OPAX_LAYOUT_PROBE", "0") if value is None else value
    require(value in ("0", "1"), "OPAX_LAYOUT_PROBE must be 0 or 1")
    return value == "1"


def layout_probe_matches(config, enabled):
    extra = config["extra"]
    return extra.get("layoutProbe") is True if enabled else "layoutProbe" not in extra


def production_voice_enabled(value=None):
    value = os.environ.get("OPAX_PRODUCTION_VOICE", "1") if value is None else value
    require(value in ("0", "1"), "OPAX_PRODUCTION_VOICE must be 0 or 1")
    return value == "1"


def verify_voice_info(info, enabled):
    permissions = {k: v for k, v in info.items() if re.fullmatch(r"NS.*UsageDescription", k)}
    require("NSMotionUsageDescription" not in permissions, "unused motion purpose string absent")
    # Device-specific variants must be validated too, including embedded config.
    for key, value in location_purposes().items():
        if key in info:
            require(info[key] == value, "approved on-device location purpose string")
            permissions.pop(key, None)
    if enabled:
        require(permissions == {"NSMicrophoneUsageDescription": VOICE_POLICY["microphonePurpose"]},
                "approved microphone purpose string, no unshipped permissions")
        require(info.get("OPAXProductionVoiceEnabled") is True and
                info.get("OPAXVoiceConsentDefault") is False and
                info.get("OPAXVoiceAllowedRoutes") == VOICE_POLICY["routes"] + VOICE_POLICY["iosRoutes"],
                "production voice route allow-list and denied consent default")
    else:
        require(not permissions and not any(k in info for k in (
            "OPAXProductionVoiceEnabled", "OPAXVoiceConsentDefault", "OPAXVoiceAllowedRoutes")),
            "no purpose strings or native gates for unshipped voice")
    require("OPAXVoiceFixturePort" not in info, "production has no native fixture port")


def expected_privacy_types(voice_enabled):
    """Type -> (linked, purposes): analytics' unlinked Analytics types and crash
    reports' unlinked App Functionality types, merged with the voice label's
    linked App Functionality types when voice ships (each purpose once)."""
    function = "NSPrivacyCollectedDataTypePurposeAppFunctionality"
    expected = {"NSPrivacyCollectedDataType" + name: (False, ["NSPrivacyCollectedDataTypePurposeAnalytics"])
                for name in ANALYTICS_DATA_TYPES}
    expected.update({"NSPrivacyCollectedDataType" + name: (False, [function]) for name in CRASH_DATA_TYPES})
    if voice_enabled:
        for linked, names in ((True, VOICE_POLICY["linkedDataTypes"]), (False, VOICE_POLICY["unlinkedDataTypes"])):
            for name in names:
                key = "NSPrivacyCollectedDataType" + name
                was_linked, purposes = expected.get(key, (False, []))
                expected[key] = (was_linked or linked, list(dict.fromkeys([function, *purposes])))
    return expected


def verify_collected_types(manifest, voice_enabled):
    require(manifest.get("NSPrivacyTracking") is False and not manifest.get("NSPrivacyTrackingDomains"),
            "privacy manifest declares no tracking")
    entries = manifest.get("NSPrivacyCollectedDataTypes", [])
    expected = expected_privacy_types(voice_enabled)
    require(len(entries) == len(expected) and {e.get("NSPrivacyCollectedDataType") for e in entries} == set(expected),
            "privacy manifest collected types match the conservative production label; location not collected")
    for entry in entries:
        linked, purposes = expected[entry["NSPrivacyCollectedDataType"]]
        require(entry.get("NSPrivacyCollectedDataTypeLinked") is linked and
                entry.get("NSPrivacyCollectedDataTypeTracking") is False and
                entry.get("NSPrivacyCollectedDataTypePurposes") == purposes,
                "privacy type linkage, no tracking and the declared purposes")


def verify_voice_privacy(manifest):
    require(tuple(VOICE_POLICY["linkedDataTypes"]) == LABEL_DATA_TYPES and not VOICE_POLICY["unlinkedDataTypes"],
            "voice policy data types are the App Store privacy label's")
    verify_collected_types(manifest, True)
    reasons = manifest.get("NSPrivacyAccessedAPITypes", [])
    require(bool(reasons) and all(e.get("NSPrivacyAccessedAPITypeReasons") for e in reasons) and
            any(e.get("NSPrivacyAccessedAPIType") == "NSPrivacyAccessedAPICategoryUserDefaults" and
                "CA92.1" in e.get("NSPrivacyAccessedAPITypeReasons", []) for e in reasons),
            "existing required-reason entries retained, including UserDefaults CA92.1")


def verify_voice_bundle(body, enabled):
    strings = hermes_strings(body)
    if strings is None:
        strings = {token.decode("latin-1") for token in PATH_TOKENS.findall(body)}
    if enabled:
        require(("./talk.tsx" in strings or "./talk/index.tsx" in strings) and "./account/index.tsx" in strings and
                {"./account/sign-in.tsx", "./account/delete.tsx"} <= strings,
                "production voice requires Talk, Account, sign-in and deletion route keys")
        found, _ = markers_in_entries(body, ("talk-consent", "account-sign-in-start"))
        require(set(found) == {"talk-consent", "account-sign-in-start"}, "production voice ships real Talk and Account screens")
        found, _ = markers_in_entries(body, ("Talk to OPAX is not in this version of the app yet.",
                                            "Signing in is not in this version of the app yet."))
        require(not found, "production voice has no Talk or Account placeholder copy")
    else:
        require(not {"./account/sign-in.tsx", "./account/delete.tsx"} & strings,
                "voice-off production excludes sign-in and deletion routes")
    markers = ("voice-bridge-test", "Voice bridge fixture workbench", "example.invalid", "/__fixture/voice",
               "Fixture code:", "OPAX_VOICE_E2E", "DebugSyntheticEngineFactory", "DebugSilentAudioSession")
    found, _ = markers_in_entries(body, markers + (() if enabled else ("NSMicrophoneUsageDescription",)))
    require(not found, "no voice fixture or synthetic account material in production JS" +
            (f" (found {', '.join(found)})" if found else ""))


def url_hosts(body):
    for raw in re.findall(rb"https?://[^\x00\s\"'<>\\]+", body, re.I):
        try:
            host = urlsplit(raw.decode("utf-8", errors="replace")).hostname
            if host:
                yield unquote(host).lower().rstrip(".")
        except ValueError:
            continue


def has_loopback(body):
    if re.search(rb":89[0-9]{2}", body):
        return True
    for host in url_hosts(body):
        if host in {"localhost", "localhost.localdomain"} or host.endswith(".localhost"):
            return True
        try:
            address = ipaddress.ip_address(host.split("%")[0])
        except ValueError:
            try:
                # inet_aton normalizes abbreviated, integer, octal and hex IPv4;
                # it parses locally and never makes a DNS/network request.
                address = ipaddress.IPv4Address(socket.inet_aton(host))
            except OSError:
                continue
        if address.is_loopback or (isinstance(address, ipaddress.IPv6Address) and
                                  address.ipv4_mapped and address.ipv4_mapped.is_loopback):
            return True
    return False


def has_analytics(body):
    # Hermes packs adjacent/overlapping strings: ignoreAllLogs + ENTRY_EXIT
    # contains raw "sENTRY" without any Sentry string or SDK. Inspect the same
    # actual entries used by route/probe checks; malformed bytecode fails closed.
    strings = hermes_strings(body)
    entries = [body] if strings is None else [entry.encode("utf-8") for entry in strings]
    return any((bool(SDK_PATTERN.search(entry)) and entry not in SDK_PATTERN_EXEMPT) or any(
        (host == denied or host.endswith("." + denied)) and not posthog_sdk_string(entry, host)
        for host in url_hosts(entry) for denied in ANALYTICS_HOSTS) for entry in entries)


def posthog_sdk_string(entry, host):
    """posthog-react-native's default-host constants and its docs links only."""
    if host in POSTHOG_SDK_HOSTS:
        return entry == b"https://" + host.encode()
    if host == "posthog.com":
        return all(url.startswith(b"https://posthog.com/docs/")
                   for url in re.findall(rb"https?://[^\x00\s\"'<>\\]+", entry, re.I))
    return False


@lru_cache(maxsize=1)
def production_block_list():
    """Resolve Metro's actual rules, including inherited Expo exclusions."""
    env = {key: value for key, value in os.environ.items()
           if key not in (*PRIVATE_NAMES, "OPAX_INTERNAL_TESTER_EMAIL")}
    env.update(OPAX_VARIANT="production", EXPO_NO_TELEMETRY="1", EXPO_NO_DOTENV="1")
    result = subprocess.run(["node", "-e", """
const config = require('./metro.config.js');
const rules = [config.resolver.blockList].flat().filter(Boolean);
process.stdout.write(JSON.stringify(rules.map(rule => ({source: rule.source, flags: rule.flags}))));
"""], cwd=Path(__file__).resolve().parent.parent, env=env, capture_output=True, text=True)
    require(result.returncode == 0, "production Metro exclusions resolve successfully")
    rules = json.loads(result.stdout)
    require(isinstance(rules, list) and bool(rules), "production Metro exclusion list exists")
    patterns = []
    for rule in rules:
        require(isinstance(rule.get("source"), str) and isinstance(rule.get("flags"), str) and
                set(rule["flags"]) <= set("imsu"), "supported Metro exclusion expression")
        flags = re.ASCII
        for flag, value in (("i", re.I), ("m", re.M), ("s", re.S)):
            if flag in rule["flags"]:
                flags |= value
        try:
            patterns.append(re.compile(rule["source"], flags))
        except re.error as error:
            require(False, f"Metro exclusion expression /{rule['source']}/{rule['flags']} "
                           f"is not Python-compatible ({error}); rewrite it in the shared syntax")
    return tuple(patterns)


def shipping_source_keys(routes):
    # Model the production tree even when a tooling test uses a temporary tree.
    production_root = Path(__file__).resolve().parent.parent / "src/app"
    patterns = production_block_list()
    keys = set()
    for path in routes.rglob("*"):
        if not path.is_file() or path.suffix not in {".tsx", ".ts", ".jsx", ".js"}:
            continue
        relative = path.relative_to(routes)
        candidate = production_root / relative
        # Metro can block a directory itself, preventing traversal of its files.
        if not any(pattern.search(str(part)) for pattern in patterns
                   for part in (candidate, *candidate.parents)):
            keys.add("./" + relative.as_posix())
    return keys


def hermes_strings(body):
    """Every entry of a Hermes bytecode string table, or None if the body is not
    Hermes bytecode. Malformed tables and unknown versions fail closed."""
    if len(body) < 8 or struct.unpack_from("<Q", body)[0] != HERMES_MAGIC:
        return None
    require(len(body) >= HERMES_HEADER_SIZE, "Hermes bytecode header is truncated")
    version = struct.unpack_from("<I", body, 8)[0]
    layout = HERMES_LAYOUTS.get(version)
    require(layout is not None, f"shipped JS is Hermes bytecode version {version}; the verifier reads "
            f"only versions {sorted(HERMES_LAYOUTS)}")
    header = dict(zip(HERMES_FIELDS, struct.unpack_from("<20I", body, 32)))
    require(header["fileLength"] == len(body), "Hermes bytecode length matches its header")

    def align(offset):
        return (offset + 3) & ~3

    offset = align(HERMES_HEADER_SIZE + header["functionCount"] * layout["function_header_size"])
    kinds = offset
    offset = align(offset + 4 * header["stringKindCount"])
    offset = align(offset + 4 * header["identifierCount"])
    small = offset
    offset = align(offset + 4 * header["stringCount"])
    overflow = offset
    storage = align(offset + 8 * header["overflowStringCount"])
    end = storage + header["stringStorageSize"]
    require(end <= (header["debugInfoOffset"] or len(body)) <= len(body),
            "Hermes string storage lies within the bytecode")
    runs = struct.unpack_from(f"<{header['stringKindCount']}I", body, kinds)
    require(sum(run & 0x7FFFFFFF for run in runs) == header["stringCount"],
            "Hermes string kinds cover the whole string table")
    strings = set()
    for index in range(header["stringCount"]):
        entry = struct.unpack_from("<I", body, small + 4 * index)[0]
        utf16, start, length = entry & 1, (entry >> 1) & 0x7FFFFF, entry >> 24
        if length == 0xFF:
            require(start < header["overflowStringCount"], "Hermes overflow string index is valid")
            start, length = struct.unpack_from("<II", body, overflow + 8 * start)
        size = length * (2 if utf16 else 1)
        require(start + size <= header["stringStorageSize"], "Hermes string entries lie within string storage")
        raw = body[storage + start:storage + start + size]
        strings.add(raw.decode("utf-16-le", errors="replace") if utf16 else raw.decode("latin-1"))
    return strings


def markers_in_entries(body, markers):
    """Markers found inside actual Hermes entries, not overlapping raw string
    storage; plain JS is searched whole. Returns (found, entry count)."""
    strings = hermes_strings(body)
    found = [marker for marker in markers if (
        any(marker in entry for entry in strings) if strings is not None
        else marker.encode() in body)]
    return found, len(strings) if strings is not None else None


def verify_no_drawn_diagnostics(body):
    """Inspect actual Hermes entries, not overlapping raw string storage."""
    found, count = markers_in_entries(body, ("-drawn-", "testDrawnText", "drawnTextClipped"))
    require(not found, "no e2e drawn-line diagnostics in production JS" +
            (f" (found {', '.join(found)})" if found else ""))
    return count


# Launch arguments only e2e builds read: the welcome tour's
# (src/onboarding/launch-flag.e2e.ts) and Today's capture fixture
# (src/features/today/launch-fixture.ts; release bundles resolve
# launch-fixture.production.ts, which names none of them).
E2E_LAUNCH_FLAGS = (
    "OPAXWelcomeTour",
    "OPAXSeat",
    "OPAXEditionCache",
    "OPAXEditionAge",
    "OPAXWelcomeDeclined",
    "OPAXPlateDraw",
    "OPAXVicElection",
)


def verify_no_e2e_launch_flags(body):
    """Inspect actual Hermes entries, not overlapping raw string storage."""
    found, count = markers_in_entries(body, E2E_LAUNCH_FLAGS)
    require(not found, "no e2e launch arguments in production JS" +
            (f" (found {', '.join(found)})" if found else ""))
    return count


# Test IDs of the e2e source page (a blocked development route) and of the
# SourceLink preview that build 3 withdrew. The route name itself ships in the
# root layout, switched off at runtime, so only these IDs are refused.
E2E_SOURCE_PREVIEW_IDS = ("source-destination-url", "source-destination-scroll", "source-destination-ok")


def verify_no_source_preview_ids(body):
    found, count = markers_in_entries(body, E2E_SOURCE_PREVIEW_IDS)
    require(not found, "no e2e source preview test IDs in production JS" +
            (f" (found {', '.join(found)})" if found else ""))
    return count


# Strings only Community draws, throws or routes by (src/features/community,
# src/app/community). The 1.0 App Store build leaves Community on the web
# (release/1.0 age rating, communityHidden) and Metro blocks both folders.
COMMUNITY_MARKERS = ("Your display name and bio are public", "Community route refused", "./community/[view].tsx")


def verify_no_community(body):
    found, count = markers_in_entries(body, COMMUNITY_MARKERS)
    require(not found, "no Community screens, session or route in production JS" +
            (f" (found {', '.join(found)})" if found else ""))
    return count


def bundle_route_keys(body, routes):
    """Route keys are compared as whole strings: Hermes string-table entries, or
    whole tokens for plain JS. Hermes packs and overlaps its string storage, so
    raw bytes cannot tell "./talk.tsx" from "./talk.tsx.workbench.tsx"."""
    expected = shipping_source_keys(routes)
    strings = hermes_strings(body)
    if strings is None:
        strings = {token.decode("latin-1") for token in PATH_TOKENS.findall(body)}
    missing = sorted(expected - strings)
    require(bool(expected) and not missing, "every shipping Expo route key is present in shipped JS" +
            (f" (missing {', '.join(missing)})" if missing else ""))
    metadata = set().union(*(paths for pin, paths in PINNED_METADATA if set(pin) <= strings))
    unexpected = sorted(string for string in strings if ROUTE_KEY.fullmatch(string) and string not in expected
                        and not (string in metadata and not (routes / string).is_file()))
    development = sorted(key for key in expected if DEVELOPMENT_ROUTE.search(key))
    require(not unexpected and not development and not DEVELOPMENT_PATHS.search(body),
            "no unshipped, development or workbench route keys in shipped JS" +
            (f" (found {', '.join(unexpected + development)})" if unexpected or development else ""))
    return sorted(expected)


def no_voice_native_symbols(symbols):
    return not re.search(rb"OpaxVoiceCore|OpaxVoice|requestRecordPermission", symbols, re.I)


def no_camera_native_symbols(body):
    return not re.search(rb"AVCapture[A-Za-z0-9_]*", body)


def verify_no_camera_native_code(app):
    """Scan every Mach-O, including stripped Objective-C/Swift metadata."""
    scanned = []
    for path in sorted(p for p in app.rglob("*") if p.is_file()):
        with path.open("rb") as stream:
            magic = stream.read(4)
        if magic not in MACHO_HEADERS and magic not in FAT_HEADERS:
            continue
        require(no_camera_native_symbols(without_signature(path.read_bytes())),
                f"No camera capture references in Mach-O: {path.relative_to(app)}")
        scanned.append(str(path.relative_to(app)))
    require(bool(scanned), "Production app contains Mach-O code to scan")
    return scanned


MACHO_HEADERS = {b"\xcf\xfa\xed\xfe": ("<", 32), b"\xce\xfa\xed\xfe": ("<", 28),
                 b"\xfe\xed\xfa\xcf": (">", 32), b"\xfe\xed\xfa\xce": (">", 28)}
FAT_HEADERS = {b"\xca\xfe\xba\xbe": (">", 20), b"\xbe\xba\xfe\xca": ("<", 20),
               b"\xca\xfe\xba\xbf": (">", 32), b"\xbf\xba\xfe\xca": ("<", 32)}


def verify_no_voice_native_code(app):
    """Stripping removes symbols, not Swift metadata/provider registration bytes."""
    scanned = []
    for path in sorted(p for p in app.rglob("*") if p.is_file()):
        with path.open("rb") as stream:
            magic = stream.read(4)
        if magic not in MACHO_HEADERS and magic not in FAT_HEADERS:
            continue
        body = without_signature(path.read_bytes())
        verify_no_native_voice_fixtures(body)
        require(no_voice_native_symbols(body),
                f"No voice or microphone permission code in Mach-O: {path.relative_to(app)}")
        scanned.append(str(path.relative_to(app)))
    require(bool(scanned), "Production app contains Mach-O code to scan")
    return scanned


def verify_no_native_voice_fixtures(body):
    require(not any(marker in body for marker in (b"DebugSyntheticEngineFactory", b"DebugSilentAudioSession",
                b"OPAXVoiceFixturePort", b"example.invalid", b"/__fixture/voice", b"OPAXWelcomeTour")) and
            not re.search(rb":89[0-9]{2}", body),
            "no e2e voice implementation, accounts, relay or fixture ports in production Mach-O")


def verify_voice_native_code(app):
    """Require both statically linked pods, including stripped Swift metadata.
    Fixture implementations must not be compiled into any production Mach-O."""
    bodies = []
    for path in sorted(p for p in app.rglob("*") if p.is_file()):
        with path.open("rb") as stream:
            magic = stream.read(4)
        if magic not in MACHO_HEADERS and magic not in FAT_HEADERS:
            continue
        body = without_signature(path.read_bytes())
        verify_no_native_voice_fixtures(body)
        bodies.append(body)
    require(bool(bodies), "Production app contains Mach-O code to scan")
    for marker in (b"OpaxVoiceModule", b"OpaxVoiceCore", b"StoredVoiceConsent", VOICE_POLICY["consentKey"].encode(),
                   b"OPAXProductionVoiceEnabled", b"OPAXVoiceAllowedRoutes", b"requestRecordPermission"):
        require(any(marker in body for body in bodies), "production voice native code linked: " + marker.decode())


def scene_manifest_valid(info):
    manifest = info.get("UIApplicationSceneManifest", {})
    return (manifest.get("UIApplicationSupportsMultipleScenes") is False and
            manifest.get("UISceneConfigurations", {}).get("UIWindowSceneSessionRoleApplication") == [
                {"UISceneConfigurationName": "Default Configuration",
                 "UISceneDelegateClassName": "EXExpoAppSceneDelegate"}])


def scene_delegate_linked(executable):
    """The manifest's delegate class must be defined in the app executable itself,
    not merely named in a string or referenced from elsewhere."""
    result = subprocess.run(["/usr/bin/otool", "-oV", str(executable)], capture_output=True, text=True)
    require(result.returncode == 0, "otool reads the app executable's Objective-C metadata")
    section = ""
    for line in result.stdout.splitlines():
        if line.startswith("Contents of ("):
            section = line
        elif "__objc_classlist" in section and re.fullmatch(
                r"\s+name\s+0x[0-9a-fA-F]+\s+" + SCENE_DELEGATE + r"\s*", line):
            return True
    return False


def verify_source_map(app, evidence):
    """Crash report symbols: the archive step's composed Hermes source map sits
    beside the archive in the evidence folder, never in the app, and the
    recorded chunk ID is the one the shipped bundle reports."""
    shipped = sorted(str(p.relative_to(app)) for p in app.rglob("*") if p.is_file() and p.suffix.lower() == ".map")
    require(not shipped, "No source map inside the app: " + ", ".join(shipped))
    path = Path(evidence) / JS_SOURCE_MAP
    require(path.is_file(), "Hermes source map written beside the archive (" + JS_SOURCE_MAP + ")")
    try:
        source_map = json.loads(path.read_bytes())
    except ValueError:
        source_map = None
    require(isinstance(source_map, dict) and source_map.get("version") == 3 and bool(source_map.get("sources")) and
            bool(source_map.get("mappings")) and "x_hermes_function_offsets" in source_map,
            "Source map is React Native's composed Hermes map")
    chunk_path = Path(evidence) / JS_CHUNK_ID
    chunk_id = chunk_path.read_text().strip() if chunk_path.is_file() else ""
    require(bool(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", chunk_id)) and
            chunk_id.encode() in (app / "main.jsbundle").read_bytes(),
            "Recorded chunk ID is the one in the shipped bundle")


def framework_allowlist(app):
    frameworks = list(app.rglob("*.framework"))
    require({p.name for p in frameworks} == SHIPPED_FRAMEWORKS and
            all(p.parent == app / "Frameworks" for p in frameworks) and not list(app.rglob("*.dylib")),
            "native framework allowlist matches the shipped frameworks")


def no_app_extensions(app, info):
    return "NSExtension" not in info and not any(p.suffix.lower() == ".appex" for p in app.rglob("*"))


def nested_entitlements(app):
    """Executable bundles are signed; resource bundles must have no executable/signature."""
    details = []
    for path in sorted(p for p in app.rglob("*") if p.is_dir() and p.suffix in {".framework", ".bundle", ".app"}):
        require(path.suffix != ".app", "No nested application bundle")
        info_path = path / "Info.plist"
        info = plistlib.loads(info_path.read_bytes()) if info_path.exists() else {}
        require("NSExtension" not in info, "No app extension declaration")
        if info.get("CFBundleExecutable") or (path / "_CodeSignature").exists():
            command("/usr/bin/codesign", "--verify", "--strict", str(path))
            raw = command("/usr/bin/codesign", "-d", "--entitlements", ":-", str(path))
            entitlements = plistlib.loads(raw) if raw.strip() else {}
            require(not entitlements, "Every embedded code bundle has no entitlements")
        else:
            require(not any(p.suffix in {".entitlements", ".xcent"} for p in path.rglob("*")),
                    "Every resource bundle has no entitlement payload")
        details.append({"path": str(path.relative_to(app)), "entitlements": "none"})
    return details


def require(condition, description):
    if not condition:
        raise ReleaseError("FAIL " + description)


def command(*args):
    result = subprocess.run(args, capture_output=True)
    require(result.returncode == 0, f"{Path(args[0]).name} signing metadata command succeeded")
    return result.stdout


def without_signature(body):
    """Exclude only LC_CODE_SIGNATURE bytes; scan every other Mach-O byte."""
    magic = body[:4]
    if magic in FAT_HEADERS:
        endian, entry_size = FAT_HEADERS[magic]
        require(len(body) >= 8, "Valid fat Mach-O header")
        count = struct.unpack_from(endian + "I", body, 4)[0]
        table_end = 8 + count * entry_size
        require(count > 0 and table_end <= len(body), "Valid fat Mach-O architecture table")
        clean = bytearray(body)
        ranges = []
        for index in range(count):
            start, length = struct.unpack_from(endian + ("II" if entry_size == 20 else "QQ"),
                                              body, 8 + index * entry_size + 8)
            require(start >= table_end and length >= 28 and start + length <= len(body),
                    "Valid fat Mach-O slice boundary")
            require(body[start:start + 4] in MACHO_HEADERS, "Valid thin Mach-O slice")
            ranges.append((start, start + length))
            clean[start:start + length] = without_signature(body[start:start + length])
        ordered = sorted(ranges)
        require(all(left[1] <= right[0] for left, right in zip(ordered, ordered[1:])),
                "Non-overlapping fat Mach-O slices")
        return bytes(clean)
    if magic not in MACHO_HEADERS:
        return body
    endian, header_size = MACHO_HEADERS[magic]
    require(len(body) >= header_size, "Valid Mach-O header")
    count = struct.unpack_from(endian + "I", body, 16)[0]
    commands_end = header_size + struct.unpack_from(endian + "I", body, 20)[0]
    require(commands_end <= len(body), "Valid Mach-O load-command boundary")
    offset = header_size
    clean = bytearray(body)
    for _ in range(count):
        require(offset + 8 <= commands_end, "Valid Mach-O load command")
        kind, size = struct.unpack_from(endian + "II", body, offset)
        require(size >= 8 and offset + size <= commands_end, "Valid Mach-O load command")
        if kind == 0x1d:
            require(size == 16, "Valid Mach-O signature command")
            start, length = struct.unpack_from(endian + "II", body, offset + 8)
            require(start >= commands_end and length > 0 and start + length <= len(body),
                    "Valid Mach-O signature boundary")
            clean[start:start + length] = b"\0" * length
        offset += size
    require(offset == commands_end, "Complete Mach-O load commands")
    return bytes(clean)


def no_private_values(body, values, label, *, signing_team=False):
    for variable, value in values.items():
        if variable == "APPLE_TEAM_ID" and signing_team:
            continue
        require(not matches(body, value), f"{label}: no {variable}")


def verify_file_privacy(path, values, validated_profile):
    """The profile is exempt only after the caller validates its CMS and scope."""
    body = path.read_bytes()
    no_private_values(body, values, "App privacy", signing_team=True)
    team = values["APPLE_TEAM_ID"]
    if not matches(body, team):
        return False
    if path == validated_profile:
        return True
    content = without_signature(body)
    require(not matches(content, team), "Team ID absent outside Apple signing metadata")
    # A resource cannot exempt its bytes merely by imitating a Mach-O header.
    command("/usr/bin/codesign", "--verify", "--strict", str(path))
    display = subprocess.run(["/usr/bin/codesign", "-d", "--verbose=4", str(path)],
                             capture_output=True, text=True)
    require(display.returncode == 0 and f"TeamIdentifier={team}" in display.stderr.splitlines() and
            any(line.startswith(("Authority=Apple Distribution:", "Authority=Apple Development:"))
                for line in display.stderr.splitlines()),
            "Excluded signature belongs to the configured Apple signing team")
    return True


def verify_provenance(root, built_commit):
    """Rechecks may change tooling/docs, never the app inputs attributed to a build."""
    require(bool(re.fullmatch(r"[0-9a-f]{40}", built_commit)), "Full artifact commit SHA")
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=root).decode().strip()
    head = git("rev-parse", "HEAD")
    require(not git("status", "--porcelain", "--untracked-files=all"), "Clean verification worktree")
    ancestor = subprocess.run(["git", "merge-base", "--is-ancestor", built_commit, head], cwd=root,
                              capture_output=True)
    require(ancestor.returncode == 0, "Artifact commit is an ancestor of the verification commit")
    changes = git("diff", "--name-only", built_commit, head).splitlines()
    require(all((p.startswith("mobile/scripts/") and p not in APP_INPUTS_UNDER_SCRIPTS) or
                p in ("mobile/README.md", "docs/IOS-RELEASE.md") for p in changes),
            "Application inputs unchanged since artifact commit")
    print("PASS artifact provenance: original commit retained; application inputs unchanged")
    return head


def verify_app(app, args):
    results = []

    def check(condition, label):
        require(condition, label)
        if label not in results:
            results.append(label)
            print("PASS " + label)

    info = plistlib.loads((app / "Info.plist").read_bytes())
    check(info.get("CFBundleIdentifier") == "au.com.opax.app", "bundle ID")
    check(info.get("CFBundleShortVersionString") == args.version, "marketing version")
    check(info.get("CFBundleVersion") == args.build, "build number")
    check(info.get("MinimumOSVersion") == "18.4", "minimum iOS 18.4")
    check(scene_manifest_valid(info), "single-window Expo scene lifecycle")
    check(scene_delegate_linked(app / info["CFBundleExecutable"]),
          "Expo scene delegate class linked in the app executable")
    check(info.get("ITSAppUsesNonExemptEncryption") is False, "standard HTTPS encryption compliance")
    check("NSAppTransportSecurity" not in info, "no ATS exception")
    voice_enabled = production_voice_enabled()
    expected_permissions = location_purposes().copy()
    if voice_enabled:
        expected_permissions["NSMicrophoneUsageDescription"] = VOICE_POLICY["microphonePurpose"]
    check({k: v for k, v in info.items() if re.fullmatch(r"NS.*UsageDescription(?:~ipad)?", k)} == expected_permissions,
          "exact location purpose string; no other permissions" if not voice_enabled else
          "exact location and approved microphone purpose strings; no other permissions")
    check("location" not in info.get("UIBackgroundModes", []), "no background location mode")
    verify_voice_info(info, voice_enabled)
    check(True, "approved voice purpose/route/consent policy" if voice_enabled else
          "no purpose strings for unshipped voice features")
    privacy = plistlib.loads((app / "PrivacyInfo.xcprivacy").read_bytes())
    if voice_enabled:
        verify_voice_privacy(privacy)
        check(True, "production privacy types, no tracking, existing required reasons retained")
    else:
        verify_collected_types(privacy, False)
        check(True, "app privacy manifest: analytics and crash report types only, no collected location or tracking")
    binary_privacy = scan_binary_privacy(app,
        output=Path(args.output).with_name("privacy-scan-" + args.kind + ".json"),
        evidence_dir=Path(args.output).parent / ("privacy-symbols-" + args.kind))
    check(True, "all Mach-O privacy APIs have purpose strings and bundle/app required reasons; CoreMotion and Photos absent")
    check(info.get("DTXcodeBuild") == args.xcode_build, "archive uses the selected release Xcode")
    check(no_app_extensions(app, info), "no app extensions")
    framework_allowlist(app)
    check(True, "native framework allowlist matches the shipped frameworks")
    command("/usr/bin/codesign", "--verify", "--deep", "--strict", str(app))
    check(True, "code signatures valid")
    entitlements = plistlib.loads(command("/usr/bin/codesign", "-d", "--entitlements", ":-", str(app)))
    team = os.environ["APPLE_TEAM_ID"]
    app_identifier = team + ".au.com.opax.app"
    # Universal links (app.config.ts ios.associatedDomains): the one claimed
    # domain, and no other associated-domain service.
    domains = "com.apple.developer.associated-domains"
    allowed = {"application-identifier", "com.apple.developer.team-identifier",
               "keychain-access-groups", "get-task-allow", "beta-reports-active", domains}
    apple_signin = "com.apple.developer.applesignin"
    if voice_enabled:
        allowed.add(apple_signin)
        check(entitlements.get(apple_signin) == ["Default"], "Sign in with Apple for OPAX only")
    embedded_bundles = nested_entitlements(app)
    check(set(entitlements) <= allowed, "every bundle checked: no special app entitlements or embedded entitlements")
    check(entitlements.get(domains) == ["applinks:opax.com.au"],
          "associated domains: universal links to opax.com.au only")
    check(entitlements.get("application-identifier") == app_identifier and
          entitlements.get("com.apple.developer.team-identifier") == team and
          entitlements.get("keychain-access-groups", [app_identifier]) == [app_identifier],
          "signing entitlements match OPAX only")
    if args.kind == "distribution":
        check(entitlements.get("get-task-allow", False) is False, "distribution disallows debugger")
        check(entitlements.get("beta-reports-active") is True, "TestFlight beta entitlement")
    else:
        check(isinstance(entitlements.get("get-task-allow"), bool), "archive signing debug entitlement recorded")
    profile_path = app / "embedded.mobileprovision"
    require(profile_path.is_file(), "Embedded provisioning profile exists")
    profile = plistlib.loads(command("/usr/bin/security", "cms", "-D", "-i", str(profile_path)))
    profile_identifier = profile["Entitlements"].get("application-identifier")
    profile_app_matches = profile_identifier == app_identifier or (
        args.kind == "archive" and profile_identifier == team + ".*" and
        profile["Entitlements"].get("get-task-allow") is True)
    check(profile.get("TeamIdentifier") == [team] and profile_app_matches,
          "provisioning profile belongs to OPAX and the configured team")
    if args.kind == "distribution":
        check(not profile.get("ProvisionedDevices") and not profile.get("ProvisionsAllDevices") and
              profile["Entitlements"].get("get-task-allow", False) is False,
              "App Store distribution profile")
    bundle = (app / "main.jsbundle").read_bytes()
    check(all(marker.encode() in bundle for marker in GUARDS), "shipped catalog/origin/redirect guards")
    check(not has_loopback(bundle), "no normalized loopback or fixture origin in shipped JS")
    verify_no_drawn_diagnostics(bundle)
    check(True, "no e2e drawn-line diagnostics in production Hermes string entries")
    verify_no_source_preview_ids(bundle)
    check(True, "no e2e source preview test IDs in production Hermes string entries")
    verify_no_e2e_launch_flags(bundle)
    check(True, "no e2e launch arguments in production Hermes string entries")
    verify_no_community(bundle)
    check(True, "no Community screens, session or route in production Hermes string entries")
    route_keys = bundle_route_keys(bundle, Path("src/app"))
    check(True, "every shipping Expo route key is present in shipped JS")
    check(True, "no unshipped, development or workbench route keys in shipped JS")
    verify_voice_bundle(bundle, voice_enabled)
    verify_source_map(app, Path(args.output).parent)
    check(True, "composed Hermes source map and chunk ID kept beside the archive; no source map in the app")
    verify_no_camera_native_code(app)
    check(True, "no AVCapture references in any production Mach-O")
    if voice_enabled:
        verify_voice_native_code(app)
        check(True, "both voice pods, permission and denied-by-default consent store linked; no native fixtures")
        check(True, "Talk and Account routes present")
    else:
        verify_no_voice_native_code(app)
        check(True, "no OpaxVoiceCore, OpaxVoice or microphone permission code in any production Mach-O")
    configs = list(app.rglob("app.config"))
    check(bool(configs), "embedded Expo config exists")
    probe_enabled = layout_probe_enabled()
    for path in configs:
        config = json.loads(path.read_bytes())
        check((config["extra"].get("productionVoiceEnabled") is True) == voice_enabled,
              "embedded production voice switch matches the release invocation")
        check(layout_probe_matches(config, probe_enabled),
              "layout probe " + ("ON (OPAX_LAYOUT_PROBE=1): a measuring build, not for the store"
                                 if probe_enabled else "absent from the embedded config"))
        verify_location_info(config["ios"]["infoPlist"])
        verify_voice_info(config["ios"]["infoPlist"], voice_enabled)
        if voice_enabled:
            check(config["extra"].get("voiceConsentDefault") is False, "embedded consent is denied by default")
            check(config["extra"].get("supportPageAvailable") is True, "published support page enabled for answer reports")
        check(config["extra"]["variant"] == "production" and
              config["extra"]["apiOrigin"] == "https://opax.com.au" and
              config["extra"]["appBuild"] == args.build and
              config["ios"]["buildNumber"] == args.build and
              "NSAppTransportSecurity" not in config["ios"]["infoPlist"],
              "embedded production OPAX origin, config and build number")
        # Analytics' app_version and the API User-Agent read these, so they
        # must be the archive's own CFBundleShortVersionString.
        check(config.get("version") == args.version and
              config["extra"].get("appVersion") == args.version,
              "embedded version and User-Agent version match the marketing version")
        check(config["extra"].get("analytics") == ANALYTICS_CONFIG,
              "analytics sends only to the opax.com.au/ingest proxy with the public project token")
        check(config.get("updates", {}).get("enabled") is False, "OTA updates disabled")
        check(config["extra"].get("router", {}).get("sitemap") is False,
              "Expo debugging sitemap route disabled in embedded runtime config")
        check(len(config["extra"]["fontAcknowledgements"]) == 2 and
              all("SIL OPEN FONT LICENSE" in f["notice"] for f in config["extra"]["fontAcknowledgements"]),
              "bundled font licence notices")
    lock = json.loads(Path("package-lock.json").read_bytes())
    check({p for p in lock["packages"] if re.search(r"posthog", p, re.I)} == POSTHOG_PACKAGES,
          "PostHog is the reviewed JS SDK and native crash plugin only: no replay or other PostHog package")
    check(not re.search(r"node_modules/(?:@sentry/|@amplitude/|@segment/|@react-native-firebase/|"
                        r"firebase(?:/|$)|mixpanel|appcenter|react-native-appsflyer|"
                        r"react-native-adjust|expo-tracking-transparency|expo-insights|@bugsnag/|"
                        r"bugsnag|@datadog/|datadog|react-native-fbsdk|@facebook/)",
                        "\n".join(lock["packages"]), re.I), "no other analytics SDK dependencies")
    check(not has_analytics(bundle), "no other analytics SDK markers or analytics hosts in shipped JS")
    files = [p for p in app.rglob("*") if p.is_file()]
    team_in_metadata = False
    values = private_values()
    for path in files:
        no_private_values(str(path.relative_to(app)).encode(), values, "App file names")
        team_in_metadata = verify_file_privacy(path, values, profile_path) or team_in_metadata
    check(True, "credential key path, key ID and issuer ID absent from app")
    check(True, "team ID absent from app content outside validated Apple signing metadata")
    display = subprocess.run(["/usr/bin/codesign", "-d", "--verbose=4", str(app)], capture_output=True, text=True).stderr
    authority = next((line.removeprefix("Authority=") for line in display.splitlines()
                      if line.startswith("Authority=")), "unknown")
    authority = re.sub(r"\s*\([^)]*\)\s*$", "", authority)
    cert_type = "distribution" if "Distribution" in authority else "development"
    check(authority != "unknown" and (args.kind != "distribution" or cert_type == "distribution"),
          "signing certificate identity and type available")
    with tempfile.TemporaryDirectory(dir=Path(args.output).parent) as directory:
        prefix = str(Path(directory) / "certificate")
        command("/usr/bin/codesign", "-d", "--extract-certificates=" + prefix, str(app))
        fingerprint = hashlib.sha1(Path(prefix + "0").read_bytes()).hexdigest().upper()
        identities = command("/usr/bin/security", "find-identity", "-v", "-p", "codesigning").decode()
        local = fingerprint in identities
    signing = {"identity_name": redact(authority), "identity_type": cert_type,
               "source": "local" if local else "cloud-managed"}
    print(f"Signing: {signing['source']} {cert_type}; {signing['identity_name']}")
    return {"commit": args.commit, "version": args.version, "build": args.build,
            "kind": args.kind, "production_voice_enabled": voice_enabled, "checks": results, "signing": signing,
            "binary_privacy": binary_privacy, "bundle_route_keys": route_keys, "embedded_bundles_checked": embedded_bundles,
            "team_id_in_required_signing_metadata": team_in_metadata}


def main():
    if "--location-only" in sys.argv:
        parser = argparse.ArgumentParser(description="Verify location prompts without a native build")
        parser.add_argument("--location-only", type=Path, required=True)
        args = parser.parse_args()
        try:
            verify_location_info(json.loads(args.location_only.read_text()))
            print("PASS release iPhone and iPad location purpose strings")
        except (ReleaseError, OSError, ValueError) as error:
            raise SystemExit(str(error))
        return
    # Shared offline Hermes-aware route/fixture gate used by qa-static. It
    # intentionally needs no signing credentials and performs no network I/O.
    if "--bundle-only" in sys.argv:
        parser = argparse.ArgumentParser()
        parser.add_argument("--bundle-only", type=Path, required=True)
        args = parser.parse_args()
        try:
            body = args.bundle_only.read_bytes()
            verify_voice_bundle(body, production_voice_enabled())
            print("PASS production voice bundle policy")
            verify_no_community(body)
            print("PASS production bundle has no Community")
        except (ReleaseError, OSError, ValueError) as error:
            raise SystemExit(str(error))
        return
    if "--privacy-only" in sys.argv:
        parser = argparse.ArgumentParser()
        parser.add_argument("--privacy-only", type=Path, required=True)
        parser.add_argument("--privacy-output", type=Path)
        parser.add_argument("--privacy-evidence", type=Path)
        args = parser.parse_args()
        try:
            report = scan_binary_privacy(args.privacy_only, output=args.privacy_output, evidence_dir=args.privacy_evidence)
            print(f"PASS binary privacy scan: {len(report['binaries'])} binaries, {len(report['manifests'])} manifests; CoreMotion and Photos absent")
        except (ReleaseError, OSError, ValueError) as error:
            raise SystemExit(str(error))
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--kind", choices=["archive", "distribution"], required=True)
    for field in ("version", "build", "commit", "xcode-build", "output"):
        parser.add_argument("--" + field, required=True)
    args = parser.parse_args()
    try:
        load_credentials()
        require((Path(args.output).parent / "commit.txt").read_text().strip() == args.commit,
                "Release evidence commit matches verification provenance")
        root = subprocess.check_output(["git", "rev-parse", "--show-toplevel"]).decode().strip()
        verification_commit = verify_provenance(root, args.commit)
        scan_tracked(root)
        if args.path.suffix == ".ipa":
            values = private_values()
            no_private_values(args.path.read_bytes(), values, "IPA container", signing_team=True)
            with tempfile.TemporaryDirectory(dir=Path(args.output).parent) as directory:
                with zipfile.ZipFile(args.path) as archive:
                    no_private_values(archive.comment, values, "IPA ZIP comment")
                    names = set()
                    for item in archive.infolist():
                        require(not any(p.lower().endswith(".appex") for p in Path(item.filename).parts),
                                "No app extension anywhere in IPA")
                        require(item.filename not in names, "Unique IPA entries")
                        names.add(item.filename)
                        no_private_values(item.filename.encode(), values, "IPA entry names")
                        no_private_values(item.comment + item.extra, values, "IPA entry metadata")
                        require(not item.filename.startswith("/") and ".." not in Path(item.filename).parts,
                                "Safe IPA entry")
                        no_private_values(archive.read(item), values, "IPA content", signing_team=True)
                    archive.extractall(directory)
                apps = list((Path(directory) / "Payload").glob("*.app"))
                require(len(apps) == 1, "Exactly one app in IPA")
                for path in Path(directory).rglob("*"):
                    if path.is_file() and not path.is_relative_to(apps[0]):
                        no_private_values(path.read_bytes(), values, "IPA content outside the validated app")
                print("PASS IPA container, entry metadata and content outside the app: no private values")
                evidence = verify_app(apps[0], args)
                evidence["checks"].append("IPA container, entry metadata and content outside the app: no private values")
            evidence["ipa_sha256"] = hashlib.sha256(args.path.read_bytes()).hexdigest()
            evidence["ipa_bytes"] = args.path.stat().st_size
        else:
            evidence = verify_app(args.path, args)
        evidence["verification_commit"] = verification_commit
        evidence["checks"].extend(["tracked files contain no private values",
                                   "original artifact commit retained; application inputs unchanged"])
        Path(args.output).write_text(json.dumps(evidence, indent=2) + "\n")
    except (ReleaseError, OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        raise SystemExit(redact(str(error)))


if __name__ == "__main__":
    main()
