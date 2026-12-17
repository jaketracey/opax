// Offline projection: official constituency names, existing validated identities
// and existing exports, including the optional fetched VEC candidate report.
// No donor, grant or Hansard text ingestion.
// VEC results (fetch_vec_results.py) and ABS place splits (build_vic_places.py)
// are committed source files beside the VEC config.
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {personIndex, personSlug} from '../portal/src/person-slug.ts';
import {personNameKey} from '../portal/public/canonical-urls.js';
import {day, latest} from '../portal/public/hubs-data.js';
import {divisionPlain} from '../portal/public/division-markdown.js';
import {validateVicElection, validateVicPlaces, validateVicResults} from '../portal/src/vic-election-data.ts';
import {declarationFor, VIC_DECLARATIONS} from '../portal/public/vic-term.js';
import {seatVacancy} from '../portal/public/seat-vacancy.js';
import {VIC_ELECTION_PATH, VIC_ELECTION_PLACES, VIC_ELECTION_AUTHORISATION_LINE, VIC_ELECTION_CORRECTIONS_EMAIL, VIC_ELECTION_CORRECTIONS_RESPONSE} from '../portal/public/vic-election.js';

// Only the result fields the hub shows: no candidate names.
const contest = r => r && {date:r.date,kind:r.kind || 'general',party:r.party,share:r.share,against:r.against,against_share:r.against_share,margin:r.margin,url:r.url};

// Kept separate from historical margins and the roster. A 2022 file cannot be
// mistaken for current results, and incomplete final bundles fail before writes.
export function projectVicResults(source, electionDay, districtNames) {
  return validateVicResults({election_day:source.election_day,fetched:source.fetched,status:source.status,url:source.index,
    districts:Object.entries(source.districts ?? {}).map(([name,row])=>({name,result:contest(row.general)}))},electionDay,districtNames);
}

// A compact public download for electorate pages, separate from both the
// outgoing parliamentary roster and the older app's party-only results.
export function projectDeclarations(source, constituencies, ballot) {
  if (!source?.regions) return null;
  if (source.status !== 'final' || Object.keys(source.regions).length !== 8 || Object.keys(source.districts).length !== 88)
    throw new Error('Incomplete VEC declarations');
  const data = {election_day:source.election_day, fetched:source.fetched, source:source.source,
    licence:source.licence, index:source.index, seats:{}};
  for (const {name,kind} of constituencies) {
    const lower = kind === 'district', chamber = lower ? 'vic_la' : 'vic_lc';
    const result = lower ? source.districts[name]?.general : source.regions[name];
    const elected = lower ? [{name:result?.elected,party:result?.party}] : result?.members;
    const candidates = ballot?.[lower ? 'districts' : 'regions']?.[name] || [];
    if (!elected || new Set(elected.map(m=>m.name)).size !== elected.length ||
        elected.some(m=>candidates.filter(c=>c.name===m.name).length !== 1)) throw new Error('Invalid VEC elected list for '+name);
    const members = elected.map(m=>{
      const [family,given] = m.name.split(', ');
      return {name:given ? given+' '+family : family,party:m.party};
    });
    const {url,share,against,against_share,margin,votes,against_votes} = result;
    data.seats[name] = {chamber,url,members,...lower ? {share,against,against_share,margin,votes,against_votes} : {}};
    // Validate the snapshot at its Victorian publication date, independently of the build clock.
    if (!declarationFor({name,chamber,jurisdiction:'vic',status:'current'},data,Date.parse(data.fetched+'T00:00:00+11:00'))) throw new Error('Invalid VEC declaration for '+name);
  }
  return data;
}

// The hub is the record of the Parliament whose term ended for this election, so its members are
// pinned to the electorates release published when the Assembly expired (config.roster_release),
// never the latest one in electorates/manifest.json. This is deliberate; do not unpin it.
// - After the declaration the latest release lists the new members. App builds iOS 1.1.6 and
//   Android 1.1.5 label the hub's members "Last members" and "Last held by" with no other check,
//   and the web hub heads them "Last parliament" (portal/src/vic-election.ts, assemblyExpired).
// - A part-declared release would fail the strict roster checks below and stop the whole deploy.
// Newly declared members appear in the results (current_results) and on electorate and person
// pages, which read the latest release; never here.
export function pinnedRosterIndex(config) {
  if (!/^[0-9a-f]{16}$/.test(config.roster_release ?? '')) throw new Error('The election hub needs its pinned roster release');
  return `/electorates/releases/${config.roster_release}/index.json`;
}

// The pinned release must be the one taken when the Assembly expired: every district carries
// dissolved_for the election that ends this term (config.term_end; results rehearsals relabel
// election_day, never the term).
export function assertOutgoingRoster(index, config) {
  const districts = index.electorates.filter(s => s.jurisdiction === 'vic' && s.chamber === 'vic_la' && s.status === 'current');
  if (districts.length !== 88 || districts.some(s => s.dissolved_for !== config.term_end))
    throw new Error(`Pinned roster release ${config.roster_release} is not the outgoing roster for ${config.term_end}`);
}

const defaultConfig = fileURLToPath(new URL('./hubs/vic-election-2026.json',import.meta.url));
const sibling = (configPath, name) => join(dirname(configPath),name);

// Crawl runs before the hub build. Both must project the same reviewed inputs,
// including builds with no results yet, without reading a previous release.
export async function vicDeclarationInputs(configPath = defaultConfig) {
  const config = JSON.parse(await readFile(configPath,'utf8'));
  const optional = (name, missing) => readFile(sibling(configPath,name),'utf8').then(JSON.parse,e=>{if(e.code==='ENOENT')return missing;throw e;});
  // Candidates are optional until the VEC publishes them after nominations close.
  const nominated = await optional('vic-candidates-2026.json',null);
  const currentSource = await optional('vic-results-2026.json',undefined);
  return {config, nominated, currentSource};
}

export async function buildVicElection(root, configPath = defaultConfig) {
  const read = async path => JSON.parse(await readFile(join(root,path.replace(/^\//,'')),'utf8'));
  const [{config,nominated,currentSource}, results, places, roster, votes, divisions, interests, corpus] = await Promise.all([
    vicDeclarationInputs(configPath),JSON.parse(await readFile(sibling(configPath,'vic-results-2022.json'),'utf8')),
    JSON.parse(await readFile(sibling(configPath,'vic-places-2025.json'),'utf8')),read('parliamentarians.json'),
    read('votes.json'),read('divisions/index.json'),read('interests/index.json'),read('corpus.json'),
  ]);
  const index = await read(pinnedRosterIndex(config));
  assertOutgoingRoster(index,config);
  for (const name of Object.keys({...nominated?.districts,...nominated?.regions})) if (!config.districts.concat(config.regions).some(c=>c.name === name)) throw new Error(`Candidates for an unknown constituency: ${name}`);
  // Canonical people are exactly the already-published roster. The few roster-only
  // members use the existing person paths built by build:crawl, never a new join.
  const pathsSource = await readFile(join(root,'person-paths.js'),'utf8');
  const PERSON_PATHS = JSON.parse(pathsSource.split('export const PERSON_PATHS = ')[1].trim().replace(/;$/, ''));
  const publishedPaths = new Set(Object.values(PERSON_PATHS.exact));
  const identity = personIndex(roster.people);
  const voteNames = new Map();
  for (const [name,keys] of Object.entries(votes._names || {})) {
    const key = personNameKey(name);
    voteNames.set(key,[...(voteNames.get(key) || []),...keys]);
  }
  const detailed = [];
  for (const row of divisions.divisions.filter(d => /^vic-(la|lc)-/.test(d.key) && day(d.date) >= '2026-01-01' && day(d.date) <= config.term_end)) {
    const d = await read(`divisions/${row.slug}.json`);
    if (d.jurisdiction !== 'vic' || !['vic_la','vic_lc'].includes(d.house)) throw new Error(`Unexpected Victorian division: ${row.key}`);
    detailed.push(d);
  }
  if (Object.keys(interests._meta.sources).some(k => /^vic/.test(k))) throw new Error('Victorian interests coverage changed; review the election projection');
  const constituencies = [...config.districts,...config.regions];
  if (config.districts.length !== 88 || config.regions.length !== 8 || new Set(constituencies.map(c=>c.name)).size !== 96) throw new Error('Incomplete VEC constituency list');
  const districtNames = config.districts.map(c=>c.name).sort();
  const currentResults = currentSource === undefined ? null : projectVicResults(currentSource,config.election_day,districtNames);
  if (JSON.stringify(Object.keys(results.districts).sort()) !== JSON.stringify(districtNames)) throw new Error('VEC results do not cover the 88 districts');
  if (JSON.stringify(places.districts) !== JSON.stringify(districtNames)) throw new Error('ABS place splits do not use the 88 VEC districts');
  const seats = await Promise.all(constituencies.map(async c => {
    const house = c.kind === 'district' ? 'vic_la' : 'vic_lc';
    const matches = index.electorates.filter(s => s.jurisdiction === 'vic' && s.chamber === house && s.name === c.name && s.status === 'current');
    if (matches.length !== 1) throw new Error(`No exact state electorate: ${c.name}`);
    const seat = matches[0];
    // A district the release records vacant when the Assembly expired (public/seat-vacancy.js) has no member:
    // it carries the vacancy and its last member's record instead. Any other count is an unverified roster.
    const vacancy = c.kind === 'district' && seat.representation_status === 'verified' && !seat.representatives.length
      ? seatVacancy(await read(seat.detail_url)) : null;
    if (vacancy && (!vacancy.last || vacancy.as_of !== seat.representation_as_of)) throw new Error(`Vacancy without a last member: ${c.name}`);
    if (seat.representation_status !== 'verified' || seat.representatives.length !== (vacancy ? 0 : c.kind === 'district' ? 1 : 5)) throw new Error(`Unverified roster: ${c.name}`);
    const member = ({person,party}) => {
      const p = identity.byFold.get(personNameKey(person.name));
      const href = p ? `/subject/person/${identity.slugOf.get(p.name)}` : PERSON_PATHS.exact[person.name];
      if (!href || !publishedPaths.has(href) || !/^\/subject\/person\/[a-z0-9-]+$/.test(href)) throw new Error(`No published person path: ${person.name}`);
      const keys = voteNames.get(personNameKey(person.name)) || [];
      const voteRows = [...new Set([person.legacy_person_id,p?.pid,...keys].filter(Boolean))].map(k=>votes[k])
        .filter(r=>r?.jurisdiction === 'vic' && r.house === house && personNameKey(r.name) === personNameKey(person.name));
      if (voteRows.length > 1) throw new Error(`Ambiguous vote export: ${person.name}`);
      const v = voteRows[0];
      if (v && (v.years[0] !== 2026 || v.years[1] !== 2026)) throw new Error('Victorian vote coverage changed; review its period label');
      const rows = detailed.filter(d=>d.house === house).flatMap(d=>d.members
        .filter(m=>personNameKey(m.name) === personNameKey(person.name))
        .map(m=>({date:day(d.date),title:divisionPlain(d.name || d.question || 'Division'),href:`/doc/${d.slug}`,vote:m.vote,source_url:d.source_url})))
        .sort((a,b)=>b.date.localeCompare(a.date) || a.href.localeCompare(b.href));
      const vicOnly = p && p.states.length === 1 && p.states[0] === 'vic' && !p.speech_scope && !p.speech_count_basis;
      const speeches = vicOnly && p.speeches > 0 ? {count:p.speeches,first:p.first,last:p.last,within_term:p.first >= 2023 && p.last <= 2026} : null;
      // Explicit allowlist excludes all funding, donor, candidate and party fields.
      return {name:person.name,party:party || null,href,source_url:person.source_url,speeches,
        speech_gap:!p || !p.speeches ? 'No speech count for this member.' : !vicOnly ? 'This speech count cannot be split from speeches in other parliaments.' : null,
        votes:v ? {count:v.divisions_total,ayes:v.ayes,noes:v.noes} : null,
        detailed_count:rows.length,divisions:rows.slice(0,5)};
    };
    const members = seat.representatives.map(member);
    const result = results.districts[c.name];
    const list = (c.kind === 'district' ? nominated?.districts : nominated?.regions)?.[c.name];
    return {name:c.name,kind:c.kind,path:`${VIC_ELECTION_PATH}/${personSlug(c.name)}`,source_url:c.source_url,
      region:c.region || null,districts:c.districts || [],boundary_note:c.boundary_note || null,
      formerly:c.formerly || null,created:config.boundaries.created.includes(c.name) && !c.formerly,
      result:result ? {general:contest(result.general),since:contest(result.since) || null} : null,
      candidates:list?.length ? {published:nominated.published,url:c.source_url.replace(/\/$/,'')+'/nominations',list:list.map(x=>({name:x.name,party:x.party || '',
        ...c.kind === 'region' ? {group:x.group,group_name:x.group_name} : {}}))} : null,
      electorate_url:seat.url,roster_date:seat.representation_as_of,members,
      ...vacancy ? {vacancy:{on:vacancy.as_of,at:vacancy.at,to:vacancy.last.end,
        last:member({person:{name:vacancy.last.name,source_url:vacancy.last.source_url},party:vacancy.last.party})}} : {}};
  }));
  const updated = latest([config.updated,nominated?.published,currentResults?.fetched,roster.meta.generated,roster.meta.representation?.updated,day(corpus.version),...seats.map(s=>s.roster_date)]);
  const pages = [{path:VIC_ELECTION_PATH,lastmod:updated},...seats.map(s=>({path:s.path,lastmod:updated}))];
  const data = {authorisation:VIC_ELECTION_AUTHORISATION_LINE,
    corrections:{email:VIC_ELECTION_CORRECTIONS_EMAIL,response:VIC_ELECTION_CORRECTIONS_RESPONSE},
    updated,checked:config.updated,term_start:config.term_start,term_end:config.term_end,election_day:config.election_day,
    notice:config.notice ?? null,current_results:currentResults,
    nominations_close:config.nominations_close,enrolment_close:config.enrolment_close,postal_close:config.postal_close,
    results_fetched:results.fetched,sources:config.sources,licence:config.licence,boundaries:config.boundaries,
    speech_updated:roster.meta.generated,division_start:detailed.map(d=>day(d.date)).sort()[0] || null,
    division_end:latest(detailed.map(d=>d.date)),interests_available:false,seats,pages};
  // The finder's index: place -> [district index, share in tenths of a percent].
  const {suburb,postcode,council,attribution,note} = places;
  const placeData = {attribution,note,districts:districtNames,suburb,postcode,council};
  // Reject incompatible optional data before either deployable asset is written.
  validateVicElection(data);
  validateVicPlaces(placeData,data);
  const declarations = projectDeclarations(currentSource, constituencies, nominated);
  await mkdir(join(root,'hubs'),{recursive:true});
  const declarationsPath = join(root,VIC_DECLARATIONS);
  if (declarations) await writeFile(declarationsPath,JSON.stringify(declarations)+'\n');
  else await rm(declarationsPath,{force:true});
  await writeFile(join(root,'hubs/vic-election-2026.json'),JSON.stringify(data)+'\n');
  await writeFile(join(root,VIC_ELECTION_PLACES.replace(/^\//,'')),JSON.stringify(placeData)+'\n');
  return {districts:config.districts.length,regions:config.regions.length,members:seats.reduce((n,s)=>n+s.members.length,0),pages:pages.length};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('Victorian election:',JSON.stringify(await buildVicElection(fileURLToPath(new URL('../portal/public/',import.meta.url)))));
