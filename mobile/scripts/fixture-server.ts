import followFixture from './fixtures/follows-50.json';
import { vicElectionFixture } from './vic-election-fixture';
// Offline, data-only server. No Worker import, proxy, fetch, email or model path.
import { createVoiceFixture } from './voice-fixture';
import { divisionsFixture, divisionsPath } from './divisions-fixture';
import { PEOPLE_FIRSTS_PATH } from '../src/api/people-firsts';
import { sittingDaysPath } from '../src/features/today/sitting';
import { reportsFixture } from './reports-fixture';
import { exploreFixture } from './explore-fixture';
import { askFixture } from './ask-fixture';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import snapshot from './fixture-snapshot.json';
import directorySnapshot from './fixtures/directory-snapshot.json';
import recordFixtures from './fixtures/records/contracts.json';
import {
  assertAllowedPath,
  editionPath,
  type CatalogKind,
} from '../src/api/policy';
import { assertPortraitPath } from '../src/api/portrait-policy';
import { isYearPicturePath } from '../src/api/year-picture-policy';
import { fixtureBytes, responseBytes } from '../tests/fixture-bytes';
import { catalogSearchRows } from '../src/api/catalog-search';
import { searchFixture, searchResourceFixture } from './search-fixture';
import { onThisDayAnswer, onThisDayLogLine } from './on-this-day-fixture';
import {
  decodeEdition,
  decodePay,
  decodeExpenses,
  decodeInterest,
  decodeRecentInterests,
} from '../src/api/catalogs';
import type {
  Roster,
  PeopleCatalog,
  Manifest,
  CatalogRecord,
} from '../src/api/catalogs';
let port = Number(process.env.OPAX_FIXTURE_PORT ?? 8910);
if (!Number.isInteger(port) || (port !== 0 && (port < 8900 || port > 8999)))
  throw new Error(
    'Fixture port must be 8900–8999 or 0 (OS-assigned loopback port)',
  );

// W13 edition reader: the pinned production response, served verbatim with
// the Worker's validators (appRead). OPAX_FIXTURE_EDITION picks the journal:
// - pinned: the edition is posted;
// - absent: no edition is posted (404 edition_not_published), journey 13b;
// - withdrawn: the edition is served until the app revalidates it (a
//   conditional GET, as a pull to refresh sends), then 404 from then on, as
//   when the posted edition goes, journey 13c. Unconditional launches,
//   including e2e.sh's warm-up, cannot withdraw it early.
// - politician: a parliamentarian's edition, for Today's party-coloured
//   front page (scripts/fixtures/edition-politician.json). It is the 6 Oct
//   2026 Alex Hawke post as the build-4 Today showed it (text and source
//   rows verbatim), with its slides rebuilt by portal/src/daily-post.ts's
//   rules from those figures and the pinned roster row (pid 10290). Its
//   third topic label was not shown, so it is left out, not guessed.
const editionModes = ['pinned', 'absent', 'withdrawn', 'politician'];
const editionMode = process.env.OPAX_FIXTURE_EDITION ?? 'pinned';
if (!editionModes.includes(editionMode))
  throw new Error('OPAX_FIXTURE_EDITION must be pinned, absent or withdrawn');
// Local follows (journey 26). OPAX_FIXTURE_DATA picks the catalogs:
// - pinned: the pinned bytes, as always;
// - changed: one declaration and one bill stage move on, as after a nightly
//   refresh, once the app revalidates either changed file (a conditional GET,
//   as a pull to refresh sends). Until then both are served pinned with a
//   day's max-age, so no expiry mid-journey revalidates them early. The
//   bumps are synthetic: Anthony Albanese's register index count (28 to 29)
//   and the Ending Financial Abuse bill's status (before parliament to
//   passed, as at 1 October 2026). Never used outside this mode.
const dataModes = ['pinned', 'changed'];
const dataMode = process.env.OPAX_FIXTURE_DATA ?? 'pinned';
if (!dataModes.includes(dataMode))
  throw new Error('OPAX_FIXTURE_DATA must be pinned or changed');
const rosterMode = process.env.OPAX_FIXTURE_ROSTER ?? 'pinned';
if (!['pinned', 'null-optional', 'vacant'].includes(rosterMode))
  throw new Error(
    'OPAX_FIXTURE_ROSTER must be pinned, null-optional or vacant',
  );
if (!['on', 'off'].includes(process.env.OPAX_FIXTURE_VIC_ELECTION ?? 'on'))
  throw new Error('OPAX_FIXTURE_VIC_ELECTION must be on or off');
const files = new Map<string, Buffer>();
for (const [path, body] of Object.entries(recordFixtures.responses)) {
  if (path === '/api/search') continue;
  assertAllowedPath(path);
  files.set(path, Buffer.from(JSON.stringify(body)));
}
const pinnedBytes = fixtureBytes(snapshot);
const directoryBytes = fixtureBytes(directorySnapshot);
const reportBytes = reportsFixture(pinnedBytes);
for (const path of Object.keys(snapshot.files)) {
  if (snapshot.testOnlyFiles.includes(path)) continue;
  if (
    path.startsWith('/reports/') &&
    path !== '/reports/grants-allocation.json'
  )
    continue;
  if (path.endsWith('.webp')) assertPortraitPath(path);
  else assertAllowedPath(path);
  files.set(path, pinnedBytes(path));
}
// Today's How parliament voted reads the D1 recent-divisions index, which the
// portal does not publish yet: the fixture projects it from the pinned bills'
// own divisions (scripts/divisions-fixture.ts), as the slug API is projected
// from the pinned roster. Without it every run logged OUTSIDE_ALLOW_LIST.
assertAllowedPath(divisionsPath);
files.set(divisionsPath, divisionsFixture(pinnedBytes, [...files.keys()]));
// Profile journeys read first speeches and divisions. The original snapshot
// predates that file. Use the same offline sample as the decoder tests.
assertAllowedPath(PEOPLE_FIRSTS_PATH);
files.set(
  PEOPLE_FIRSTS_PATH,
  readFileSync(join(__dirname, '../tests/fixtures/people-firsts.sample.json')),
);
// Today's sitting line reads the Parliament's sitting calendar, which the
// pinned snapshot predates. OPAX_FIXTURE_SITTING picks it:
// - absent (default): a quiet 404, as before the portal published it, so
//   journeys draw no line and their frames stay date-independent;
// - published: the real 2026 file with its days trimmed to 12 October to
//   26 November (tests/fixtures/sitting-days.json). The line then follows
//   the simulator's date, as the app follows the device's.
const sittingMode = process.env.OPAX_FIXTURE_SITTING ?? 'absent';
if (!['absent', 'published'].includes(sittingMode))
  throw new Error('OPAX_FIXTURE_SITTING must be absent or published');
assertAllowedPath(sittingDaysPath);
if (sittingMode === 'published')
  files.set(
    sittingDaysPath,
    readFileSync(join(__dirname, '../tests/fixtures/sitting-days.json')),
  );

// QA-only opt-in: a newer money graph from a local file (for example one with
// the typed receipt cells, by_type and by_type_year), still checked by the app's
// own decoder. Absent, the pinned graph is served as always.
const moneyGraphFile = process.env.OPAX_FIXTURE_MONEY_GRAPH;
if (moneyGraphFile) {
  const body = readFileSync(moneyGraphFile);
  JSON.parse(body.toString());
  files.set('/graph/money.json', body);
  console.log(
    `OPAX_FIXTURE_MONEY_GRAPH ${moneyGraphFile} bytes=${body.length}`,
  );
}
// Robustness-only opt-in: change one optional field, preserving every
// source fact and all other pinned bytes in the normal fixture mode.
if (rosterMode === 'null-optional') {
  const path = '/parliamentarians.json';
  const raw = JSON.parse(files.get(path)!.toString());
  const row = raw.people.find((p: { pid?: string }) => p.pid === '10007');
  if (!row) throw new Error('Null-optional fixture person is absent');
  row.speeches = null;
  files.set(path, Buffer.from(JSON.stringify(raw)));
  console.log('OPAX_FIXTURE_ROSTER null-optional: pid=10007 speeches=null');
}
// Vacant-seat journey: the electorate remains, its sitting member does not.
if (rosterMode === 'vacant') {
  for (const [path, body] of files) {
    if (
      path !== '/parliamentarians.json' &&
      !/^\/electorates\/releases\/[^/]+\/index\.json$/.test(path) &&
      !/^\/electorates\/[^/]+\/people\.json$/.test(path) &&
      !/people\.json$/.test(path)
    )
      continue;
    const raw = JSON.parse(body.toString());
    if (Array.isArray(raw.electorates))
      for (const seat of raw.electorates)
        seat.representatives = (seat.representatives ?? []).filter(
          (member: { person: { legacy_person_id?: string; name: string } }) =>
            member.person.legacy_person_id !== '10007' &&
            member.person.name !== 'Anthony Albanese',
        );
    if (Array.isArray(raw.people))
      raw.people = raw.people.filter(
        (person: { pid?: string; name?: string }) =>
          person.pid !== '10007' && person.name !== 'Anthony Albanese',
      );
    else if (raw.people && typeof raw.people === 'object')
      for (const [key, value] of Object.entries(raw.people))
        if (
          key === '10007' ||
          (value as { name?: string }).name === 'Anthony Albanese'
        )
          delete raw.people[key];
    files.set(path, Buffer.from(JSON.stringify(raw)));
  }
}
// DATA-7 identity links: Parliament profiles verified against APH's indexed
// member pages and the Australian Government Directory on 9 November 2026.
const memberProfiles: Record<string, string> = {
  'Anthony Albanese':
    'https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID=R36',
  'Sussan Ley':
    'https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID=00AMN',
  'Zali Steggall':
    'https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID=175696',
};
for (const [path, body] of files) {
  if (!/people\.json$/.test(path) && path !== '/parliamentarians.json')
    continue;
  const raw = JSON.parse(body.toString());
  const before = JSON.stringify(raw);
  const people = Array.isArray(raw.people)
    ? raw.people
    : Object.values(raw.people ?? {});
  for (const person of people as { name?: string; source_url?: string }[]) {
    if (person.name && memberProfiles[person.name])
      person.source_url = memberProfiles[person.name];
    else if (
      ['Tanya Plibersek', 'Dan Tehan', 'Helen Haines'].includes(
        person.name ?? '',
      )
    )
      delete person.source_url;
  }
  if (JSON.stringify(raw) !== before)
    files.set(path, Buffer.from(JSON.stringify(raw)));
}
// Join an existing member vote to the one matching pinned bill division.
// No position, date, stage or count is fabricated.
{
  const votes = JSON.parse(files.get('/votes.json')!.toString());
  const bill = JSON.parse(
    files.get('/bills/au-federal-r7512.json')!.toString(),
  );
  const row = votes['10007'].against.find(
    (vote: { name: string; date: string; stage: string }) =>
      vote.name === bill.title &&
      vote.date === '2026-07-01' &&
      vote.stage === 'Second reading',
  );
  const divisions = bill.divisions.filter(
    (division: { date: string; stage: string }) =>
      division.date === row?.date && division.stage === row?.stage,
  );
  if (!row || divisions.length !== 1)
    throw new Error('Pinned member vote no longer has one verified division');
  row.billKey = bill.key;
  row.division_key = divisions[0].key;
  files.set('/votes.json', Buffer.from(JSON.stringify(votes)));
}
let editionWithdrawn = editionMode === 'absent';
let dataChanged = false;
const changedFiles = new Map<string, Buffer>();
if (dataMode === 'changed') {
  const register = JSON.parse(files.get('/interests/index.json')!.toString());
  register.people['10007'].total += 1;
  changedFiles.set(
    '/interests/index.json',
    Buffer.from(JSON.stringify(register)),
  );
  const index = JSON.parse(files.get('/bills/index.json')!.toString());
  const moved = index.bills.find(
    (row: { key: string }) => row.key === 'au-federal-r7549',
  );
  Object.assign(moved, { status: 'passed', status_as_of: '2026-10-01' });
  changedFiles.set('/bills/index.json', Buffer.from(JSON.stringify(index)));
}
const peopleFixtures = JSON.parse(
  responseBytes(snapshot, '/people-fixtures').toString(),
) as { responses: Record<string, unknown> };
const edition = process.env.OPAX_FIXTURE_EDITION_FILE
  ? readFileSync(process.env.OPAX_FIXTURE_EDITION_FILE)
  : editionMode === 'politician'
    ? readFileSync(join(__dirname, 'fixtures/edition-politician.json'))
    : responseBytes(snapshot, editionPath);
const editionDate = decodeEdition(JSON.parse(edition.toString())).date;
const manifest = JSON.parse(
  files.get('/electorates/manifest.json')!.toString(),
) as Manifest;
const roster = JSON.parse(
  files.get('/parliamentarians.json')!.toString(),
) as Roster;
const people = JSON.parse(
  files.get(manifest.people_url)!.toString(),
) as PeopleCatalog;
// Opt-in only. The fixture uses canonical identities from the pinned people
// catalog. Android cannot read the iOS Settings launch-argument seed.
const followSeed = process.env.OPAX_FIXTURE_FOLLOWS ?? 'none';
if (!['none', '50'].includes(followSeed))
  throw new Error('OPAX_FIXTURE_FOLLOWS must be none or 50');
files.set(
  '/__fixture/follows',
  Buffer.from(
    JSON.stringify(
      followSeed === '50' ? followFixture : { version: 1, follows: [] },
    ),
  ),
);
// OPAX's public slug contract; highest speech count owns colliding spellings.
const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘ʼ`.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const rows = new Map<string, { name: string; speeches: number }>();
for (const row of roster.people as (Roster['people'][number] & {
  speeches: number;
})[]) {
  const slug = slugOf(row.name);
  const previous = rows.get(slug);
  if (!previous || row.speeches > previous.speeches) rows.set(slug, row);
}
for (const person of people.people) {
  if (
    person.electorates.some((seat) => seat.current) &&
    ![person.name, ...person.aliases].some((name) => rows.has(slugOf(name)))
  )
    rows.set(slugOf(person.name), { name: person.name, speeches: 0 });
}
const slugs = Object.fromEntries(
  [...rows].map(([slug, row]) => [slug, row.name]),
);
const fixtureCatalogs = {
  pay: decodePay(JSON.parse(files.get('/pay.json')!.toString())),
  expenses: decodeExpenses(JSON.parse(files.get('/expenses.json')!.toString())),
  recent: decodeRecentInterests(
    JSON.parse(files.get('/interests/recent.json')!.toString()),
  ),
  interests: [...files]
    .filter(([path]) => /^\/interests\/(?:\d+|n-[a-z0-9-]+)\.json$/.test(path))
    .map(([, body]) => decodeInterest(JSON.parse(body.toString()))),
};
const normalize = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const bill = JSON.parse(files.get('/bills/au-federal-r7534.json')!.toString());
let voice: Awaited<ReturnType<typeof createVoiceFixture>> | undefined;
let onThisDayLogged = false;
export const server = createServer(async (request, response) => {
  let status = 200;
  let loud = false;
  const path = request.url ?? '/';
  // Latency profile for 13g. It changes timing only, never fixture bytes.
  if (process.env.OPAX_NETWORK_PROFILE === 'throttled' && path !== '/healthz')
    await new Promise((resolve) => setTimeout(resolve, 1500));
  response.on('finish', () =>
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        method: request.method,
        path,
        status,
        allowed: !loud,
        host: request.headers.host,
        userAgent: request.headers['user-agent'],
      }),
    ),
  );
  try {
    if (
      request.headers.host !== `127.0.0.1:${port}` &&
      !(
        process.env.OPAX_TARGET_PLATFORM === 'android' &&
        request.headers.host === `10.0.2.2:${port}`
      )
    )
      throw new Error('Host is outside the loopback fixture boundary');
    if (request.socket.remoteAddress !== '127.0.0.1')
      throw new Error('Peer is outside the loopback boundary');
    if (await askFixture(request, response)) {
      status = response.statusCode;
      return;
    }
    if (await voice?.route(request, response)) {
      status = response.statusCode;
      return;
    }
    if (request.method !== 'GET') throw new Error('Only GET is allowed');
    if (path.endsWith('.webp') && !isYearPicturePath(path))
      assertPortraitPath(path);
    else assertAllowedPath(path);
    // A valid on-this-day date the snapshot does not pin is a quiet 404
    // (scripts/on-this-day-fixture.ts); logged once a run.
    const onThisDay = onThisDayAnswer(path, files.keys());
    if (onThisDay && !onThisDayLogged) {
      onThisDayLogged = true;
      console.log(onThisDayLogLine(onThisDay));
    }
    if (onThisDay && !onThisDay.pinned) {
      status = 404;
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify({ error: 'Not published' }));
      return;
    }
    const url = new URL(path, `http://127.0.0.1:${port}`);
    if (url.pathname === sittingDaysPath && !files.has(sittingDaysPath)) {
      status = 404;
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify({ error: 'Not published' }));
      return;
    }
    const election = vicElectionFixture(
      path,
      process.env.OPAX_FIXTURE_VIC_ELECTION !== 'off',
    );
    if (election) {
      status = election.status;
      response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store',
      });
      response.end(JSON.stringify(election.body));
      return;
    }
    const reportBody = exploreFixture(path, reportBytes) ?? reportBytes(path);
    const peopleResponse = Object.hasOwn(peopleFixtures.responses, path);
    const search =
      peopleResponse || reportBody || files.has(url.pathname)
        ? null
        : searchFixture(url, roster);
    if (search) {
      response.writeHead(200, {
        'Content-Type': search.contentType ?? 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(search.body);
      return;
    }
    let body =
      files.get(url.pathname) ??
      searchResourceFixture(url.pathname) ??
      reportBody ??
      (peopleResponse
        ? Buffer.from(JSON.stringify(peopleFixtures.responses[path]))
        : undefined);
    // Verify the many static bill-history blobs lazily at the fixture boundary.
    if (!body && Object.hasOwn(directorySnapshot.files, url.pathname))
      body = directoryBytes(url.pathname);
    let cacheControl =
      url.pathname === '/__fixture/follows'
        ? 'no-store'
        : 'public, max-age=300';
    const isEdition = url.pathname === editionPath;
    if (
      isEdition &&
      editionMode === 'withdrawn' &&
      request.headers['if-none-match'] !== undefined
    )
      editionWithdrawn = true;
    if (isEdition && editionWithdrawn) {
      status = 404;
      response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, must-revalidate',
      });
      response.end(
        JSON.stringify({ error: 'edition_not_published', date: editionDate }),
      );
      return;
    }
    if (isEdition) {
      body = edition;
      cacheControl = snapshot.responses[editionPath].cacheControl;
    } else if (
      url.pathname === '/api/search' &&
      !Object.hasOwn(peopleFixtures.responses, path)
    ) {
      body = Buffer.from(
        JSON.stringify(recordFixtures.responses['/api/search']),
      );
    } else if (url.pathname === '/api/person-slugs') {
      body = Buffer.from(
        JSON.stringify({ generated: roster.meta.generated, slugs }),
      );
      cacheControl = 'public, max-age=3600';
    } else if (url.pathname === '/api/search-all') {
      const kind = url.searchParams.get('kind') as CatalogKind;
      const query = url.searchParams.get('q')!;
      const terms = normalize(query).trim().split(/\s+/);
      const results: CatalogRecord[] =
        kind !== 'person'
          ? catalogSearchRows(kind, fixtureCatalogs).filter((row) =>
              terms.every((term) =>
                normalize(`${row.title} ${row.snippet}`).includes(term),
              ),
            )
          : Object.entries(slugs)
              .filter(([, name]) =>
                terms.every((term) => normalize(name).includes(term)),
              )
              .map(([slug, name]) => {
                const member = people.people.find(
                  (person) =>
                    person.name === name || person.aliases.includes(name),
                );
                const seat = member?.electorates.find((seat) => seat.current);
                return {
                  kind: 'person',
                  slug: `catalog-${roster.people.findIndex((person) => person.name === name) >= 0 ? roster.people.findIndex((person) => person.name === name) : roster.people.length + Object.keys(slugs).indexOf(slug)}`,
                  title: name,
                  href: `/subject/person/${encodeURIComponent(name)}`,
                  resource: '',
                  snippet: seat
                    ? `${seat.party ?? 'Party not recorded'} · ${seat.name} · as at ${seat.as_of}`
                    : 'In the public parliamentary record',
                };
              });
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
      const per = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('per') ?? 20)),
      );
      body = Buffer.from(
        JSON.stringify({
          query,
          kind,
          sort: 'relevance',
          page,
          per_page: per,
          page_count: Math.ceil(results.length / per),
          total: results.length,
          count: Math.min(per, results.length),
          truncated: false,
          years: {},
          results: results.slice((page - 1) * per, page * per),
          warnings: [],
          catalog_matches: results.length,
          coverage:
            'Pinned public catalogs; local matching, not production index ranking. Register detail search covers only pinned members; recent declarations retain the complete pinned feed.',
        }),
      );
      cacheControl = 'no-store';
    }
    if (!body && url.pathname.endsWith('.webp')) {
      status = 404;
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(
        JSON.stringify({ error: 'Portrait not in the pinned image subset' }),
      );
      return;
    }
    if (changedFiles.has(url.pathname)) {
      if (request.headers['if-none-match'] !== undefined) dataChanged = true;
      if (dataChanged) body = changedFiles.get(url.pathname);
      cacheControl = 'public, max-age=86400';
    }
    if (!body) throw new Error('Path not in the pinned journey snapshot');
    const opaque = `"${createHash('sha256').update(body).digest('hex')}"`;
    // The edition answers as appRead does: a weak validator, matched in its
    // weak or strong form, within a list, or by "*".
    const etag = isEdition ? `W/${opaque}` : opaque;
    const validators = String(request.headers['if-none-match'] ?? '')
      .split(',')
      .map((tag) => tag.trim().replace(/^W\//, ''));
    const unchanged = isEdition
      ? validators.includes('*') || validators.includes(opaque)
      : request.headers['if-none-match'] === etag;
    response.setHeader(
      'Content-Type',
      url.pathname.endsWith('.webp')
        ? 'image/webp'
        : isEdition
          ? 'application/json; charset=utf-8'
          : 'application/json',
    );
    response.setHeader('Cache-Control', cacheControl);
    response.setHeader('ETag', etag);
    if (unchanged) {
      status = 304;
      response.writeHead(status);
      response.end();
    } else {
      response.writeHead(200);
      response.end(body);
    }
  } catch (error) {
    status = 404;
    loud = true;
    console.error(
      `OUTSIDE_ALLOW_LIST ${request.method} ${path}: ${error instanceof Error ? error.message : 'Rejected'}`,
    );
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    response.end(
      JSON.stringify({ error: 'Route is outside the fixture allow-list' }),
    );
  }
});
// Authenticated, numeric-loopback fake relay. Never proxies a provider.
server.on('upgrade', (request, socket, head) => {
  if (voice?.upgrade(request, socket, head)) return;
  console.error(`OUTSIDE_ALLOW_LIST UPGRADE ${request.url}`);
  socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
});
// Keep idle connections open past OkHttp's 10-second staleness check, as
// production's edge does; Node's 5-second default let a pooled POST fail.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.listen(port, '127.0.0.1', async () => {
  port = (server.address() as { port: number }).port;
  try {
    voice = await createVoiceFixture(port, {
      title: bill.title,
      path: '/bill/au-federal-r7534',
    });
  } catch (error) {
    console.error(
      `VOICE_FIXTURE_DISABLED: ${error instanceof Error ? error.message : 'contract validation failed'}`,
    );
  }
  console.log(
    `OPAX_FIXTURE_READY port=${port} files=${files.size} edition=${editionMode} data=${dataMode} offline=true`,
  );
});
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    voice?.close();
    server.close(() => process.exit(0));
    // Idle connections now live 65 s; drop them so shutdown stays prompt.
    server.closeAllConnections();
  });
