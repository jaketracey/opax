import {applyQuery,guardTableURL,type Row} from '../public/datatable.js'
import {registerTableHTML,stateBillsTableConfig,stateBillsTableQuery} from '../public/register-tables.js'
import {PERSON_PATHS} from '../public/party-page.js'
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
type Receipt={source_url:string;snapshot:string;sha256:string}
type Licence={status:string;name:string;policy_url:string;policy_receipt:Receipt;text_allowed:boolean;hold_reason:string}
type Event=Receipt & {stage:string;date:string;house:string|null}
export type StateBill=Receipt & {key:string;jurisdiction:'tas'|'act';source_id:string|null;title:string;parliament:number|null;sponsor_name:string|null;
  introduced_date:string|null;introduction_basis:string;status:string;status_as_of:string;source_updated_date:string|null;stage:string|null;last_action:Event|null;
  events:Event[];sources:(Receipt & {kind:string;label:string;url:string;document_date:string|null;body_status:string})[];licence:Licence;
  official:{name:string;href:string}|null;source_notes?:string[];metadata_receipts?:Receipt[];version_index_missing?:boolean;bill_url?:string|null}
export type StateBillsHub={schema:number;jurisdiction:'tas'|'act';generated_at:string;scope:string;licence:Licence;bills:StateBill[]}
export type StateBillsRead=(jurisdiction:'tas'|'act')=>Promise<StateBillsHub>
const origins={tas:'https://www.parliament.tas.gov.au',act:'https://www.parliament.act.gov.au'}
const names={tas:'Tasmania',act:'ACT'}
const statuses:Record<string,string>={before_parliament:'Before Parliament',passed:'Passed',assented:'Royal assent',lapsed:'Lapsed',withdrawn:'Discharged / withdrawn',negatived:'Negatived',unknown:'Status not established'}
const sha=(v:string)=>/^[a-f0-9]{64}$/.test(v)
const source=(r:Receipt,j:'tas'|'act')=>typeof r?.source_url==='string' && r.source_url.startsWith(origins[j]+'/') && sha(r.sha256) && Boolean(r.snapshot)
const normal=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase()
const safeLink=(s:string)=>/^https?:\/\/(?:www\.)?(?:parliament\.(?:tas|act)\.gov\.au|legislation\.act\.gov\.au|hansard\.act\.gov\.au)\//.test(s)
export const stateBillsReader=(assets:Fetcher):StateBillsRead=>async j=>{
  const response=await assets.fetch(new Request(`https://opax.com.au/bills-${j}/data.json`))
  if(!response.ok)throw Error('Registry unavailable')
  return response.json() as Promise<StateBillsHub>
}
/** Metadata-only serving boundary: document bodies and extra fields never render. */
export function clearedStateBills(h:StateBillsHub):StateBill[]{
  if(!h || h.schema!==1 || !['tas','act'].includes(h.jurisdiction) || !Array.isArray(h.bills))return []
  const j=h.jurisdiction,policy=j==='tas'?origins[j]+'/':origins[j]+'/functions/footer/reuse-policy'
  const rows:StateBill[]=h.bills.filter(b=>b?.jurisdiction===j && new RegExp(`^au-${j}-[a-z0-9-]+$`).test(b.key) && typeof b.title==='string'
    && source(b,j) && b.licence?.status==='metadata-only' && b.licence.text_allowed===false && b.licence.policy_url===policy && source(b.licence.policy_receipt,j) && b.licence.policy_receipt.source_url===policy
    && Array.isArray(b.events) && Array.isArray(b.sources) && b.events.every(e=>source(e,j) && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    && b.sources.every(d=>d.body_status==='held' && safeLink(d.url))
    && (!b.last_action || b.events.some(e=>e.date===b.last_action?.date && e.stage===b.last_action.stage && e.source_url===b.last_action.source_url && e.sha256===b.last_action.sha256))
    && Object.hasOwn(statuses,b.status)).map(b=>({...b,
      metadata_receipts:Array.isArray(b.metadata_receipts)?b.metadata_receipts.filter(r=>source(r,j)):[],
      official:b.official && normal(b.sponsor_name||'')===normal(b.official.name) && PERSON_PATHS.exact[b.official.name]===b.official.href?b.official:null}))
  if(j==='act') reconcileActDocuments(rows)
  else for(const b of rows) b.sources=b.sources.map(d=>d.kind==='text' && /^(Clause notes|Fact sheet) \(Reprint of Bill\)$/i.test(d.label)
    ? {...d,kind:'explanatory'} : d)
  return rows
}
const actTitleId=(url?:string|null)=>url?.match(/^https?:\/\/(?:www\.)?legislation\.act\.gov\.au\/b\/(db_\d+)\/?$/)?.[1]
const actTextId=(url:string)=>url.match(/^https?:\/\/(?:www\.)?legislation\.act\.gov\.au\/(?:View|DownloadFile)\/b\/(db_\d+)\//)?.[1]
const sameReceipt=(a:Receipt,b:Receipt)=>a.sha256===b.sha256 && a.source_url===b.source_url && a.snapshot===b.snapshot

// Older exports flattened headings marked up as paragraphs into the preceding
// bill. Work only on the cleared copies and keep the original volume receipt.
function reconcileActDocuments(rows:StateBill[]){
  const owners=new Map<string,StateBill|null>()
  for(const b of rows){
    const id=actTitleId(b.bill_url)
    if(!id)continue
    if(!b.source_id && b.sources.some(d=>d.kind==='text' && actTextId(d.url)===id && sameReceipt(d,b))) b.source_id=id
    if(id===b.source_id)owners.set(id,owners.has(id)?null:b)
  }
  for(const b of rows){
    if(!b.sources.length)continue
    const docs=b.sources, kept:StateBill['sources']=[]
    for(let i=0;i<docs.length;i++){
      const d=docs[i], heading=actTitleId(d.url), id=heading || actTextId(d.url)
      if(!id || id===b.source_id){
        kept.push(id && d.kind==='related' && /^presented$/i.test(d.label) ? {...d,kind:'text'} : d)
        continue
      }
      const owner=owners.get(id)
      if(heading){
        // Never attach another title's block to this bill, even if the
        // intended recipient cannot be verified from the retained metadata.
        let end=i+1
        while(end<docs.length && !actTitleId(docs[end].url))end++
        const group=docs.slice(i+1,end)
        if(owner?.version_index_missing && !owner.sources.length && owner.parliament===b.parliament
          && owner.title===d.label && sameReceipt(d,b) && b.source_url.endsWith('/bills_volume')
          && b.metadata_receipts?.some(r=>sameReceipt(r,owner))
          && owner.metadata_receipts?.some(r=>r.source_url.endsWith('/summary_of_bills') && b.metadata_receipts?.some(s=>sameReceipt(s,r)))
          && group[0]?.kind==='text' && actTextId(group[0].url)===id
          && group.every(item=>sameReceipt(item,b) && (!actTextId(item.url) || actTextId(item.url)===id))){
          owner.sources=group
          delete owner.version_index_missing
          // Keep the same volume, summary and status-list receipts as a
          // directly parsed heading, including the list's own observation date.
          owner.metadata_receipts=[...owner.metadata_receipts,{source_url:owner.source_url,snapshot:owner.snapshot,sha256:owner.sha256}]
          owner.source_url=b.source_url
          owner.snapshot=b.snapshot
          owner.sha256=b.sha256
        }
        i=end-1
      }else if(owner && owner.parliament===b.parliament && sameReceipt(owner,b) && owner.sources.length
        && owner.sources.every((item,n)=>docs[i+n]?.url===item.url && docs[i+n].label===item.label
          && sameReceipt(item,b) && sameReceipt(docs[i+n],b))){
        // A second list under a repeated heading duplicates the next bill's
        // entire group. Keep subsequent documents belonging to this bill.
        i+=owner.sources.length-1
        b.source_notes=[...(b.source_notes||[]),'A duplicate document list for another bill in the Assembly volume was excluded.']
      }
    }
    b.sources=kept
  }
}
const publishers={tas:'Parliament of Tasmania',act:'ACT Legislative Assembly'}
const publisher=(r:Receipt)=>r.source_url.startsWith(origins.tas+'/')?publishers.tas:publishers.act
const receipt=(r:Receipt,licence:Licence,label='Original registry')=>`<p class="state-bills-receipt"><a href="${esc(r.source_url)}">${esc(label)}</a> · Source: ${publisher(r)} · Snapshot ${esc(r.snapshot)} · <a href="${esc(licence.policy_url)}">${esc(licence.name)}</a><br><span>SHA-256 ${esc(r.sha256)}</span></p>`
const sponsor=(b:StateBill)=>b.official?`<a href="${esc(b.official.href)}">${esc(b.sponsor_name)}</a>`:esc(b.sponsor_name||'Not published in matched source')
const dateLabel=(d:string|null)=>d||'Not published'
// An Assembly status list can contain dates later than the date in its heading.
// Keep the list and its event dates separate from the document index.
export function stateBillLinks(b:StateBill){
  const act=b.jurisdiction==='act'
  const status=act ? [b,...(b.metadata_receipts||[])].find(r=>/\/Report-Bills-List-[\w-]+\.docx$/i.test(r.source_url)) : null
  const summary=act ? b.metadata_receipts?.find(r=>r.source_url.endsWith('/summary_of_bills')) : null
  // Only the exact HTTPS link and ID supplied by the Assembly. For legacy
  // HTTP links, let readers follow the title from the Assembly summary.
  const register=act && b.source_id && /^db_\d+$/.test(b.source_id)
    && b.bill_url===`https://www.legislation.act.gov.au/b/${b.source_id}` ? b.bill_url : null
  return {status_source_url:status?.source_url??null,summary_url:summary?.source_url??null,bill_url:register}
}
function billHTML(b:StateBill){
  const events=`<h3 id="published-stages">Published stages</h3>${b.jurisdiction==='tas'?'<p>The publisher marks second-reading dates as speech dates. Undated amendment flags do not establish event dates.</p>':''}${b.events.length?`<ol class="state-bills-events">${b.events.map(e=>`<li><time>${esc(e.date)}</time> · ${esc(e.stage)}${e.house?' · '+esc(e.house):''}</li>`).join('')}</ol>`:'<p>No dated stages published in the matched register.</p>'}`
  const links=stateBillLinks(b)
  const dateText=`${b.jurisdiction==='act'?'Status list dated':'Observed'} ${esc(b.status_as_of)}`
  const statusDate=links.status_source_url ? `<a href="${esc(links.status_source_url)}">${dateText} (Word)</a>` : dateText
  const register=!b.version_index_missing ? '' : links.bill_url
    ? `<p><a href="${esc(links.bill_url)}">View this bill on the ACT Legislation Register</a></p>`
    : links.summary_url ? `<p><a href="${esc(links.summary_url)}">Find this title in the Assembly’s summary of bills</a> and follow the title link to the ACT Legislation Register.</p>` : ''
  const documents=`<h3 id="bill-versions">Versions and explanatory material</h3><p>Read these materials at the publisher. ${esc(b.licence.hold_reason)}.</p>${register}${b.sources.length?`<ul>${b.sources.map(d=>`<li><a href="${esc(d.url)}">${esc(d.label)}</a> <span>· ${esc(d.kind)} · ${d.document_date?esc(d.document_date):'Version date not published'}</span></li>`).join('')}</ul>`:'<p>No document links in the matched version index.</p>'}`
  return `<article class="state-bill"><p class="state-bills-kicker">${names[b.jurisdiction]} · ${b.parliament?`${b.jurisdiction==='act'?'Assembly':'Parliament'} ${b.parliament}`:'Parliament not published'} · Publisher bill ID ${esc(b.source_id||'not supplied')}</p><h2>Bill status</h2><p class="state-bills-status">${esc(statuses[b.status])} <span>· ${statusDate}</span></p><dl><div><dt>Introduced</dt><dd>${esc(dateLabel(b.introduced_date))}</dd></div><div><dt>Sponsor as published</dt><dd>${sponsor(b)}</dd></div><div><dt>Last dated action</dt><dd>${b.last_action?`${esc(b.last_action.date)} · ${esc(b.last_action.stage)}${b.last_action.house?' · '+esc(b.last_action.house):''}`:'Not published'}</dd></div></dl><p>${esc(b.introduction_basis)}. Source-page update: ${esc(dateLabel(b.source_updated_date))}.</p>${(b.source_notes||[]).map(note=>`<p class="state-bills-note">${esc(note)}</p>`).join('')}${b.version_index_missing?'<p class="state-bills-note">This bill is in the status list but absent from the matched version index.</p>':''}${events}${documents}${receipt(b,b.licence)}${b.metadata_receipts?.length?`<details><summary>Metadata sources</summary>${b.metadata_receipts.map(r=>receipt(r,b.licence,'Metadata component')).join('')}</details>`:''}</article>`
}
/** Explicit metadata columns keep held bodies outside hydration and CSV too. */
export function stateBillsTableRows(bills:StateBill[]):Row[]{
  return bills.map(b=>({key:b.key,title:b.title,href:'/register/state-bills?bill='+b.key,
    jurisdiction:names[b.jurisdiction],parliament:b.parliament==null?'Not supplied':String(b.parliament),
    source_id:b.source_id,introduced_date:b.introduced_date,sponsor_name:b.sponsor_name,
    status:statuses[b.status],status_as_of:b.status_as_of,
    last_action:b.last_action?`${b.last_action.date} · ${b.last_action.stage}${b.last_action.house?' · '+b.last_action.house:''}`:'Not published',
    publisher:publishers[b.jurisdiction],source_url:b.source_url,snapshot:b.snapshot,sha256:b.sha256,
    licence:b.licence.name,licence_url:b.licence.policy_url,
    source_notes:[...(b.source_notes||[]),...(b.version_index_missing?['This bill is in the status list but absent from the matched version index.']:[])].join(' ')}))
}
export async function stateBillsPage(url:URL,read:StateBillsRead,block:(title:string,text:string,links?:string,crumbs?:{label:string;href?:string}[])=>string){
  const error=(status:number,title:string,description:string)=>({status,title:title+' · OPAX',description,noindex:true,prerender:block(title,description,`<p><a href="/register/state-bills">Browse state bills</a> · <a href="${origins.tas}/bills">Tasmania originals</a> · <a href="${origins.act}/parliamentary-business/in-the-chamber/bills">ACT originals</a></p>`)})
  const tableKeys=['q','sort','page','pageSize','f.jurisdiction','f.parliament','f.status'].map(k=>'stateBills.'+k)
  const allowed=new Set(['jurisdiction','parliament','q','page','bill',...tableKeys])
  if([...url.searchParams.keys()].some(k=>!allowed.has(k)||url.searchParams.getAll(k).length!==1))return error(400,'Invalid register filter','Choose one value for each register filter.')
  const jur=url.searchParams.get('jurisdiction'),parliament=url.searchParams.get('parliament'),q=url.searchParams.get('q')||'',pageRaw=url.searchParams.get('page')||'1',id=url.searchParams.get('bill')
  if(jur && !['tas','act'].includes(jur) || parliament && !/^\d{1,2}$/.test(parliament) || q.length>200 || !/^[1-9]\d{0,4}$/.test(pageRaw) || id && !/^au-(?:tas|act)-[a-z0-9-]+$/.test(id))return error(400,'Invalid register filter','Choose a valid jurisdiction, Parliament or page.')
  const results=await Promise.allSettled([read('tas'),read('act')])
  const hubs=results.flatMap(r=>r.status==='fulfilled' && clearedStateBills(r.value).length?[r.value]:[])
  if(!hubs.length || jur && !hubs.some(h=>h.jurisdiction===jur) || id && !hubs.some(h=>id.startsWith('au-'+h.jurisdiction+'-')))return error(503,'State bills register unavailable','The reviewed registry snapshot is unavailable.')
  const all=hubs.flatMap(clearedStateBills).sort((a,b)=>(b.introduced_date||'').localeCompare(a.introduced_date||'')||a.key.localeCompare(b.key))
  if(id){
    const b=all.find(b=>b.key===id)
    if(!b)return error(404,'Bill not found','This bill is not in the reviewed state registry snapshot.')
    return {status:200,title:b.title+' · OPAX',description:`${names[b.jurisdiction]} bill metadata, published stages and original document links.`,noindex:true,
      prerender:block(b.title,'Published bill metadata and original document links.',`<p><a href="#published-stages">Published stages</a> · <a href="#bill-versions">Versions and explanatory material</a> · <a href="/register/state-bills">All state bills</a></p>`,[{label:'State bills',href:'/register/state-bills'},{label:b.title}])+`<div class="wrap state-bills-content">${billHTML(b)}</div>`}
  }
  const rows=stateBillsTableRows(all),config=stateBillsTableConfig(rows)
  if(guardTableURL(config,url).rejected)return error(400,'Invalid register filter','Choose one value for each register filter.')
  const query=stateBillsTableQuery(url.searchParams,config),page=applyQuery(rows,config,query)
  if((query.page||1)>Math.max(1,Math.ceil(page.total/page.pageSize)))return error(404,'Register page not found','Choose an available page in the state bills register.')
  const description=`${all.length} registry entries from Tasmania and ACT, with published dates, stages and original document links.`
  const compactLicences=hubs.map(h=>`<p class="state-bills-receipt">Source: ${publishers[h.jurisdiction]} · Snapshot ${esc(h.generated_at.slice(0,10))} UTC · <a href="${esc(h.licence.policy_url)}">${esc(h.licence.name)}</a></p>`).join('')
  const licences=hubs.map(h=>`<p class="state-bills-receipt">Source: ${publishers[h.jurisdiction]} · Snapshot ${esc(h.generated_at)} · <a href="${esc(h.licence.policy_url)}">${esc(h.licence.name)}</a><br>${esc(h.scope)}</p>`).join('')
  return {status:200,title:'State bills · OPAX',description,noindex:Boolean(url.search),
    prerender:block('State bills',description,`<p><a href="/bills">Federal bills</a></p>`,[{label:'State bills'}])+`<div class="wrap state-bills-content">${hubs.length<2?'<p>Bills from one jurisdiction are not shown yet.</p>':''}<p>${page.total} matching entries. Dates reflect the source snapshot; bills passed by Parliament are distinct from royal assent or commencement.</p>${compactLicences}${registerTableHTML(config,query,url)}<section><h2>Source and reuse</h2><p>This register reproduces public registry facts and links to original versions. Bill text, explanatory material and source summaries are not shown until their reuse rights are confirmed. Sponsor links require an exact roster-name match within the jurisdiction.</p>${licences}</section></div>`}
}
