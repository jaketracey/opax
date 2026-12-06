#!/usr/bin/env node
// Offline fixed-sample payload audit. Fixture regeneration reads immutable git
// objects, never the working tree's annual-report implementation or data.
// Audit: node scripts/audit_remuneration_payload.mjs --out payload-audit.json
// Regenerate: node scripts/audit_remuneration_payload.mjs --generate-baseline
// A historical regression can be reproduced with --head-commit COMMIT.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../portal/package.json', import.meta.url));
const { build } = require('esbuild');
export const BASELINE_COMMIT = '711fc5767a420bef1a22c87f420d80d8cdd2f58f';
export const FIXTURE = new URL('../portal/test/fixtures/remuneration-payload-main.json', import.meta.url);
// Check canonical callTool data against Ask's 16 KiB ceiling. The private
// research-loop envelope and MCP transport are outside this audit.
export const DATA_CAP_BYTES = 16_384;
export const BODIES = [
  ['NFSA', 'National Film and Sound Archive of Australia'],
  ['Defence', 'Department of Defence'],
  ['RBA', 'Reserve Bank of Australia'],
  ['CSIRO', 'Commonwealth Scientific and Industrial Research Organisation'],
  ['ASPI', 'Australian Strategic Policy Institute Ltd'],
  ['IBA', 'Indigenous Business Australia'],
  ['DPS', 'Department of Parliamentary Services'],
  ['CSC', 'Commonwealth Superannuation Corporation (CSC)'],
  ['AWM', 'Australian War Memorial'],
  ['APVMA', 'Australian Pesticides and Veterinary Medicines Authority (APVMA)'],
  ['DFAT', 'Department of Foreign Affairs and Trade'],
  ['ILSC', 'Indigenous Land and Sea Corporation'],
  ['NTAIC', 'Northern Territory Aboriginal Investment Corporation'],
  ['FWO', 'Office of the Fair Work Ombudsman'],
  ['CASA', 'Civil Aviation Safety Authority'],
  ['NAIF', 'Northern Australia Infrastructure Facility'],
];
export const YEARS = Array.from({ length: 8 }, (_, i) => `${2018 + i}-${String(19 + i)}`);
export const VIEWS = ['remuneration', 'bands'];
// Freeze both the handler and its actual validation/canonicalisation wrapper,
// plus the direct helpers used by these explicitly scoped Commonwealth calls.
const SOURCE_PATHS = [
  'portal/src/tools/annual-reports.ts', 'portal/src/tools/index.ts',
  'portal/src/tools/published-records.ts', 'portal/src/tools/record-common.ts',
  'portal/src/tools/types.ts', 'portal/src/tools/identifiers.ts',
  'portal/src/tools/agency-reports.ts', 'portal/src/tools/mcp-listing.ts',
  'portal/src/ask-remuneration.ts', 'portal/src/body-remits.ts',
];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 64 * 1024 * 1024 });
const immutableCommit = ref => git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).toString().trim();
const bytes = value => Buffer.byteLength(JSON.stringify(value));

function gitFiles(commit) {
  const cache = new Map();
  return path => {
    if (!cache.has(path)) cache.set(path, git('show', `${commit}:${path}`));
    return cache.get(path);
  };
}

export function sampleArguments() {
  return BODIES.flatMap(([key, body]) => YEARS.flatMap(year => VIEWS.map(view => ({
    key: `${key}:${year}:${view}`, args: { view, body, year },
  }))));
}

export async function createCaller(commit = null) {
  const readGit = commit ? gitFiles(immutableCommit(commit)) : null;
  const frozen = readGit ? new Map(SOURCE_PATHS.map(path => [path, readGit(path)])) : new Map();
  const compiled = await build({
    stdin: { contents: "export { callTool } from './src/tools/index';", resolveDir: resolve(root, 'portal') },
    bundle: true, write: false, platform: 'node', format: 'esm',
    plugins: readGit ? [{ name: 'frozen-remuneration-main', setup(builder) {
      builder.onLoad({ filter: /\.(?:ts|js)$/ }, args => {
        const path = relative(root, args.path).replaceAll('\\', '/');
        const contents = frozen.get(path);
        return contents ? { contents: contents.toString(), loader: path.endsWith('.ts') ? 'ts' : 'js', resolveDir: dirname(args.path) } : undefined;
      });
    } }] : [],
  });
  const { callTool } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const assets = new Map();
  const asset = async path => {
    if (!/^\/annual-reports\/(?:index|remuneration-\d{4}-\d{2})\.json$/.test(path)) throw Error(`Unexpected asset: ${path}`);
    if (!assets.has(path)) {
      const file = 'portal/public' + path;
      assets.set(path, JSON.parse((readGit ? readGit(file) : await readFile(resolve(root, file))).toString()));
    }
    return assets.get(path);
  };
  return { call: (args, ask) => callTool({ asset, origin: 'https://opax.test' }, 'annual_reports', args, ask),
    provenance: readGit ? () => ({
      commit: immutableCommit(commit),
      source_files: Object.fromEntries(SOURCE_PATHS.map(path => [path, { sha256: sha256(readGit(path)), bytes: readGit(path).length }])),
      public_files: Object.fromEntries(['index.json', ...YEARS.map(year => `remuneration-${year}.json`)].map(name => {
        const path = 'portal/public/annual-reports/' + name;
        return [path, { sha256: sha256(readGit(path)), bytes: readGit(path).length }];
      })),
    }) : null };
}

export async function generateBaseline(commit = BASELINE_COMMIT) {
  const { call, provenance } = await createCaller(commit);
  const cases = [];
  for (const sample of sampleArguments()) {
    const expected = {};
    for (const [mode, ask] of [['mcp', false], ['ask', true]]) {
      const result = await call(sample.args, ask);
      if (result.error) throw Error(`${sample.key} ${mode}: ${result.error}`);
      expected[mode] = { rows: result.rows.length, bytes: bytes(result) };
    }
    cases.push({ ...sample, expected });
  }
  return { schema: 1, baseline: { ...provenance(), tool: 'annual_reports',
    method: 'Frozen git handler, callTool wrapper and direct helpers; cached public assets from the same commit. Other tool modules are unused by this fixed Commonwealth sample.',
    default_limit: 5, arguments: cases.length, calls: cases.length * 2, data_cap_bytes: DATA_CAP_BYTES,
    scope: 'Canonical callTool data in Ask and MCP modes; excludes private research-loop and MCP transport envelopes.' }, cases };
}

export async function auditPayload(fixture, { commit = null, onResult } = {}) {
  const { call } = await createCaller(commit);
  const failures = [], measurements = [];
  for (const sample of fixture.cases) {
    const results = {};
    for (const [mode, ask] of [['mcp', false], ['ask', true]]) {
      const result = await call(sample.args, ask);
      const measured = { key: sample.key, mode, baseline_rows: sample.expected[mode].rows,
        rows: result.rows.length, bytes: bytes(result) };
      measurements.push(measured);
      if (result.error) failures.push({ ...measured, reason: result.error });
      if (measured.rows < measured.baseline_rows) failures.push({ ...measured, reason: 'fewer_rows_than_main' });
      if (measured.bytes > DATA_CAP_BYTES) failures.push({ ...measured, reason: 'canonical_data_exceeds_16_kib' });
      results[mode] = result;
      if (onResult) onResult(sample, mode, result, measured);
    }
    if (JSON.stringify(results.ask) !== JSON.stringify(results.mcp)) failures.push({ key: sample.key, reason: 'ask_mcp_payloads_differ' });
  }
  return { baseline_commit: fixture.baseline.commit, head: commit ?? 'working_tree', arguments: fixture.cases.length,
    calls: measurements.length, failures, max_bytes: Math.max(...measurements.map(m => m.bytes)),
    measurements, scope: fixture.baseline.scope };
}

async function main(args) {
  const value = flag => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1]; };
  const fixturePath = value('--fixture') || FIXTURE;
  if (args.includes('--generate-baseline')) {
    const baseline = await generateBaseline(value('--baseline-commit') || BASELINE_COMMIT);
    await writeFile(fixturePath, JSON.stringify(baseline, null, 2) + '\n');
    console.log(JSON.stringify({ baseline_commit: baseline.baseline.commit, arguments: baseline.baseline.arguments, calls: baseline.baseline.calls }));
    return;
  }
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
  const result = await auditPayload(fixture, { commit: value('--head-commit') });
  if (value('--out')) await writeFile(value('--out'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ arguments: result.arguments, calls: result.calls, failures: result.failures.length,
    row_regressions: result.failures.filter(f => f.reason === 'fewer_rows_than_main').length, max_bytes: result.max_bytes }));
  process.exitCode = result.failures.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
