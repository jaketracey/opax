import {actInvoicesSnapshot} from './act_invoices/table-snapshot.mjs';
import {stateContractSnapshot} from './state_contract_snapshot.mjs';
import {readFile, readdir, mkdir, writeFile, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, resolve, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {TABLE_DATASETS} from '../portal/src/table-datasets.mjs';
import {tableSchema,tableName,quote,arrayColumns} from './table-schema.mjs';
import {moneyFlowType} from '../portal/public/money-records.js';
import {instrumentTableRows} from '../portal/public/instruments.js';
import {categoryMembers,receiptFigures,partyMoneyData} from '../portal/public/register-tables.js';
import {interestHolder} from '../portal/public/interest-holder.js';
import {donorDisclosure,hasPartyReceipts} from '../portal/public/donor-disclosure.js';
import {contractTitle, placeholderContract, ausTenderURL} from '../portal/public/contracts-table.js';
import {divisionRows,votingRows,personVoteRecords} from '../portal/public/vote-tables.js';

const defaultRoot = fileURLToPath(new URL('../portal/public/', import.meta.url));
export async function interestTableRows(root) {
  const read = async name => JSON.parse(await readFile(join(root, name), 'utf8'));
  const rows = [];
  for (const file of (await readdir(join(root, 'interests'))).filter(f => f.endsWith('.json')).sort()) {
    if (['index.json', 'recent.json', 'ties-by-donor.json'].includes(file)) continue;
    const v = await read('interests/' + file);
    for (const [category, bucket] of Object.entries(v.buckets || {})) for (const [i, item] of (bucket.items || []).entries()) {
      const date = item.date || v.as_at || null;
      const row = {id: `${file.slice(0, -5)}:${category}:${i}`, name: v.name, category, holder: interestHolder(item.holder), jurisdiction: v.jurisdiction, chamber: v.chamber, description: item.description || '', date, year: Number(String(date || '').slice(0, 4)) || null, url: v.source_url || ''};
      rows.push({row});
    }
  }
  return rows;
}

/** Read existing public snapshots only. No database or network operations. */
export async function tableRows(root = defaultRoot, {moneyOnly = false, graphs: suppliedGraphs, partyGraphs: suppliedPartyGraphs, observe} = {}) {
  const read = async name => JSON.parse(await readFile(join(root, name), 'utf8'));
  const files = async name => (await readdir(join(root, name))).filter(f => f.endsWith('.json')).sort();
  const graphs = suppliedGraphs || await Promise.all(['/graph/money.json','/graph/money.qld.json','/graph/money.vic.json','/graph/money.tas.json'].map(name => read(name.slice(1))));
  // Connections are a drawing surface. Party tables are factual and use the
  // uncapped federal receipts; explicitly injected test graphs keep their scope.
  const partyGraphs = suppliedPartyGraphs || (suppliedGraphs ? suppliedGraphs : [await read('graph/money-receipts.json'), ...graphs.slice(1)]);
  const partyScopes = {};
  const rows = Object.fromEntries(Object.keys(TABLE_DATASETS).map(name => [name, []]));
  const add = (name,row) => rows[name].push({row});
  for (const [g,graph] of [...graphs, ...partyGraphs].entries()) {
    const partyTable = g >= graphs.length;
    const jurisdiction = ['federal','qld','vic','tas'][g % graphs.length], nodes = new Map(graph.nodes.map(n=>[n.id,n]));
    if (partyTable) for (const node of graph.nodes.filter(n=>n.kind==='party')) {
      const {scope} = partyMoneyData(graph,node.id);
      if (scope) (partyScopes[jurisdiction] ||= {})[node.label] = scope;
    }
    for (const [i,edge] of graph.edges.entries()) {
      const type = moneyFlowType(edge,nodes);if (!type) continue;
      // A receipt counts once, from the party's own return (receiptFigures), as the party page,
      // /api/register/party-money and the map card count it: the legacy total/count/byYear also
      // hold the donor's own declaration of the same gift. A typed edge with no receipts on the
      // party's returns (a flow only the donor's own return declares; hasPartyReceipts is false) is
      // left out, as the party page, the map and the Connections table leave it out. Graphs without
      // typed cells (the state graphs) and contract or grant edges keep their figures.
      if (type==='receipts' && !hasPartyReceipts(edge)) continue;
      const figures = type==='receipts' ? receiptFigures(edge) : null;
      const from = nodes.get(edge.source),to = nodes.get(edge.target);
      const donors = [from,to].filter(n=>n.kind==='donor');
      const identity=donors[0] ? donorDisclosure(donors[0]) : null;
      const row = {return_reference:identity?.reference || '',from_href:from.kind==='donor' ? donorDisclosure(from).href : from.profileUrl || '',to_href:to.kind==='donor' ? donorDisclosure(to).href : to.profileUrl || '',id:`${jurisdiction}:${i}`,from:from.label,to:to.label,type,jurisdiction,industry:donors[0]?.industry || '',amount:figures ? figures.total : edge.total,count:figures ? figures.count : edge.count ?? 0,firstYear:(figures ? figures.firstYear : edge.firstYear) ?? null,lastYear:(figures ? figures.lastYear : edge.lastYear) ?? null};
      if (!partyTable) add('money-connections',row);
      else if (type==='receipts') add('party-money',{...row,from:donorDisclosure(from).name});
    }
  }
  for (const s of (await read('suppliers.json')).suppliers) if (s.count > 0) add('suppliers', {id:s.id,name:s.name,abn:s.abn,jurisdiction:'federal',total:s.total,count:s.count,agency_count:s.agency_count,first_year:s.first_year,last_year:s.last_year});
  const contractIds = new Set();
  for (const file of await files('suppliers')) for (const s of Object.values((await read('suppliers/' + file)).profiles)) for (const c of s.contracts || []) {
    if (contractIds.has(c.id) || placeholderContract(c)) continue;
    contractIds.add(c.id);
    add('contracts', {id: c.id, title: contractTitle({...c,supplier:s.name}), supplier: s.name, supplier_id:s.id, agency: c.agency || '', procurement_method: c.procurement_method || '', jurisdiction: 'federal', amount: c.amount, start_date: c.start_date || null, end_date: c.end_date || null, description: c.description || '', url: ausTenderURL(c) || ''});
  }
  for (const jur of ['federal', 'qld']) {
    const index = await read(`graph/grants.${jur}.json`).catch(()=>({recipients:[]}));
    const profiles = new Set((index.recipients || []).map(r => String(r.id)));
    for (const file of (await files('grants/' + jur)).filter(f => f.startsWith('shard-'))) for (const r of Object.values(await read(`grants/${jur}/${file}`))) for (const [i, g] of (r.grants || []).entries()) {
      add('grants', {id: String(g.id ?? `${r.id}:${i}`), title: g.n || g.pr || g.id || '', recipient: r.n, agency: g.ag || '', program: g.pr || '', category: g.cat || '', jurisdiction: jur, amount: g.v, year: Number(String(g.fy || g.s || '').slice(0, 4)) || null, start_date: g.s || null, description: g.desc || '', url: g.guid ? `https://www.grants.gov.au/Ga/Show/${g.guid}` : '', electorate: g.el || 'Not recorded', recipientId: r.id, recipientKind: r.k || r.identity?.kind || '', recipientABNType: r.abr?.etype || r.abr?.type || r.identity?.type || '', recipientAvailable: profiles.has(String(r.id)) ? 1 : 0});
    }
  }
  const actInvoices=await actInvoicesSnapshot(root);
  rows['act-invoices']=actInvoices.rows;
  if (root === defaultRoot) rows['state-contracts'] = await stateContractSnapshot();
  const metadata={...(actInvoices.metadata ? {'act-invoices':actInvoices.metadata} : {}),'party-money':{scopes:partyScopes}};
  if (moneyOnly) return {rows,metadata};
  const bills = (await read('bills/index.json')).bills, billScopes = new Map(), stages = new Map();
  for (const bill of bills) {
    const seen = new Set();
    for (const division of (await read(`bills/${bill.key}.json`)).divisions || []) {
      const duplicate = [division.date,division.stage,division.ayes,division.noes,division.house].join('|');
      if (seen.has(duplicate)) continue;
      seen.add(duplicate);
      const scope = billScopes.get(division.key) || []; scope.push(bill.key); billScopes.set(division.key,scope);
      if (division.stage) stages.set(division.key,division.stage);
    }
  }
  const weeks = (await read('hubs/index.json')).weeks;
  for (const d of (await read('divisions/index.json')).divisions) {
    const v = await read('divisions/' + d.slug + '.json');
    const projected = divisionRows([{...v,title:v.name,stage:stages.get(d.key)}])[0];
    add('divisions', {...projected,id:v.slug,bill:billScopes.get(d.key) || [],sitting:v.jurisdiction==='federal' ? weeks.filter(w=>v.date>=w.start && v.date<=w.end).map(w=>w.start) : [],name:v.name,question:v.question,jurisdiction:v.jurisdiction,house:v.house,result:v.result,member_count:d.member_count,url:v.source_url});
  }
  // Preserve the schema-1 votes export byte for byte; this is a separate projection.
  const recent = await read('seo/recent-votes.json');
  const votes = await read('votes.json');
  for (const [person, v] of Object.entries(votes)) if (v && typeof v === 'object' && typeof v.name === 'string') {
    const records = personVoteRecords([person],votes,recent).rows;
    for (const [i,record] of votingRows(records,bills).entries()) add('votes', {...record,id:`${person}:${i}`,person,name:v.name,party:v.party,jurisdiction:v.jurisdiction,house:v.house,ayes:v.ayes,noes:v.noes,divisions_total:v.divisions_total,first_year:v.years?.[0] ?? null,last_year:v.years?.at(-1) ?? null});
  }
  const instruments = await read('instruments/index.json');
  const projected = new Map((await instrumentTableRows(path=>read(path.slice(1)),await read('instruments/manifest.json'),instruments.records)).map(row=>[row.id,row]));
  for (const values of instruments.records) {
    const v = Object.fromEntries(instruments.fields.map((field, i) => [field, values[i]]));
    add('instruments', {id: v.id, title: v.title, portfolios: projected.get(v.id).portfolios, type: v.type, status: v.status, commenced: v.commenced || null, year: projected.get(v.id).year, registered:projected.get(v.id).registered});
  }
  for (const v of (await read('audit/index.json')).records) add('audit-reports', {id: v.id, title: v.title, report_label: v.report_label, sectors: categoryMembers(v.sectors), entities: v.entities, jurisdiction: 'qld', number: v.number, year: Number(String(v.year).slice(0, 4)) || null, tabled_date: v.tabled_date, canonical_url: v.canonical_url});
  for (const entry of await interestTableRows(root)) add('interests',entry.row);
  return {rows,metadata};
}


const literal = value => value == null ? 'NULL' : typeof value === 'number' && Number.isFinite(value) ? String(value) : "'" + String(value).replaceAll("'","''") + "'";

/** Sanitised SQL chunks live outside public/. No raw source snapshot is copied. */
export async function buildTableSQL({root=defaultRoot,output=fileURLToPath(new URL('../portal/private/dt-api/sql/',import.meta.url)),datasets,metadata={}}={}) {
  if (!datasets) {const loaded=await tableRows(root);datasets=loaded.rows;metadata=loaded.metadata;}
  const includeAct=Boolean(metadata['act-invoices']);
  if (Boolean(datasets['act-invoices']?.length)!==includeAct) throw Error('ACT invoice rows and reviewed source receipt must be supplied together');
  const retainedDatasets = [
    ...(!includeAct ? ['act-invoices'] : []),
    ...(!datasets['state-contracts']?.length ? ['state-contracts'] : []),
  ];
  const active=Object.keys(TABLE_DATASETS).filter(name=>!retainedDatasets.includes(name));
  await mkdir(output,{recursive:true});
  for (const file of await readdir(output)) if (/^\d+-.*\.sql$|^manifest\.json$/.test(file)) await rm(join(output,file));
  const files=[],counts={},groups={};let bytes=0,part=0,group=null;
  // Each dataset is a self-contained group of files with its own content hash, so the reloader can
  // leave an unchanged dataset alone (scripts/reload_tables.mjs). Writes are billed per row and per index
  // entry, and a typical refresh changes one or two of the eleven datasets.
  const put=async (suffix,sql)=>{const file=String(part++).padStart(4,'0')+'-'+suffix+'.sql';await writeFile(join(output,file),sql);files.push(file);bytes+=Buffer.byteLength(sql);if(group){group.files.push(file);if(!group.done)group.hash.update(sql);}};
  // Creates any missing table and takes the data version away first: /api/table answers 503 until the
  // last file publishes the new version. Dataset hashes and the ACT receipt are left to their own groups.
  await put('schema',tableSchema(active)+"DELETE FROM table_meta WHERE key='version';\n");
  let sql='',pending=new Map();
  const insert=(prefix,values)=>{let list=pending.get(prefix)||[];if(list.length && Buffer.byteLength(prefix+' VALUES '+list.join(',')+','+values)>80_000){sql+=prefix+' VALUES '+list.join(',')+';\n';list=[];}list.push(values);pending.set(prefix,list);if(list.length>=100){sql+=prefix+' VALUES '+list.join(',')+';\n';pending.delete(prefix);}};
  const flush=async suffix=>{for(const [prefix,list]of pending)sql+=prefix+' VALUES '+list.join(',')+';\n';pending.clear();if(sql){await put(suffix,sql);sql='';}};
  for (const name of active) {
    const config=TABLE_DATASETS[name],table=tableName(name);counts[name]=0;
    group={files:[],hash:createHash('sha256')};
    // DROP and CREATE rather than DELETE: dropping is not billed per row, and the indexes, FTS index and
    // facets are rebuilt from scratch exactly as on a first load. The hash row goes first so a load cut
    // short inside this group reloads it next time.
    sql=`DELETE FROM table_meta WHERE key='hash:${name}';\n`+(name==='act-invoices' ? "DELETE FROM table_meta WHERE key='act-invoices';\n" : '')+`DROP TABLE IF EXISTS ${table}_fts;\nDROP TABLE IF EXISTS ${table}_facets;\nDROP TABLE IF EXISTS ${table};\n`+tableSchema([name]);
    for (const {row} of datasets[name] || []) {
      const rowid=++counts[name];
      const values=config.columns.filter(c=>!c.computed).map(c=>arrayColumns.has(c.key) && Array.isArray(row[c.key]) ? JSON.stringify(row[c.key]) : row[c.key] ?? null);
      const search=config.columns.filter(c=>!c.computed && (config.searchKeys ? config.searchKeys.includes(c.key) : !['url','canonical_url'].includes(c.key))).map(c=>Array.isArray(row[c.key]) ? row[c.key].join(' ') : row[c.key] ?? '').join(' ');
      insert(`INSERT INTO ${table} (rowid,${config.columns.filter(c=>!c.computed).map(c=>quote(c.key)).join(',')},search)`,`(${rowid},${[...values,search].map(literal).join(',')})`);
      const facets=config.columns.filter(c=>c.facet==='multi'||c.facet==='chips').flatMap(c=>[...new Set([row[c.key]].flat().filter(v=>v!=null&&v!==''))].map(value=>`(${literal(c.key)},${literal(value)},${rowid})`));
      for(const facet of facets)insert(`INSERT INTO ${table}_facets (key,value,rowid)`,facet);
      if (sql.length>2_000_000) await flush(name);
    }
    await flush(name);
    let tail=`INSERT INTO ${table}_fts (${table}_fts) VALUES ('rebuild');\n`;
    // Dataset receipt and rows become readable together only after the final version.
    if (name==='act-invoices') {
      if (!metadata['act-invoices']) throw Error('ACT invoice source receipt missing; reload held');
      tail+=`INSERT INTO table_meta VALUES ('act-invoices',${literal(JSON.stringify(metadata['act-invoices']))});\n`;
    }
    if (name==='party-money' && metadata['party-money']) {
      tail+=`INSERT INTO table_meta VALUES ('party-money',${literal(JSON.stringify(metadata['party-money']))});\n`;
    }
    group.hash.update(tail);
    const hash=group.hash.digest('hex').slice(0,24);group.done=true;
    await put(name+'-fts',tail+`INSERT INTO table_meta VALUES ('hash:${name}','${hash}');\n`);
    groups[name]={hash,files:group.files};group=null;
  }
  const version=createHash('sha256');for(const file of files)version.update(await readFile(join(output,file)));
  // Publish the data version after all projections and their indexes are loaded.
  await put('version',`INSERT INTO table_meta VALUES ('version','${version.digest('hex').slice(0,24)}');\nANALYZE;\n`);
  const manifest={files,bytes,counts,datasets:groups,publicAssets:0,retainedDatasets};
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
// CI uses metadata-only releases to skip private reload SQL preparation.
// --sql remains available to the separate table reload lane.
export function tableMetadataOnly(argv = process.argv.slice(2), env = process.env) {
  if (argv.includes('--metadata-only') && argv.includes('--sql')) throw new Error('Conflicting table build modes');
  return !argv.includes('--sql') && (argv.includes('--metadata-only') || env.OPAX_TABLE_METADATA_ONLY === '1');
}
export async function buildTableAssets({root=defaultRoot, output, metadataOnly=false, datasets, metadata}={}) {
  if (metadataOnly) return {publicAssets:0};
  if (!datasets) {const loaded=await tableRows(root);datasets=loaded.rows;metadata=loaded.metadata;}
  return buildTableSQL({root,output,datasets,metadata});
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const result=await buildTableAssets({metadataOnly:tableMetadataOnly()});
    console.log(JSON.stringify({sqlFiles:result.files?.length || 0,bytes:result.bytes || 0,...(result.counts?{rows:result.counts}:{}),publicTableAssets:0}));
  } catch {console.error('Table load preparation failed; no source identities are logged.');process.exitCode=1;}
}
