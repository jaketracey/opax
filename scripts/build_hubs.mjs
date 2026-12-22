// Built on every nightly deploy from published exports. No network or new cron.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { sittingCalendar } from './sitting_calendar.mjs';
import { day, deriveWeek, latest, recentWindow, recentRecords } from '../portal/public/hubs-data.js';

export async function buildHubs(root, configRoot = fileURLToPath(new URL('./hubs/', import.meta.url))) {
  const read = async p => JSON.parse(await readFile(join(root, p.replace(/^\//, '')), 'utf8'));
  const config = async p => JSON.parse(await readFile(join(configRoot, p), 'utf8'));
  const [calendar, estimates, rounds, billsIndex, divisionsIndex, agencies, grants, corpus] = await Promise.all([
    sittingCalendar(config), config('estimates-2026-10.json'), config('estimates-rounds.json'), read('bills/index.json'),
    read('divisions/index.json'), read('agencies.json'), read('graph/grants.federal.json'), read('corpus.json'),
  ]);
  const titles = new Map();
  const bills = [];
  for (const row of billsIndex.bills) {
    const b = await read(`bills/${row.key}.json`);
    for (const d of b.divisions || []) if (d.title) titles.set(d.key.replace(/^division-/, ''), d.title);
    if (calendar.periods.some(w => w.start <= day(b.introduced) && day(b.introduced) <= w.end)) {
      bills.push(Object.fromEntries(['key','title','jurisdiction','introduced','originating_house','sponsor','sponsor_person_id','portfolio','summary','sources'].map(k => [k,b[k] ?? null])));
    }
  }
  const divisions = [];
  const latestFederalDivision = latest(divisionsIndex.divisions.filter(r => r.jurisdiction === 'federal' || /^(?:au-)?federal-/.test(r.key)).map(r => r.date));
  for (const row of divisionsIndex.divisions) {
    if (!/^(?:au-)?federal-/.test(row.key) || !calendar.periods.some(w => w.start <= day(row.date) && day(row.date) <= w.end)) continue;
    const d = await read(`divisions/${row.slug}.json`);
    divisions.push(Object.fromEntries(['key','slug','title','name','question','date','house','jurisdiction','result','ayes','noes','source_url'].map(k => [k,k === 'title' ? d.title || titles.get(d.key) || null : d[k] ?? null])));
  }
  const weeks = calendar.periods.map(w => deriveWeek(w,bills,divisions,calendar.updated));
  const contractWindow = recentWindow(agencies.meta.generated_at);
  const grantWindow = recentWindow(grants.meta.generated);
  const wanted = new Set(estimates.committees.flatMap(c => c.program?.agencies || c.portfolios.flatMap(p => p.agencies)));
  const records = new Map();
  for (const name of wanted) {
    const entry = agencies.agencies.find(a => a.name === name);
    if (!entry) throw new Error(`Unknown configured portfolio agency: ${name}`);
    const profile = await read(entry.profile_path);
    records.set(name,{ id:entry.id,name:entry.name,contracts:recentRecords(profile.contracts,contractWindow,'published','amount'),grants:{ count:0,total:0,largest:[] } });
  }
  const agencyGrants = new Map([...wanted].map(n => [n,[]]));
  const names = new Map([...wanted].flatMap(n => [[n,n],...(estimates.grant_agency_aliases?.[n] || []).map(alias => [alias,n])]));
  for (const file of (await readdir(join(root,'grants/federal'))).filter(f => /^shard-\d+\.json$/.test(f)).sort()) {
    const shard = await read(`grants/federal/${file}`);
    for (const recipient of Object.values(shard)) for (const g of recipient.grants || []) {
      const name = names.get(g.ag);
      if (!name) continue;
      agencyGrants.get(name).push({ id:g.id,value:g.v,title:g.n || g.pr || g.id,date:g.s,
        recipient:recipient.n,
        url:g.guid ? `https://www.grants.gov.au/Ga/Show/${encodeURIComponent(g.guid)}` : 'https://www.grants.gov.au/Ga/List',
        link_scope:g.guid ? 'award' : 'source_register' });
    }
  }
  // Strip every funding/donor/party field from the projection before publication.
  for (const [name,a] of records) {
    a.contracts.largest = a.contracts.largest.map(c => Object.fromEntries(['id','title','supplier','amount','published','start_date','url','link_scope'].map(k => [k,c[k] ?? null])));
    a.grants = recentRecords(agencyGrants.get(name),grantWindow,'date','value');
  }
  const estimatePage = { ...estimates,contractWindow,grantWindow,contractUpdated:agencies.meta.generated_at,grantUpdated:grants.meta.generated,
    agencies:[...records.values()].sort((a,b) => a.name.localeCompare(b.name,'en')) };
  const estimatesLastmod = latest([estimates.updated,agencies.meta.generated_at,grants.meta.generated]);
  // Every round in the estimates calendar is a page. A round's transcripts are read live, so its date
  // here is the later of the calendar check and its last hearing day (plus the agencies block's data).
  if (!rounds.rounds.some(r => r.id === estimates.id)) throw new Error(`Estimates round ${estimates.id} is not in estimates-rounds.json`);
  for (const r of rounds.rounds) if (!/^\d{4}-\d{2}$/.test(r.id) || !r.days.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= r.start)) throw new Error(`Bad estimates round ${r.id}`);
  const roundLastmod = r => latest([r.id === estimates.id ? estimatesLastmod : '', r.end <= rounds.updated ? r.end : rounds.updated]);
  const pages = [{path:'/sitting',lastmod:latest(weeks.map(w => w.lastmod))},...weeks.map(w => ({path:`/sitting/${w.start}`,lastmod:w.lastmod})),
    {path:'/estimates',lastmod:latest(rounds.rounds.map(roundLastmod))},...rounds.rounds.map(r => ({path:`/estimates/${r.id}`,lastmod:roundLastmod(r)}))];
  await mkdir(join(root,'hubs'),{recursive:true});
  const billUpdated = day(billsIndex.generated_at);
  if (!billUpdated) throw new Error('The retained bills snapshot must have its own date');
  const snapshotDate = day(corpus.version);
  if (!snapshotDate) throw new Error('The published corpus snapshot must have a date');
  await writeFile(join(root,'hubs/index.json'),JSON.stringify({updated:calendar.updated,snapshotDate,billUpdated,latestFederalDivision,sources:calendar.sources,weeks,pages})+'\n');
  await writeFile(join(root,`hubs/estimates-${estimates.id}.json`),JSON.stringify(estimatePage)+'\n');
  const {note: _note, ...publishedRounds} = rounds;
  await writeFile(join(root,'hubs/estimates-rounds.json'),JSON.stringify(publishedRounds)+'\n');
  return {weeks:weeks.length,agencies:records.size,pages:pages.length};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('Hubs:',JSON.stringify(await buildHubs(fileURLToPath(new URL('../portal/public/',import.meta.url)))));
