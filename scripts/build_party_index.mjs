#!/usr/bin/env node
// Party members as the division records name them: who voted under each party
// label, how often, and when last. The roster (parliamentarians.json) records one
// party per person, so a member who sat for a minor party ("Gerard Rennick People
// First") is listed under it only here. Party pages join this to the roster in the
// browser, so the file never goes stale against the roster. Many division rows
// give a member's latest party on every vote; the export replaces those a dated
// record contradicts (scripts/vote_parties.py), but where no dated record covers
// the date the latest party stays. So a row says who sat under a label, not from
// when: no start date is published.
//
// State members rarely vote in these records, and the roster has no party for
// most of them, so a minor state party ("Animal Justice Party") had no members at
// all. seat_rosters adds the party a verified electorate roster records for a
// roster person whose own record carries none: the same fallback the person page
// uses (portal/public/roster-party.js), unambiguous or nothing, never a surname.
// Each entry carries the roster's seat and date, and next_election: the first
// election after that date the repository records for the jurisdiction (the
// committed scripts/hubs/<jur>-election-<year>.json configs and the electorate
// release's election dates). After it, the roster no longer says who sits.
// It also lists the members of a chamber's latest dated official list, inside
// the reviewed term window (officialListMembers), party or not: the NSW and SA
// Councils have no verified electorate roster, so their sitting members were listed as former.
//
// bills lists the bills a party's member sponsored, as the bills register records the sponsor's party
// (sponsoredBills): the party pages' "Bills sponsored", and a page for a party the record names only there.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {referenceOnlyPeople,rosterFold,rosterProfileParty} from '../portal/public/roster-party.js';
import {personUrl} from '../portal/public/canonical-urls.js';
const SCRIPTS=dirname(fileURLToPath(import.meta.url));
const PUBLIC=join(SCRIPTS,'..','portal','public');
export const PARTY_INDEX='/graph/party-members.json';
// Presiding-officer codes stand in the party field on the days a member chaired.
const NOT_A_PARTY=/^(?:PRES|DPRES|SPK|DSPK|CWM|CHAIR)$/i;

const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;

/** Party -> roster people whose only party is a verified seat roster's, with the roster's seat and date, and
 *  the first recorded election in that jurisdiction after the date (null when none is recorded).
 *  `elections` maps a jurisdiction to its election days. */
export function seatRosterMembers(people,electorates,elections={},reference=[],windows={}) {
  const out={};
  // With no recorded election after the roster, the chamber's reviewed term end (scripts/roster_service.json
  // snapshot_party_windows, the next periodic election) ends it, as it does for an official-list entry: a
  // member the release now seats from that same list keeps the end the list gave them.
  const termEnd=(chamber,date)=>{const end=windows[chamber]?.end;return ISO_DAY.test(String(end || '')) && end>date ? end : null;};
  const recorded=(jur,asOf)=>(elections[jur] || []).filter(d=>ISO_DAY.test(d) && d>asOf).sort()[0] || null;
  const nextElection=(jur,asOf,chamber)=>recorded(jur,asOf) || termEnd(chamber,asOf);
  // A sitting member with no roster row at all (referenceOnlyPeople): the Worker adds them to its roster, so
  // the index lists them too, with `reference` set. The party is their first current seat's, as the Worker
  // files them; no party, no entry.
  for(const {person,seats} of referenceOnlyPeople(people,reference)){
    const seat=seats[0],party=typeof seat.party==='string' ? seat.party.trim() : '';
    if(!party || !ISO_DAY.test(String(seat.as_of || '')))continue;
    (out[party] ||= []).push({name:person.name,pid:person.legacy_person_id || person.person_id || null,jurisdiction:seat.jurisdiction || null,
      chamber:seat.chamber || null,electorate:seat.name,as_of:seat.as_of,next_election:nextElection(seat.jurisdiction,seat.as_of,seat.chamber),reference:true});
  }
  for(const p of people || []){
    const r=rosterProfileParty(p,electorates);
    if(!r)continue;
    const seat=(p.representation || []).find(x=>rosterFold(x.electorate)===rosterFold(r.electorate)) || {};
    const next=nextElection(seat.jurisdiction,r.as_of,seat.chamber);
    (out[r.party] ||= []).push({name:p.name,pid:p.pid || null,jurisdiction:seat.jurisdiction || null,chamber:seat.chamber || null,
      electorate:r.electorate,as_of:r.as_of,next_election:next});
  }
  const sorted={};
  for(const party of Object.keys(out).sort((a,b)=>a.localeCompare(b)))
    sorted[party]=out[party].sort((a,b)=>a.name.localeCompare(b.name));
  return sorted;
}

/** Party -> roster people on their chamber's latest dated official list (public/data/roster-list-parties.json,
 *  "official list" observations from scripts/roster_state_evidence.json), added to `out` (seatRosterMembers'
 *  result) in the same shape. Most states publish no verified electorate roster for their upper house, and a
 *  member whose record carries a party (from that same list) was skipped there, so a sitting MLC was listed as
 *  former. The list says who sat on its date. It counts only when it is the chamber's latest, dated inside the
 *  chamber's reviewed current term (scripts/roster_service.json snapshot_party_windows: no window, no entries;
 *  its `end`, the next periodic election, stands in for next_election when no later election is recorded),
 *  and the person has no later dated service record that ends their service. Only an exact full name or listed
 *  alias, or a reviewed Hansard print the list entry records (`prints`, "K.J. Maher"), in a chamber the row sat
 *  in, matches; two parties or seats at that date give nothing. A person already
 *  listed from a seat roster in that chamber is not listed twice. */
export function officialListMembers(people,observations,windows={},elections={},out={}) {
  const nextElection=(jur,asOf)=>(elections[jur] || []).filter(d=>ISO_DAY.test(d) && d>asOf).sort()[0] || null;
  const lists=(observations || []).filter(o=>o?.basis==='official list' && ISO_DAY.test(String(o.as_of || '')) &&
    typeof o.party==='string' && o.party.trim());
  const latest={};
  for(const o of lists)if(!latest[o.chamber] || o.as_of>latest[o.chamber])latest[o.chamber]=o.as_of;
  const names=o=>[o.name,...(o.aliases || [])].map(rosterFold);
  // A reviewed Hansard print the list entry records ("K.J. Maher": SA Hansard names its members only so), for
  // this rule only: roster-party.js never reads `prints`, so a print gives no profile a party.
  const listNames=o=>[...names(o),...(o.prints || []).map(rosterFold)];
  // With no recorded election after the list, the window's reviewed end (the next periodic election) ends it.
  const termEnd=(chamber,date)=>{const end=windows[chamber]?.end;return ISO_DAY.test(String(end || '')) && end>date ? end : null;};
  const listed=new Set(Object.values(out).flat().map(m=>`${rosterFold(m.name)}|${m.chamber}`));
  for(const p of people || []){
    const name=rosterFold(p.name);
    if(!name.includes(' '))continue;
    for(const chamber of p.chambers || []){
      const date=latest[chamber],start=windows[chamber]?.start;
      if(!date || !ISO_DAY.test(String(start || '')) || date<start || listed.has(`${name}|${chamber}`))continue;
      const hits=lists.filter(o=>o.chamber===chamber && o.as_of===date && listNames(o).includes(name));
      if(!hits.length || new Set(hits.map(o=>o.party.trim())).size!==1 || new Set(hits.map(o=>rosterFold(o.electorate))).size!==1)continue;
      const left=(observations || []).some(o=>o?.basis==='service record' && o.chamber===chamber && String(o.as_of || '')>=date &&
        names(o).includes(name));
      if(left)continue;
      const o=hits[0];
      (out[o.party.trim()] ||= []).push({name:p.name,pid:p.pid || null,jurisdiction:o.jurisdiction || null,chamber,
        electorate:o.electorate || null,as_of:date,next_election:nextElection(o.jurisdiction,date) || termEnd(chamber,date)});
      listed.add(`${name}|${chamber}`);
    }
  }
  const sorted={};
  for(const party of Object.keys(out).sort((a,b)=>a.localeCompare(b)))
    sorted[party]=out[party].sort((a,b)=>a.name.localeCompare(b.name) || String(a.chamber).localeCompare(String(b.chamber)));
  return sorted;
}

/** The members a chamber's last list before its current parliament named, who sit in neither house of the new one:
 *  added to `out` with that list's date and the election that followed it, so a defeated or retired member stays on
 *  their party's page, on the roster of that date and never as sitting. The chamber needs a reviewed term window
 *  (snapshot_party_windows) and a list inside it; without the new list nobody is known to have left. Matching is
 *  officialListMembers': an exact full name or listed alias, in a chamber the row sat in, one party and one seat. */
export function departedMembers(people,observations,windows={},elections={},reference=[],out={}) {
  const lists=(observations || []).filter(o=>o?.basis==='official list' && ISO_DAY.test(String(o.as_of || '')) && typeof o.party==='string' && o.party.trim());
  const names=o=>[o.name,...(o.aliases || [])].map(rosterFold);
  const seated=new Set(Object.values(out).flat().map(m=>`${rosterFold(m.name)}|${m.jurisdiction}`));
  for(const [chamber,window] of Object.entries(windows)){
    const own=lists.filter(o=>o.chamber===chamber),start=window?.start;
    if(!ISO_DAY.test(String(start || '')) || !own.some(o=>o.as_of>=start))continue;
    const date=own.map(o=>o.as_of).filter(d=>d<start).sort().at(-1);
    const before=own.filter(o=>o.as_of===date),now=new Set(lists.filter(o=>o.as_of>=start && o.jurisdiction===before[0]?.jurisdiction).flatMap(names));
    for(const o of before){
      const mine=names(o),party=o.party.trim();
      if(mine.some(n=>now.has(n) || seated.has(`${n}|${o.jurisdiction}`)) || before.filter(x=>names(x).some(n=>mine.includes(n))).length!==1)continue;
      const rows=(people || []).filter(p=>rosterFold(p.name).includes(' ') && (p.chambers || []).includes(chamber) && mine.includes(rosterFold(p.name)));
      const known=rows.length ? rows : (reference || []).filter(p=>[p.name,...(p.aliases || [])].some(n=>mine.includes(rosterFold(n))) &&
        (p.electorates || []).some(e=>e.chamber===chamber));
      if(known.length!==1)continue;
      const p=known[0],next=(elections[o.jurisdiction] || []).filter(d=>ISO_DAY.test(d) && d>date).sort()[0] || start;
      (out[party] ||= []).push({name:p.name,pid:(rows.length ? p.pid : p.legacy_person_id || p.person_id) || null,jurisdiction:o.jurisdiction,chamber,
        electorate:o.electorate || null,as_of:date,next_election:next,...(rows.length ? {} : {reference:true})});
    }
  }
  const sorted={};
  for(const party of Object.keys(out).sort((a,b)=>a.localeCompare(b)))
    sorted[party]=out[party].sort((a,b)=>a.name.localeCompare(b.name) || String(a.chamber).localeCompare(String(b.chamber)));
  return sorted;
}

/** Jurisdiction -> election days the repository records: the electorate release's coverage, and each
 *  committed election hub config (scripts/hubs/vic-election-2026.json: election_day). */
export function recordedElections(manifest,hubsDir=join(SCRIPTS,'hubs')) {
  const out={};
  const add=(jur,day)=>{if(jur && ISO_DAY.test(String(day || '')))(out[jur] ||= new Set()).add(day);};
  for(const [jur,c] of Object.entries(manifest?.coverage?.jurisdictions || {}))for(const day of c.election_dates || [])add(jur,day);
  for(const file of readdirSync(hubsDir).filter(f=>/^[a-z]+-election-\d{4}\.json$/.test(f)).sort())
    add(file.split('-')[0],JSON.parse(readFileSync(join(hubsDir,file),'utf8')).election_day);
  return Object.fromEntries(Object.entries(out).map(([jur,days])=>[jur,[...days].sort()]));
}

/** Houses whose term ended before their election day. From that day nobody is a member of the house, so a
 *  roster dated before it no longer says who sits, although the election has not been held. The Victorian
 *  Legislative Assembly expired on 3 November 2026 (recorded in scripts/hubs/electorate-dissolutions.json), and
 *  the Legislative Council's members hold their seats only until the Assembly ends (Constitution Act 1975
 *  (Vic) s 28). Reviewed by hand: add a house only on a dated source. */
export const ENDED_HOUSES=[{jurisdiction:'vic',chambers:['vic_la','vic_lc'],ended:'2026-11-03'}];

/** Each seat-roster entry gains `house_ended` when its house ended after the roster's date: the party pages
 *  stop listing the member as sitting from that day (party-page.js partyMembers), not from the election day. */
export function withEndedHouses(seats,ended=ENDED_HOUSES) {
  const out={};
  for(const [party,members] of Object.entries(seats))out[party]=members.map(m=>{
    const end=ended.find(h=>h.jurisdiction===m.jurisdiction && h.chambers.includes(m.chamber) && ISO_DAY.test(String(m.as_of || '')) && m.as_of<h.ended);
    return end ? {...m,house_ended:end.ended} : m;
  });
  return out;
}

/** A division row whose address is a seat-only member's (`reference`), from a parliament that member has not sat in, is
 *  another person of the same name: Senator Steve Martin's votes of 2018 and 2019 are not those of Steve Martin, elected
 *  for Benambra in 2026. It is marked `namesake`, and the party pages keep it apart (party-page.js partyMembers). */
export function markNamesakes(rows,parliamentsOf,seats) {
  const own=new Map();
  for(const m of Object.values(seats).flat())if(m.reference)own.set(personUrl(m.name),(own.get(personUrl(m.name)) || new Set()).add(m.jurisdiction));
  for(const row of rows){
    const theirs=row.slug && own.get(`/subject/person/${row.slug}`);
    if(theirs && ![...(parliamentsOf(row) || [])].some(j=>theirs.has(j)))row.namesake=true;
  }
  return rows;
}

function seatRosters(publicRoot) {
  const people=JSON.parse(readFileSync(join(publicRoot,'parliamentarians.json'),'utf8')).people;
  const manifest=JSON.parse(readFileSync(join(publicRoot,'electorates','manifest.json'),'utf8'));
  const asset=url=>JSON.parse(readFileSync(join(publicRoot,...String(url).split('/').filter(Boolean)),'utf8'));
  const elections=recordedElections(manifest);
  const windows=JSON.parse(readFileSync(join(SCRIPTS,'roster_service.json'),'utf8')).snapshot_party_windows;
  const reference=asset(manifest.people_url).people;
  const seats=seatRosterMembers(people,asset(manifest.index_url).electorates,elections,reference,windows);
  const lists=JSON.parse(readFileSync(join(publicRoot,'data','roster-list-parties.json'),'utf8')).observations;
  return withEndedHouses(departedMembers(people,lists,windows,elections,reference,officialListMembers(people,lists,windows,elections,seats)));
}

/** Party -> the bills the federal bills register records a sponsor of that party for, newest first: key, title,
 *  introduction date and status, and a dead bill's exact ending (ended_label) when the export names one. Only the sponsor-party spellings the export accepts (public/facts/sponsor-parties.json),
 *  so a party known only as a sponsor's party ("Rex Patrick Team") has a page with its bills. */
export function sponsoredBills(bills,accepted) {
  const ok=new Set(accepted || []),out={};
  for(const b of bills || []){
    const party=String(b?.sponsor_party || '').trim();
    if(!party || !ok.has(party) || !b.key)continue;
    (out[party] ||= []).push({key:b.key,title:b.short_title || b.title || b.key,introduced:b.introduced || null,status:b.status || null,
      ...(b.ended_label ? {ended_label:b.ended_label} : {})});
  }
  const sorted={};
  for(const party of Object.keys(out).sort((a,b)=>a.localeCompare(b)))
    sorted[party]=out[party].sort((a,b)=>String(b.introduced || '').localeCompare(String(a.introduced || '')) || a.key.localeCompare(b.key));
  return sorted;
}

export function partyIndexFile(publicRoot=PUBLIC) {
  const dir=join(publicRoot,'divisions');
  const parties=new Map(),parliaments=new Map();
  for(const file of readdirSync(dir).filter(f=>/^division-.+\.json$/.test(f)).sort()){
    const division=JSON.parse(readFileSync(join(dir,file),'utf8'));
    const date=String(division.date || '');
    for(const m of division.members || []){
      const party=String(m.party || '').trim(), name=String(m.name || '').trim();
      if(!party || !name || NOT_A_PARTY.test(party))continue;
      const members=parties.get(party) || new Map();
      parties.set(party,members);
      const key=m.person_slug || name.toLowerCase();
      const row=members.get(key) || {name,slug:m.person_slug || null,last:date,divisions:0};
      row.divisions++;
      parliaments.set(row,(parliaments.get(row) || new Set()).add(division.jurisdiction));
      if(date>row.last)row.last=date;
      members.set(key,row);
    }
  }
  const out={};
  for(const [party,members] of [...parties].sort((a,b)=>a[0].localeCompare(b[0])))
    out[party]=[...members.values()].sort((a,b)=>b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
  const read=path=>JSON.parse(readFileSync(join(publicRoot,...path.split('/')),'utf8')),index=read('bills/index.json');
  const seat_rosters=seatRosters(publicRoot);
  markNamesakes([...parties.values()].flatMap(m=>[...m.values()]),row=>parliaments.get(row),seat_rosters);
  return {version:1,source:'Recorded divisions (They Vote For You and the parliamentary division records); verified electorate rosters; the federal bills register',
    parties:out,seat_rosters,bills:sponsoredBills(index.bills,read('facts/sponsor-parties.json')),
    bills_generated_at:typeof index.generated_at==='string' ? index.generated_at : null};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const text=JSON.stringify(partyIndexFile())+'\n',path=join(PUBLIC,PARTY_INDEX);
  const before=(()=>{try{return readFileSync(path,'utf8')}catch{return ''}})();
  if(process.argv.includes('--check')){
    if(before!==text){console.error('build_party_index: stale; run build:parties.');process.exitCode=1;}
    else console.log('build_party_index: current.');
  }else if(before!==text){writeFileSync(path,text);console.log('build_party_index: written.');}
  else console.log('build_party_index: current.');
}
