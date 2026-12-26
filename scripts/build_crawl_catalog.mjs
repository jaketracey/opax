// Bounded, deterministic crawl assets, rebuilt alongside the search catalogue.
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { personSlug, slugIndex, personIndex } from '../portal/src/person-slug.ts';
import { personNameKey } from '../portal/public/canonical-urls.js';
import { splitSpeakers } from '../portal/public/speech-attribution.js';
import { TOPIC_NAMES } from '../portal/src/topic-names.mjs';
import { fileKey } from '../portal/public/grants.js';
import {resolveProgram, programKey} from '../portal/public/facts/grant-programs.js';
import {foldDonorName} from '../portal/public/donor-entity.js';
import { explainerPages } from '../portal/src/explainers.ts';
import { renderPersonAnswer } from '../portal/src/seo-content.ts';
import { profileLead } from '../portal/public/profile-jurisdictions.js';
import { declarationFor } from '../portal/public/vic-term.js';
import { projectDeclarations, vicDeclarationInputs } from './build_vic_election.mjs';

import { catalogueComplete, unpack } from '../portal/public/instruments.js';
import { auditComplete } from '../portal/public/audit.js';
import { clearedAggregates } from '../portal/src/budget.ts';
import { clearedGiftRegisters } from '../portal/src/vic-gifts.ts';
import { clearedStateBills } from '../portal/src/state-bills.ts';
import { REPORT_COLLECTIONS, reportRoot } from '../portal/public/official-reports-model.js';
import { reportsPublished } from './reports_flag.mjs';
import { readPartyPages } from '../portal/public/party-page.js';
import { formerReferencePeople } from '../portal/public/roster-party.js';
import { officialReportCrawlEntries } from './official_report_crawl.mjs';

export const ORIGIN = 'https://opax.com.au';
export const SITEMAP_LIMIT = 49_999;
export const validId = id => typeof id === 'string' && !!id.trim() && !/^(null|undefined)$/i.test(id.trim());
export const exportDate = value => {
  const day = typeof value === 'string' ? value.slice(0, 10) : '';
  const time = Date.parse(day + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day : '';
};
export const latestDate = (dates, cutoff) => dates.map(exportDate).filter(day=>day && (!exportDate(cutoff) || day<=exportDate(cutoff))).sort().at(-1) || '';
export const billLastmod = (bill, cutoff) => latestDate([bill.updated_at,bill.status_as_of,bill.introduced,bill.summary?.generated_at,...(bill.key_dates || []).map(d=>d.date),...(bill.divisions || []).map(d=>d.date),...(bill.speeches || []).map(d=>d.date)],cutoff);

const xml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fold = s => s.normalize('NFKC').replace(/[‘’ʼ`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Reviewed person IDs connect the vote export's names to the roster's addresses. */
export function personPaths(people, votes, samePerson = {}) {
  const identity = personIndex(people);
  const exact = Object.fromEntries([...identity.byName].map(([name, p]) => [name, `/subject/person/${identity.slugOf.get(p.name)}`]));
  const folded = Object.fromEntries([...identity.addresses].map(([name, p]) => [name, exact[p.name]]));
  const byId = new Map();
  for (const p of people) {
    const pid = p.pid || samePerson[personNameKey(p.name)]?.key;
    if (!pid) continue;
    const previous = byId.get(String(pid));
    if (!previous || (p.speeches || 0) > (previous.speeches || 0)) byId.set(String(pid), p);
  }
  for (const [pid, vote] of Object.entries(votes)) {
    const p = byId.get(pid);
    const key = personNameKey(vote.name);
    if (p && key && !folded[key]) folded[key] = exact[p.name];
  }
  return {exact, folded};
}

export function sitemapFiles(groups, limit = SITEMAP_LIMIT) {
  if (!Number.isInteger(limit) || limit < 1 || limit > SITEMAP_LIMIT) throw new Error('Invalid sitemap limit');
  const files = [], counts = {};
  for (const [type, entries] of Object.entries(groups)) {
    const rows = [...new Map(entries.map(r => [r.path, r])).values()].sort((a,b) => a.path.localeCompare(b.path, 'en'));
    counts[type] = rows.length;
    for (let offset = 0; offset < rows.length; offset += limit) {
      const chunk = rows.slice(offset, offset + limit);
      const path = `/sitemaps/${type}-${1 + offset / limit}.xml`;
      const lastmod = chunk.map(r => r.lastmod).filter(Boolean).sort().at(-1);
      const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chunk.map(r => `<url><loc>${xml(ORIGIN + r.path)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ''}${r.priority != null ? `<priority>${r.priority}</priority>` : ''}</url>`).join('\n')}\n</urlset>\n`;
      if (Buffer.byteLength(body) >= 50 * 1024 * 1024) throw new Error(`Oversize sitemap: ${path}`);
      files.push({path,lastmod,body,count:chunk.length});
    }
  }
  const index = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map(f => `<sitemap><loc>${ORIGIN}${f.path}</loc>${f.lastmod ? `<lastmod>${f.lastmod}</lastmod>` : ''}</sitemap>`).join('\n')}\n</sitemapindex>\n`;
  return {files,index,counts};
}

/** `reports`: whether the standing reports are published (REPORTS_ENABLED in portal/wrangler.jsonc). */
export function llmsText(corpus, grants, instruments = null, audit = null, reports = reportsPublished()) {
  return `# OPAX

> OPAX is an independent, non-partisan record of Australian parliament and public money. It connects parliamentary speeches, votes and bills with disclosed political funding, public contracts and grants.

Record snapshot: ${corpus.version}. Dates on data files mark a snapshot, not live coverage. Collections have different date ranges and gaps. Machine-written summaries are labelled; check quotations and legal wording against original records. A grant award or contract value does not prove a payment, and an association does not prove influence. Individual grant recipients are excluded from crawl discovery.

Cite the canonical OPAX URL and the original source URL shown on the record. Include the record date, jurisdiction and access date. For a specific grant award, preserve its \`?award=GA…\` parameter. Do not cite a search or generated answer as the authoritative source.

OPAX code is AGPL-3.0. Source data retains its own terms: parliamentary material and interests can have CC BY-NC-ND restrictions; compiled TheyVoteForYou divisions use ODbL; AEC disclosures use CC BY 4.0; GrantConnect uses CC BY 3.0 AU; Queensland grants use CC BY 4.0; Federal Register of Legislation instrument metadata uses CC BY 4.0 with Coat of Arms and marked third-party exceptions. Portraits have individual licences. Consult each record's source and the methods page before reuse.

## Record and coverage

- [Record summary](${ORIGIN}/corpus.json): Snapshot ${corpus.version}; ${corpus.expected_resources} documents. ${corpus.sources.map(s => s.name + ': ' + s.coverage).join('; ')}.
- [Record statistics](${ORIGIN}/stats): Collection counts and coverage.
- [Federal grants data](${ORIGIN}/graph/grants.federal.json): Snapshot ${grants.federal.meta.generated}; ${grants.federal.meta.coverage}. Future agreement dates can appear in published records.
- [Queensland grants data](${ORIGIN}/graph/grants.qld.json): Snapshot ${grants.qld.meta.generated}; ${grants.qld.meta.coverage}.
- [Methods, sources and licences](${ORIGIN}/methods): Source-specific restrictions, attribution, coverage and known limitations.

## Entity URL patterns

- [People](${ORIGIN}/subject/person): \`/subject/person/{slug}\`; parliamentary identity, recorded speeches and votes.
- [Parties](${ORIGIN}/subject/party): \`/subject/party/{slug}\`; disclosed funding and parliamentary records.
- [Electorates](${ORIGIN}/subject/electorate): \`/subject/electorate/{slug}\`; jurisdiction-specific seat records.
- [Bills](${ORIGIN}/bills): \`/bill/{bill-key}\`; stages, original bill text and linked divisions.
- [Sitting weeks](${ORIGIN}/sitting): Sitting dates, introduced bills, divisions and sourced Senate cut-off dates.
- [Senate video](${ORIGIN}/video/senate): Senate Question Time back to February 2020 and senators' first speeches, linked from the Senate's own YouTube channel; click to play, never re-hosted. \`?kind=question-time|first-speech|other\`.
- [12–15 October sitting week](${ORIGIN}/sitting/2026-10-12): Calendar and published records for this period.
- [Senate estimates](${ORIGIN}/estimates): every round of Senate estimates hearings in the record since February 2025; \`/estimates/{YYYY-MM}\` lists a round's hearing transcripts by committee and day, with links to each hearing's records. The 26–29 October 2026 round also lists portfolio agencies with recent contract and grant awards (award values, not payments). No donor records.
${catalogueComplete(instruments) ? '- [Federal legislative instruments](' + ORIGIN + '/instruments): \`/instrument/{frl-id}\`; metadata only, with dates and links to authoritative FRL versions. No model summaries or person entities.\n' : ''}
${auditComplete(audit) ? '- [Queensland audit reports](' + ORIGIN + '/audit): \`/audit/{report-id}\`; index and HTML recommendations under the report pages\' CC BY 4.0 grant, with original page exceptions retained. Full PDF links show each document\'s terms; document-level terms hold PDF bodies and responses. Recommendations retain source provenance. State of Queensland attribution.\n' : ''}
- [Divisions and source records](${ORIGIN}/ask): \`/doc/division-{division-key}\` for votes; \`/doc/{resource-slug}\` for speeches and other source records.
- [Grant programs and organisation recipients](${ORIGIN}/money/grants): Programs use \`/money/grants?jur={federal|qld}&program={encoded-program-id}\`; recipients use \`/money/grants/{federal|qld}/recipient/{encoded-recipient-id}\`; a particular award adds \`?award={award-id}\`.
- [Donors](${ORIGIN}/subject/donor): \`/subject/donor/{encoded-name}\`.
- [Suppliers](${ORIGIN}/subject/supplier): \`/subject/supplier/{supplier-id}\`; named AusTender profiles, award values rather than expenditure.
- [Agencies](${ORIGIN}/subject/agency): \`/subject/agency/{agency-id}\`.
- [Campaigners](${ORIGIN}/subject/campaigner): \`/subject/campaigner/{encoded-name}\`.
- [Public records explained](${ORIGIN}/explainers): Comparisons with links to the original reports, contracts and parliamentary transcripts.
- [Official reports](${ORIGIN}/official-reports): Royal commissions, integrity reports, Commonwealth annual reports and agency reports. Individual records use \`/report/{slug}\`.
- [Topics](${ORIGIN}/subject/topic): \`/subject/topic/{topic-slug}\`.
${reports ? '- [Reports](' + ORIGIN + '/reports): \`/reports/{report-slug}\`; source-backed investigations.\n' : ''}- [Sitemap index](${ORIGIN}/sitemap.xml): Canonical discovery URLs, grouped by type with record dates, or the snapshot date where a record has none.
`;
}

/** Metadata catalogue discovery uses source ids only, never title/person fields. */
export function instrumentCrawlEntries(manifest) {
  if (!catalogueComplete(manifest)) return [];
  const ids = Object.keys(manifest.lookup);
  if (!manifest.metadata_only || !ids.length || ids.length !== (manifest.exported ?? manifest.count) || manifest.count !== manifest.odata_count) throw new Error('Unreconciled instruments export');
  const lastmod = exportDate(manifest.generated_at);
  if (!lastmod) throw new Error('Invalid instruments export date');
  return ids.map(id => {
    if (!/^[CF]\d{4}[A-Z]\d{5}$/.test(id)) throw new Error('Invalid FRL id');
    return {path: `/instrument/${id}`, lastmod};
  });
}

/** Optional type is absent until the manifest certifies a complete catalogue. */
export function addInstrumentDiscovery(groups, manifest) {
  if (!catalogueComplete(manifest)) return;
  groups.instruments = instrumentCrawlEntries(manifest);
  groups.static.push({ path: '/instruments', lastmod: exportDate(manifest.generated_at) });
}

export function auditCrawlEntries(manifest) {
  if (!auditComplete(manifest)) return [];
  const lastmod = exportDate(manifest.generated_at);
  if (!lastmod) throw new Error('Invalid audit export date');
  return Object.keys(manifest.lookup).map(id => ({path: `/audit/${id}`, lastmod}));
}

export function addAuditDiscovery(groups, manifest) {
  if (!auditComplete(manifest)) return;
  groups.audit = auditCrawlEntries(manifest);
  groups.static.push({path:'/audit', lastmod:exportDate(manifest.generated_at)});
}

/** The same serving guards gate discovery; absent/dark hubs have no crawl URL. */
export function addHubDataDiscovery(groups, budget, gifts, stateBills = []) {
  for (const [path, hub, count] of [
    ['/budget', budget, budget?.schema === 1 && Array.isArray(budget.documents) && Array.isArray(budget.aggregates) ? clearedAggregates(budget).length : 0],
    ['/register/vic-gifts', gifts, gifts ? clearedGiftRegisters(gifts).reduce((n, r) => n + r.rows.length, 0) : 0],
  ]) {
    if (!count || !hub.promotion || hub.promotion.snapshot_date !== exportDate(hub.generated_at)) continue;
    groups.static.push({path, lastmod:exportDate(hub.generated_at)});
  }
  const ready = stateBills.filter(h => h?.promotion && h.promotion.snapshot_date === exportDate(h.generated_at) && clearedStateBills(h).length);
  if (ready.length) groups.static.push({path:'/register/state-bills', lastmod:ready.map(h => exportDate(h.generated_at)).sort().at(-1)});
}

/** /video/senate, once the staged Senate video file holds a playable row; dated by the file. */
export function addVideoDiscovery(groups, video) {
  const rows = Array.isArray(video?.videos) ? video.videos.filter(v => v?.chamber === 'senate' && /^[A-Za-z0-9_-]{11}$/.test(v.id || '')) : [];
  const lastmod = exportDate(video?.meta?.updated) || exportDate(rows.map(v => v.published).filter(Boolean).sort().at(-1));
  if (rows.length && lastmod) groups.static.push({path:'/video/senate', lastmod});
}

/** Canonical donor identities in a person's party tables; amounts and row order do not affect discovery. */
export function namedDonors(html) {
  const block = html.split('<h2>Donors to their party</h2>')[1]?.split('<h2>Bills sponsored</h2>')[0] || '';
  const unescape = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  // Table payloads hold the complete public view, including rows beyond the SSR
  // page and rows whose links await the shared core. Ignore amounts and aliases.
  const tables = [...block.matchAll(/<script[^>]*data-register-config[^>]*>(.*?)<\/script>/gs)].flatMap(match=>{
    const {config} = JSON.parse(match[1]);
    return (config.rows || []).filter(row=>typeof row.label==='string').map(row=>row.label);
  });
  return [...new Set([...block.matchAll(/href="\/subject\/donor\/([^"]+)"/g)].map(m => decodeURIComponent(unescape(m[1]))).concat(tables))].sort((a,b)=>foldDonorName(a).localeCompare(foldDonorName(b),'en-AU'));
}

export async function buildCrawl(root, {read: sourceRead, reports: published = reportsPublished()} = {}) {
  const read = async p => sourceRead ? sourceRead(p) : JSON.parse(await readFile(join(root,p.replace(/^\//,'')), 'utf8'));
  const optional = async p => { try { return await read(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const [roster, seatManifest, bills, suppliers, agencies, reports, corpus, votes, campaigners] = await Promise.all([
    read('parliamentarians.json'), read('electorates/manifest.json'), read('bills/index.json'), read('suppliers.json'), read('agencies.json'), read('reports/index.json'), read('corpus.json'), read('votes.json'), optional('graph/campaigners.json')
  ]);
  const [seats, seatPeople] = await Promise.all([read(seatManifest.index_url), read(seatManifest.people_url)]);
  const hubs = await optional('hubs/index.json');
  const people = [...roster.people];
  // A folded row's prints are names of its person too (as the Worker's loadPeople reads them): no seat-only twin.
  const known = new Set(people.flatMap(p => [p.name,...splitSpeakers(p),...(p.prints || [])].map(personNameKey)));
  for (const p of seatPeople.people) {
    if ([p.name,...p.aliases].some(n => known.has(personNameKey(n)))) continue;
    const current = p.electorates.filter(e => e.current);
    if (!current.length) continue;
    people.push({name:p.name,pid:p.legacy_person_id || p.person_id,speeches:0,party:current[0].party || null,states:[...new Set(current.map(e=>e.jurisdiction))],chambers:[...new Set(current.map(e=>e.chamber))],first:null,last:null,rosterOnly:{asOf:current[0].as_of,seats:current.map(e=>e.name)}});
    known.add(personNameKey(p.name));
  }
  // A former member with no roster row keeps their page (the Worker's loadPeople lists them the same way).
  for (const {person:p,seats} of formerReferencePeople(people, seatPeople.people))
    people.push({name:p.name,pid:p.legacy_person_id || p.person_id,speeches:0,party:null,states:[...new Set(seats.map(e=>e.jurisdiction))],chambers:[...new Set(seats.map(e=>e.chamber))],first:null,last:null,rosterOnly:{seats:seats.map(e=>e.name)}});
  const {same_person: samePerson} = JSON.parse(await readFile(new URL('./person_identity.json', import.meta.url), 'utf8'));
  await writeFile(join(root,'person-paths.js'), '// Generated from the roster and reviewed aliases by build:crawl.\nexport const PERSON_PATHS = '+JSON.stringify(personPaths(people, votes, samePerson))+';\n');
  const groups = Object.fromEntries(['people','parties','electorates','bills','divisions','grant-programs','grant-recipients','official-reports','topics-reports','static','suppliers','donors','campaigners','agencies'].map(t=>[t,[]]));
  const fallbacks=Object.fromEntries(Object.keys(groups).map(type=>[type,0]));
  const fallbackPaths=new Set();
  // Substantive changes to the public pages can postdate their source exports.
  // Keep the review day fixed and let later record updates take precedence.
  const revised = '2026-12-18';
  const recordContext = '2026-12-21';
  const add = (type,path,date,priority,fallback,revision) => {
    if (!path || path.split('/').some(s => /^(null|undefined)$/i.test(decodeURIComponent(s)))) return;
    let lastmod = exportDate(date);
    if(!lastmod) { lastmod=exportDate(fallback); if(!fallbackPaths.has(path)) { fallbacks[type]=(fallbacks[type] || 0)+1; fallbackPaths.add(path); } }
    if (!lastmod) throw new Error(`Missing record/export date: ${type} ${path}`);
    if (revision) lastmod = latestDate([lastmod,revision]);
    groups[type].push({path,lastmod,...(priority != null ? {priority} : {})});
  };
  const snapshot = new Map();
  const districts = JSON.parse(await readFile(new URL('../portal/src/nsw-2023.json', import.meta.url), 'utf8'));
  const nsw = seats.electorates.filter(s => s.chamber === 'nsw_la');
  if (nsw.length) {
    if (nsw.length !== 93 || Object.keys(districts).length !== 93) throw Error('Incomplete NSW district list');
    const election = '/nsw-election-2027';
    add('static', election, latestDate(nsw.map(s=>s.representation_as_of),seatManifest.generated), undefined, seatManifest.generated, recordContext);
    for (const seat of nsw) {
      const slug = seat.slug.replace(/^nsw-nsw-la-nsw-/, '');
      if (districts[slug]?.name !== seat.name) throw Error('Unmatched NSW district: '+slug);
      add('electorates', election+'/'+slug, seat.representation_as_of, undefined, seatManifest.generated, recordContext);
    }
  }
  const donations = JSON.parse(await readFile(new URL('../portal/public/graph/political-donations.json', import.meta.url), 'utf8'));
  // The newest year's own address points at the main page until a later year replaces it.
  donations.years.forEach((y,i) => add('static','/money/political-donations'+(i ? '/'+y.year : ''),donations.downloaded,undefined,donations.downloaded,recordContext));
  if (hubs) {
    groups.hubs = hubs.pages;
    fallbacks.hubs = 0;
    // An estimates round is fingerprinted by its calendar entry and its lastmod (the transcripts are read
    // live), plus the agencies block where the round has one; the index by the whole calendar.
    const rounds = await optional('hubs/estimates-rounds.json');
    const estimatesSnapshot = async page => {
      if (page.path === '/estimates') return {rounds, lastmod: page.lastmod};
      const id = page.path.split('/').at(-1);
      return {round: rounds?.rounds.find(r => r.id === id) ?? null, lastmod: page.lastmod, agencies: await optional(`hubs/estimates-${id}.json`)};
    };
    for (const page of hubs.pages) snapshot.set(page.path,hash(page.path === '/estimates' || page.path.startsWith('/estimates/') ? await estimatesSnapshot(page) : page.path === '/sitting' ? hubs : hubs.weeks.find(w => page.path === `/sitting/${w.start}`)));
  }
  const instruments = await optional('instruments/manifest.json').catch(() => null);
  addInstrumentDiscovery(groups, instruments);
  if(groups.instruments) {
    const dates=new Map();
    for(const chunk of instruments.chunks) {
      const data=await read(chunk.path);
      for(const raw of data.records) {
        const r=unpack(raw,instruments.schemas,instruments.strings).source;
        dates.set(r.id,latestDate([r.asMadeRegisteredAt,...(r.versions || []).map(v=>v.registeredAt),...(r.statusHistory || []).map(v=>v.start),...(r.nameHistory || []).map(v=>v.start)],instruments.generated_at));
      }
    }
    fallbacks.instruments=0;
    for(const entry of groups.instruments) {
      const date=dates.get(entry.path.split('/').at(-1));
      if(date) entry.lastmod=latestDate([date,recordContext]); else fallbacks.instruments++;
    }
    fallbacks.static++; // the instrument directory uses its export snapshot
  }
  const audit = await optional('audit/manifest.json');
  addAuditDiscovery(groups, audit);
  if(groups.audit) { fallbacks.audit=groups.audit.length; fallbacks.static++; } // audit pages use the export snapshot until per-report tabled dates are read
  const beforeHubs = groups.static.length;
  addHubDataDiscovery(groups, await optional('budget/data.json'), await optional('vic-gifts/data.json'),
    [await optional('bills-tas/data.json'), await optional('bills-act/data.json')]);
  fallbacks.static += groups.static.length - beforeHubs;
  addVideoDiscovery(groups, await optional('video/senate.json'));
  const videoIndex = await optional('hubs/estimates-video.json');
  if (videoIndex?.hearings?.length && exportDate(videoIndex.updated)) {
    const lastmod = exportDate(videoIndex.updated);
    groups.static.push({path:'/video/estimates', lastmod});
    for (const h of videoIndex.hearings) groups.static.push({path:'/video/estimates/' + h.ref, lastmod});
  }
  const slugs = slugIndex(people).slugOf;
  const assets = new Map();
  const cachedRead = p => { if (!assets.has(p)) assets.set(p, read(p)); return assets.get(p); };
  const peopleDate = [roster.meta.generated,roster.meta.representation?.updated,seatManifest.generated].filter(Boolean).sort().at(-1);
  const recent=await optional('seo/recent-votes.json');
  for (const p of people) {
    if (!validId(p.name)) continue;
    const path = `/subject/person/${slugs.get(p.name) || personSlug(p.name)}`;
    const interest = p.pid ? await optional(`interests/${p.pid}.json`) : null;
    const record=votes[p.pid];
    const date = latestDate([p.last_changed_at,p.updated_at,p.last_speech_date,interest?.as_at,...Object.values(interest?.buckets || {}).flatMap(b=>b.items?.map(i=>i.date) || []),...(record?.for || []).map(v=>v.date),...(record?.against || []).map(v=>v.date),...(recent?.people?.[p.pid]?.recent || []).map(v=>v.date),p.rosterOnly?.asOf],peopleDate);
    add('people',path,date,undefined,peopleDate,profileLead(p) ? revised : null);
    const base = {person:p,votes:votes[p.pid] || null,interest};
    const html = (p.party_now || p.party || interest) ? (await renderPersonAnswer(p,cachedRead,slugs)).html : '';
    const named = namedDonors(html);
    snapshot.set(path,hash({...base,...(named.length ? {donors:named} : {})}));
  }
  const donors = new Map();
  for (const name of ['money.json','money.qld.json','money.vic.json']) {
    const money = await read(`graph/${name}`);
    for (const n of money.nodes) {
      if (!validId(n.label)) continue;
      const map = n.kind === 'donor' ? donors : null;
      if (map && !map.has(fold(n.label))) map.set(fold(n.label),{label:n.label,date:money.meta.generated});
    }
  }
  for (const p of await readPartyPages(read)) add('parties',p.href,null,undefined,p.lastmod || peopleDate);
  // The Worker resolves the reviewed explainer's organisation from the uncapped
  // federal graph. Don't admit other off-map names without a canonical check.
  const featured = 'Fox Group Holdings Pty Ltd';
  const receipts = await optional('graph/money-receipts.json');
  if (receipts?.nodes.some(n=>n.kind==='donor' && n.label===featured) && !donors.has(fold(featured)))
    donors.set(fold(featured),{label:featured,date:receipts.meta.generated});
  for (const p of donors.values()) if (p.label.length <= 120)
    add('donors',`/subject/donor/${encodeURIComponent(p.label)}`,null,undefined,p.date,recordContext);
  const {config,nominated,currentSource} = await vicDeclarationInputs();
  const declarations = projectDeclarations(currentSource,[...config.districts,...config.regions],nominated);
  for (const s of seats.electorates) {
    const date = latestDate([s.updated_at,s.representation_as_of,s.latest_election,s.abolished,s.established],seatManifest.generated);
    const revision = declarationFor(s,declarations) ? latestDate([revised,declarations.fetched]) : null;
    add('electorates',s.url,date,undefined,seatManifest.generated,revision || recordContext);
  }
  const divisions = new Map();
  for (const row of bills.bills) {
    if (!validId(row.key)) continue;
    const bill = await read(`bills/${row.key}.json`);
    const path = `/bill/${encodeURIComponent(row.key)}`;
    add('bills',path,billLastmod(bill,bills.generated_at),undefined,bills.generated_at);
    snapshot.set(path,hash(bill));
    for (const d of bill.divisions || []) if (validId(d.key)) divisions.set(d.key,d);
  }
  // The division export is authoritative and includes votes unrelated to bills.
  const indexnowDivisions=new Map(divisions);
  const divisionIndex=await read('divisions/index.json');
  for(const row of divisionIndex.divisions) {
    const d=await read(`divisions/${row.slug || `division-${row.key}`}.json`);
    divisions.set(d.key,d);
  }
  // Division pages are exported with votes.json, not with the bills (a paused bills source must
  // not turn every newer division's date into a fallback, as on 17 Oct).
  const divisionsAt = latestDate([bills.generated_at,votes._meta?.content_changed_at]);
  for (const [key,d] of divisions) {
    const path = `/doc/${encodeURIComponent(key.startsWith('division-') ? key : `division-${key}`)}`;
    add('divisions',path,latestDate([d.updated_at,d.date],divisionsAt),undefined,divisionsAt);
    if(indexnowDivisions.has(key)) snapshot.set(path,hash(indexnowDivisions.get(key)));
  }
  const grants = {};
  for (const jur of ['federal','qld']) {
    const data = grants[jur] = await read(`graph/grants.${jur}.json`);
    const recipientRecords=new Map();
    const shards=[...new Set(data.recipients.map(r=>r.sh))];
    for(const sh of shards) {
      const shard=await read(`grants/${jur}/shard-${String(sh).padStart(2,'0')}.json`);
      for(const r of Object.values(shard)) recipientRecords.set(r.id,r);
    }
    for (const r of data.recipients) {
      if (!validId(r.id) || ['individual','person','undisclosed'].includes(r.k)) continue;
      add('grant-recipients',`/money/grants/${jur}/recipient/${encodeURIComponent(r.id)}`,latestDate((recipientRecords.get(r.id)?.grants || []).flatMap(g=>[g.published,g.updated_at,g.s]),data.meta.generated),undefined,data.meta.generated,r.c === 1 ? recordContext : null);
    }
    for (const p of data.programs || []) {
      if (!validId(p.id)) continue;
      // Only indexed programs with an actual exported profile get discovery URLs.
      const row=resolveProgram(data.programs,p.id);
      if (!row) throw new Error(`Unresolved grant program: ${p.id}`);
      const profile=await read(`grants/${jur}/programs/${row.key || programKey(row.id)}.json`);
      if (profile.id !== row.id) throw new Error(`Grant program identity mismatch: ${p.id}`);
      add('grant-programs','/money/grants?' + new URLSearchParams({jur,program:row.id}),latestDate((profile.grants || []).flatMap(g=>[g.published,g.updated_at,g.s]),data.meta.generated),undefined,data.meta.generated);
    }
  }
  const supplierShards=new Map();
  for (const s of suppliers.suppliers) if (validId(s.id) && validId(s.name) && s.profile_path) {
    if(!supplierShards.has(s.profile_path)) supplierShards.set(s.profile_path,await read(s.profile_path));
    const profile=supplierShards.get(s.profile_path).profiles[s.id];
    add('suppliers',`/subject/supplier/${encodeURIComponent(s.id)}`,latestDate([profile.updated_at,...(profile.contracts || []).flatMap(c=>[c.published,c.start_date])],suppliers.meta.generated_at),0.2,suppliers.meta.generated_at,recordContext);
  }
  for (const a of agencies.agencies) if (validId(a.id)) {
    const profile=await read(a.profile_path);
    add('agencies',`/subject/agency/${encodeURIComponent(a.id)}`,latestDate([profile.updated_at,...(profile.contracts || []).flatMap(c=>[c.published,c.start_date])],agencies.meta.generated_at),undefined,agencies.meta.generated_at);
  }
  const campaignerNames = new Map();
  for (const c of campaigners?.entities || []) if (validId(c.name) && c.name.length <= 200) {
    const previous = campaignerNames.get(fold(c.name));
    if (!previous || (c.years?.length || 0) > (previous.years?.length || 0)) campaignerNames.set(fold(c.name),c);
  }
  for (const c of campaignerNames.values()) add('campaigners',`/subject/campaigner/${encodeURIComponent(c.name)}`,latestDate([c.updated_at,c.filed_at],campaigners.meta.generated),undefined,campaigners.meta.generated);
  for (const r of await officialReportCrawlEntries(optional)) add('official-reports',r.path,latestDate([r.updated,r.date],r.snapshot),undefined,r.snapshot,recordContext);
  for (const {path,lastmod} of explainerPages) add('topics-reports',path,lastmod);
  // The separate investigations are in the sitemap only while they are published.
  for (const r of published ? reports.reports : []) add('topics-reports',`/reports/${r.slug}`,r.updated,undefined,r.generated_at || corpus.version);
  for (const slug of Object.keys(TOPIC_NAMES)) add('topics-reports',`/subject/topic/${slug}`,null,undefined,corpus.version);
  for (const path of ['/official-reports',...Object.keys(REPORT_COLLECTIONS).map(reportRoot),'/','/ask','/money','/money/receipts','/money/grants','/bills','/connections','/map',...(published ? ['/reports'] : []),'/explore','/money/contracts','/money/state-contracts','/about','/methods','/stats','/declared','/expenses','/privacy','/support','/terms','/security','/subject/topic',...['person','party','donor','campaigner','supplier','agency','electorate'].map(d=>`/subject/${d}`)]) add('static',path,null,undefined,corpus.version);
  const result = sitemapFiles(groups);
  const out = join(root,'crawl');
  await rm(out,{recursive:true,force:true});
  await mkdir(join(out,'sitemaps'),{recursive:true});
  await writeFile(join(out,'sitemap.xml'),result.index);
  for (const f of result.files) await writeFile(join(out,f.path.slice(1)),f.body);
  await writeFile(join(out,'llms.txt'),llmsText(corpus,grants,instruments,audit,published));
  const entries = [...snapshot].sort(([a],[b])=>a.localeCompare(b,'en'));
  await writeFile(join(out,'indexnow.json'),JSON.stringify({entries}));
  await writeFile(join(out,'manifest.json'),JSON.stringify({counts:result.counts,lastmodFallbacks:fallbacks,files:result.files.map(({body,...f})=>f)},null,2)+'\n');
  return result.counts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const counts = await buildCrawl(fileURLToPath(new URL('../portal/public/',import.meta.url)));
  console.log('Crawl sitemap counts:',JSON.stringify(counts));
}
