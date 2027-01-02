import {correctedCampaign} from './gov-advertising-periods.ts'
import {moneyLabel, registerSearch} from './money-guide.ts'
import {applyQuery,guardTableURL,formatCell,type Row} from '../public/datatable.js'
import {shortDate} from '../public/format.js'
import {govAdvertisingTableConfig,registerTableHTML} from '../public/register-tables.js'
import sourceStatus from './gov-advertising-status.json' with {type:'json'}
import privacyPolicy from './gov-advertising-privacy.json' with {type:'json'}

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const hash=(v:unknown)=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v)
const finance=(v:unknown)=>typeof v==='string' && /^https:\/\/www\.finance\.gov\.au\/[^\s<>"']+$/.test(v)
const amount=(v:unknown)=>typeof v==='number' && Number.isSafeInteger(v) && v>=0
const money=(cents:number)=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100)
type Receipt={status:number;sha256:string;snapshot:string;robots_allowed:boolean;challenge:boolean}
type Licence={status:string;name:string;url:string;policy_url:string;reviewed:boolean;scope_sha256:string;terms:string;exceptions_reviewed:boolean;attribution?:string;receipt:{status:number;sha256:string;snapshot:string}}
type Document={id:string;jurisdiction?:string;financial_year:string;url:string;sha256:string;basis:string;measure:string;licence:Licence;receipt:Receipt}
type Campaign={id:string;financial_year:string;entity:string;campaign:string;total_cents:number|null;categories_cents:Record<string,number|null>;basis:string;measure:string;source_url:string;source_locator:string;snapshot:string;sha256:string;table_sha256:string;licence:Licence;document_id?:string;table_id?:string;jurisdiction?:string;record_kind?:string;category?:string|null;media_type?:string|null;unit?:string;source_value?:string;campaign_period?:string;period_note?:string;period_warning?:string;period_source_snapshot?:string;period_source_sha256?:string;table_heading?:string;report_year?:string|null;supplier?:string;supplier_kind?:string}
type Reconciliation={status:string;financial_year:string;rows:number;sum_cents:number;report_total_cents:number;difference_cents:number;tolerance_cents:number;source_locator:string;rounding_note?:string}
export type AdvertisingHub={schema:number;generated_at:string;documents:Document[];rows:Campaign[];reconciliation:Reconciliation[];privacy?:{version:number;policy_sha256:string;held_fields:Record<string,number>}}
type VictorianCheck={check:string;status:string;table_id?:string;row_id?:string;comparison?:string;financial_year?:string;source_locator:string;source_value?:string;sum_cents?:number;report_total_cents:number;difference_cents?:number;tolerance_cents?:number;note?:string}
type Agency={id:string;name:string}
export type AdvertisingRead=()=>Promise<AdvertisingHub|null>
export const govAdvertisingReader=(assets:Fetcher):AdvertisingRead=>async()=>{
  const response=await assets.fetch(new Request('https://opax.com.au/gov-advertising/data.json'))
  if(response.status===404)return null
  if(!response.ok)throw Error('Register unavailable')
  return response.json() as Promise<AdvertisingHub>
}

/** Reject a whole document when any row, rights or reconciliation is inconsistent. */
export function clearedAdvertising(hub:AdvertisingHub):Campaign[]{
  if(hub?.schema===2)return clearedVictorianAdvertising(hub)
  if(hub?.schema!==1 || !Array.isArray(hub.documents) || !Array.isArray(hub.rows) || !Array.isArray(hub.reconciliation))return []
  return hub.documents.flatMap(d=>{
    const l=d?.licence,r=d?.receipt
    if(!d || !finance(d.url) || !hash(d.sha256) || !/^\d{4}-\d{2}$/.test(d.financial_year)
      || hub.documents.filter(other=>other.financial_year===d.financial_year).length!==1
      || r?.status!==200 || r.robots_allowed!==true || r.challenge!==false || r.sha256!==d.sha256 || !r.snapshot
      || l?.status!=='open' || l.reviewed!==true || l.exceptions_reviewed!==true || l.scope_sha256!==d.sha256
      || !['https://creativecommons.org/licenses/by/3.0/au/','https://creativecommons.org/licenses/by/4.0/'].includes(l.url)
      || !finance(l.policy_url) || !l.terms || l.receipt?.status!==200 || !hash(l.receipt.sha256) || !l.receipt.snapshot)return []
    if(/non.?commercial|no.?derivatives|\bNC\b|\bND\b|all rights reserved|prior written permission|without permission/i.test(l.terms))return []
    const rows=hub.rows.filter(row=>row.id?.startsWith(d.id+':'))
    const ids=new Set(rows.map(row=>row.id)),coordinates=new Set(rows.map(row=>row.source_locator))
    if(!rows.length || ids.size!==rows.length || coordinates.size!==rows.length || rows.some(row=>row.financial_year!==d.financial_year
      || row.sha256!==d.sha256 || row.source_url!==d.url || row.snapshot!==r.snapshot || !hash(row.table_sha256)
      || typeof row.entity!=='string' || !row.entity.trim() || typeof row.campaign!=='string' || !row.campaign.trim()
      || typeof row.source_locator!=='string' || !/(?:page|table|p\.)\s*\S+/i.test(row.source_locator)
      || row.basis!==d.basis || row.measure!==d.measure || !d.basis || !d.measure || !amount(row.total_cents)
      || !row.categories_cents || Object.entries(row.categories_cents).some(([key,value])=>!['media','campaign_development','gst','other'].includes(key) || value!==null && !amount(value))))return []
    const sum=rows.reduce((n,row)=>n+row.total_cents!,0)
    const results=hub.reconciliation.filter(x=>x.financial_year===d.financial_year),result=results[0]
    if(results.length!==1 || result.status!=='reconciled' || result.rows!==rows.length || !amount(sum) || sum!==result.sum_cents
      || !amount(result.report_total_cents) || !amount(result.tolerance_cents) || !Number.isSafeInteger(result.difference_cents)
      || sum-result.report_total_cents!==result.difference_cents || Math.abs(result.difference_cents)>result.tolerance_cents
      || result.tolerance_cents>0 && !result.rounding_note)return []
    return rows.map(row=>({...row,licence:l}))
  })
}

const victoria=(v:unknown)=>typeof v==='string' && /^https:\/\/www\.vic\.gov\.au\/(?:historical-data-victorian-government-advertising-expenditure|victorian-government-(?:advertising|campaign-activity)[^\s<>"']*)$/.test(v)
// Source text stays inside its record. Only organisation/facet fields can
// participate in directory links or filters; no person matcher is consulted.
const reviewedOrganisations=new Set<string>(privacyPolicy.organisations)
const reviewedLabels=new Set<string>(privacyPolicy.labels)
const recordText=(value:unknown)=>value==null || typeof value==='string'
const reviewedOrganisation=(value:unknown)=>typeof value==='string' && (reviewedOrganisations.has(value) || value==='Organisation withheld pending review')
const reviewedFacet=(value:unknown)=>value==null || value==='' || typeof value==='string' && reviewedLabels.has(value)
/** A table is a separate reporting grain. Never sum overlapping source tables. */
function clearedVictorianAdvertising(hub:AdvertisingHub):Campaign[]{
  if(!Array.isArray(hub.documents)||!Array.isArray(hub.rows)||!Array.isArray(hub.reconciliation))return []
  // Keep the existing approved v1 asset readable until the v2 projection is reviewed.
  if(![1,privacyPolicy.version].includes(hub.privacy?.version||0) || !hash(hub.privacy?.policy_sha256))return []
  if(new Set(hub.documents.map(d=>d.id)).size!==hub.documents.length || new Set(hub.rows.map(r=>r.id)).size!==hub.rows.length)return []
  const docs=new Map(hub.documents.filter(d=>{
    const l=d?.licence,r=d?.receipt
    return d.jurisdiction==='VIC' && victoria(d.url) && hash(d.sha256) && r?.status===200 && r.robots_allowed===true && r.challenge===false && r.sha256===d.sha256 && Boolean(r.snapshot)
      && l?.status==='open' && l.reviewed===true && l.exceptions_reviewed===true && l.scope_sha256===d.sha256 && l.url==='https://creativecommons.org/licenses/by/4.0/'
      && l.policy_url==='https://www.vic.gov.au/copyright' && l.receipt?.status===200 && hash(l.receipt.sha256) && Boolean(l.receipt.snapshot)
      && l.attribution==='© Copyright State Government of Victoria' && Boolean(l.terms)
      && !/non.?commercial|no.?derivatives|all rights reserved|prior written permission/i.test(l.terms)
  }).map(d=>[d.id,d]))
  const checks=hub.reconciliation as unknown as VictorianCheck[]
  const rows=hub.rows.filter(r=>{
    const d=docs.get(r?.document_id||'')
    if(!d || r.jurisdiction!=='VIC' || !/^20\d{2}-\d{2}$/.test(r.financial_year) || r.report_year!==d.financial_year || r.report_year!=null && !/^20\d{2}-\d{2}$/.test(r.report_year) || r.source_url!==d.url || r.sha256!==d.sha256 || r.snapshot!==d.receipt.snapshot
      || !hash(r.table_sha256) || !r.table_id?.startsWith(d.id+':t') || !r.id?.startsWith(r.table_id+':') || !/^HTML table \d+ row \d+ column \d+$/.test(r.source_locator)
      || !r.entity?.trim() || !r.campaign?.trim() || !r.basis || !r.measure || !['published total','media','category','advertiser','campaign cost'].includes(r.record_kind||'')
      || !['AUD','AUD million'].includes(r.unit||''))return false
    if(!reviewedOrganisation(r.entity) || !reviewedFacet(r.media_type)
      || ['campaign','category','table_heading','basis','measure','period_note','campaign_period','source_value'].some(key=>!recordText(r[key as keyof Campaign])))return false
    const marker=r.record_kind==='campaign cost' && /^(?:N\/A(?:\s*\(.*\))?|-|Withheld source annotation|Incl(?:uded| in).*|\(Costs included in campaign production spend\))$/.test(r.source_value||'')
    if(marker){if(r.total_cents!==null)return false}
    else{
      const raw=(r.record_kind==='campaign cost'?r.source_value!.replace(/ \(print costs included\)$/,''):r.source_value!).replace(/, /g,',')
      if(!amount(r.total_cents) || !/^\$?[\d,]+(?:\.\d+)?$/.test(raw||''))return false
      const normalized=Number(raw.replace(/[$,]/g,''))*(r.unit==='AUD million'?1e8:100)
      if(Math.round(normalized)!==r.total_cents)return false
    }
    if(r.record_kind==='published total' && !checks.some(c=>c.check==='Published total source cell' && c.row_id===r.id && c.status==='pass' && c.report_total_cents===r.total_cents && c.source_value===r.source_value && c.source_locator===r.source_locator))return false
    return true
  })
  // Recompute comparisons only to validate the source's totals, never to make
  // a new displayed figure. Printed precision bounds the rounding allowance.
  for(const total of rows.filter(r=>r.record_kind==='published total')){
    const group=rows.filter(r=>r.table_id===total.table_id && r.financial_year===total.financial_year)
    const result=checks.filter(c=>c.check==='Published table total' && c.table_id===total.table_id && c.financial_year===total.financial_year)
    if(group.length===1 && !result.length)continue // Published time series: direct source-cell check only.
    const sum=group.filter(r=>r.record_kind!=='published total').reduce((n,r)=>n+r.total_cents!,0)
    const tolerance=Math.floor(group.reduce((n,r)=>n+(r.unit==='AUD million'?1e8:100)*10**-(r.source_value!.split('.')[1]?.length||0),0)/2)
    if(result.length!==1 || result[0].sum_cents!==sum || result[0].report_total_cents!==total.total_cents || result[0].difference_cents!==sum-total.total_cents! || result[0].tolerance_cents!==tolerance
      || result[0].status!==(Math.abs(sum-total.total_cents!)<=tolerance?'pass':'source discrepancy'))return []
  }
  // Any rejected row invalidates that snapshot, including its totals.
  return rows.length===hub.rows.length?rows.map(r=>({...correctedCampaign(r),licence:docs.get(r.document_id!)!.licence})):[]
}

export const publicAdvertisingSupplier=(value:unknown,kind?:string)=>typeof value==='string' && value
  ?kind==='organisation' && /\b(?:Pty\.? Ltd\.?|Limited|Incorporated|Inc\.)$/i.test(value) && !/\b(?:trading as|t\/as|sole trader)\b/i.test(value)?value:'individual supplier (withheld)':null

export async function govAdvertisingReady(request:Request,read:AdvertisingRead){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{allow:'GET, HEAD'}})
  let count=0
  try{const hub=await read();count=hub?clearedAdvertising(hub).length:0}catch{/* Unpromoted assets leave navigation closed. */}
  return new Response(request.method==='HEAD'?null:JSON.stringify({ready:count>0,count}),{headers:{'content-type':'application/json','cache-control':'public, max-age=300'}})
}

// Keep the published value and unit intact. Search results can show the same
// financial year in several reports, or examples beside one combined amount.
function sourceDisplay(r:Campaign){
  if(!r.source_value)return null
  const amount=r.source_value+' · '+r.unit
  if(r.jurisdiction!=='VIC')return amount
  if(r.record_kind==='advertiser')return amount+' · Advertiser total across campaigns'
  if(r.record_kind==='published total'){
    if(r.report_year)return amount+' · '+advertisingYear(r.report_year)+' report'
    if(r.table_heading==='Advertising expenditure by media channel')return amount+' · Media channels'
    if(r.category==='Annual total ($m)')return amount+' · Historical series'
  }
  return amount
}

export function advertisingTableRows(rows:Campaign[],agencies:Agency[]):Row[]{
  return rows.map(original=>{
    const r=original.jurisdiction==='VIC'?{...original,
      entity:reviewedOrganisation(original.entity)?original.entity:'Organisation withheld pending review',
      media_type:reviewedFacet(original.media_type)?original.media_type:null} as Campaign:original
    // The linked agency directory is Commonwealth-only.
    const matches=r.jurisdiction==='VIC'?[]:agencies.filter(a=>a.name===r.entity && /^a-[a-f0-9]{20}$/.test(a.id))
    return {campaign:r.campaign,financial_year:r.financial_year,entity:r.entity,total:r.total_cents==null?null:r.total_cents/100,
      jurisdiction:r.jurisdiction||'Federal',record_kind:r.record_kind||'campaign',media_type:r.media_type||null,
      report_year:r.report_year||null,table_heading:r.table_heading||null,source_display:sourceDisplay(r),category:r.category||null,campaign_period:r.campaign_period||null,period_note:r.period_note||null,period_warning:r.period_warning||null,
      period_source_snapshot:r.period_source_snapshot||null,period_source_sha256:r.period_source_sha256||null,
      unit:r.unit||'AUD',source_value:r.source_value||null,supplier:publicAdvertisingSupplier(r.supplier,r.supplier_kind),
      ...Object.fromEntries(['media','campaign_development','gst','other'].map(k=>[k,r.categories_cents[k]==null?null:r.categories_cents[k]!/100])),
      basis:r.basis,measure:r.measure,source_locator:r.source_locator,source_url:r.source_url,snapshot:r.snapshot,sha256:r.sha256,
      table_sha256:r.table_sha256,licence:r.licence.name,licence_url:r.licence.url,attribution:r.licence.attribution||null,
      agency_href:matches.length===1?'/subject/agency/'+matches[0].id:null}
  })
}

const sourceDate=(value:string)=>/^\d{4}-\d{2}-\d{2}/.test(value||'')?shortDate(value):'Date unavailable'
const receipt=(d:Document)=>`<p class="gov-advertising-receipt">Source: <a href="${esc(d.url)}">Department of Finance · ${esc(d.financial_year)}</a> · Snapshot ${esc(sourceDate(d.receipt.snapshot))} · <a href="${esc(d.licence.url)}">${esc(d.licence.name)}</a><br>Document SHA-256 ${esc(d.sha256)}</p>`
const heldReceipt=()=>`<p class="gov-advertising-receipt">Source: <a href="${sourceStatus.source_url}">Department of Finance · campaign advertising reports</a> · Access checked ${esc(sourceDate(sourceStatus.checked_at))} UTC · Licence: ${esc(sourceStatus.licence)}</p>`

const vicReceipt=(r:Campaign)=>`<p class="gov-advertising-receipt">Source: <a href="${esc(r.source_url)}">Victorian Government</a> · Report year ${esc(r.report_year||'historical series (not one annual report)')} · Financial year ${esc(r.financial_year)} · ${esc(r.source_locator)} · Snapshot ${esc(sourceDate(r.snapshot))} · <a href="${esc(r.licence.url)}">${esc(r.licence.name)}</a> · ${esc(r.licence.attribution)}</p>`
const vicMoney=(cents:number)=>formatCell(cents/100,{key:'amount',label:'Amount',type:'money'})
const advertisingYear=(year:string)=>year.replace('-','–')
const bySpend=(a:Campaign,b:Campaign)=>(b.total_cents??0)-(a.total_cents??0)
const publishedAmount=(r:Campaign)=>r.total_cents===null?'Amount unavailable':moneyLabel(r.total_cents/100)
const originalFigure=(r:Campaign)=>`<p>Published ${esc(r.source_value)} · ${esc(r.unit)}. ${esc(r.basis)}</p>${vicReceipt(r)}
  <details><summary>Source hashes</summary><p>Document SHA-256 ${esc(r.sha256)}<br>Table SHA-256 ${esc(r.table_sha256)}</p></details>`

function advertisingBars(rows:Campaign[],label:(r:Campaign)=>string){
  const max=Math.max(1,...rows.map(r=>r.total_cents??0))
  return `<ul class="ad-bars" role="list">${rows.map(r=>`<li>
    <span>${esc(label(r))}</span><a href="${esc(r.source_url)}" title="${esc(r.source_locator)}" aria-label="${esc(label(r))}, ${esc(vicMoney(r.total_cents!))} (Victorian Government source)">${esc(vicMoney(r.total_cents!))}</a>
    <span aria-hidden="true" class="ui-bar"><i style="width:${(100*r.total_cents!/max).toFixed(2)}%"></i></span>
  </li>`).join('')}</ul>`
}

// Compare annual amounts at the same published precision. Channel totals
// are extra source context, never a tie-breaker or an additional expense.
function annualDifferences(rows:Campaign[],series:Campaign[]){
  const reports=rows.filter(r=>r.record_kind==='published total' && r.report_year && r.category==='Millions' && r.unit==='AUD million' && r.total_cents!==null)
    .sort((a,b)=>b.report_year!.localeCompare(a.report_year!))
  const link=(r:Campaign,label:string)=>`<a href="${esc(r.source_url)}">${esc(label)}</a>`
  const differences=series.flatMap(r=>{
    const editions=reports.filter(other=>other.financial_year===r.financial_year)
    if(r.total_cents===null || editions.every(other=>other.total_cents===r.total_cents))return []
    const channel=rows.find(other=>other.record_kind==='published total' && other.financial_year===r.financial_year && other.table_heading==='Advertising expenditure by media channel')
    return [`<li><strong>${esc(advertisingYear(r.financial_year))}</strong>
      <br>${link(r,'Historical series')} · ${esc(publishedAmount(r))}
      ${editions.map(report=>`<br>${link(report,advertisingYear(report.report_year!)+' report')} · ${esc(publishedAmount(report))}`).join('')}
      ${channel?`<br>${link(channel,'Media channels')} · ${esc(channel.source_value)}`:''}</li>`]
  })
  if(!differences.length)return ''
  return `<details class="ui-disclosure ad-variants"><summary>Where the published totals differ</summary>
    <div class="ui-disclosure-body"><p>The historical series excludes GST. The annual report tables don’t specify their GST treatment. The sources don’t explain the differences.</p>
    <ul>${differences.join('')}</ul></div></details>`
}

function advertisingOverview(rows:Campaign[],current:Campaign[],latest:string){
  // The annual series and the breakdown by medium cover the same spending,
  // at different precision. Never derive a total by combining tables.
  const annual=current.find(r=>r.record_kind==='published total' && r.category==='Annual total ($m)' && r.unit==='AUD million')
  if(!annual)return ''
  const series=rows.filter(r=>r.table_id===annual.table_id && r.record_kind==='published total'
    && r.category===annual.category && r.basis===annual.basis && r.unit===annual.unit).sort((a,b)=>b.financial_year.localeCompare(a.financial_year))
  const prior=series.find(r=>r.financial_year<latest)
  const purposes=current.filter(r=>r.table_id===annual.table_id && r.record_kind==='category').sort(bySpend)
  const purposeLabels=new Map([
    ['Campaign advertising ($m)','Campaigns'],
    ['Recruitment advertising ($m)','Job ads'],
    ['Functional advertising ($m)','Functional ads, such as public notices'],
  ])
  return `<section class="money-guide ad-overview" aria-labelledby="advertising-totals">
    <div>
      <h2 id="advertising-totals">Advertising in <span>${advertisingYear(latest)}</span></h2>
      <p class="money-amount">${esc(publishedAmount(annual))}</p>
      ${prior?`<p>Victoria’s historical series reports ${esc(publishedAmount(prior))} for ${advertisingYear(prior.financial_year)}.</p>`:''}
      <p class="money-context">${/excluding GST/i.test(annual.basis)?'Excludes GST. ':''}<a href="${esc(annual.source_url)}">Victorian Government figures</a></p>
      ${series.length>1?`<details class="ui-disclosure ad-history"><summary>Compare ${series.length} years of spending</summary>
        <div class="ui-disclosure-body">${advertisingBars(series,r=>advertisingYear(r.financial_year))}<p>Amounts are in the dollars of each year, without adjusting for inflation.</p></div></details>`:''}
      ${annualDifferences(rows,series)}
    </div>
    ${purposes.length?`<div><h2>What were the ads for?</h2>
      ${advertisingBars(purposes,r=>purposeLabels.get(r.category||'')||r.campaign)}
      <p class="money-context"><a href="https://www.audit.vic.gov.au/report/government-advertising-and-communications">How Victoria defines these categories</a></p>
    </div>`:''}
  </section>`
}

function advertiserRow(r:Campaign){
  return `<article class="gov-advertising-card"><details class="ui-disclosure">
    <summary><span>${esc(r.entity)}</span><strong>${esc(vicMoney(r.total_cents!))}</strong></summary>
    <div class="ui-disclosure-body"><p class="gov-advertising-description">${esc(r.campaign)}</p>${originalFigure(r)}</div>
  </details></article>`
}

// The directory describes whole documents. A single row's year and cell
// coordinate can misrepresent a series or one of the campaign report pages.
function advertisingSources(rows:Campaign[]){
  const documents=new Map<string,Campaign[]>()
  for(const row of rows){
    const group=documents.get(row.source_url)
    if(group)group.push(row)
    else documents.set(row.source_url,[row])
  }
  const reports=[...documents.values()].map(group=>{
    const r=group[0]
    const years=[...new Set(group.map(row=>row.financial_year))].sort().map(advertisingYear)
    const span=years.length===1?years[0]:years[0]+' to '+years.at(-1)
    const edition=r.report_year?advertisingYear(r.report_year)+' report':'Historical series'
    let label=edition+' · '+span
    let context=''
    if(group.every(row=>row.record_kind==='campaign cost')){
      // Use the order of tables in the original, independent of the register sort.
      const tables=new Map(group.map(row=>[Number(row.source_locator.split(' ')[2]),row.entity]))
      const names=[...tables].sort(([a],[b])=>a-b).map(([,name])=>name)
      const advertisers=names[0]===names.at(-1)?names[0]:names[0]+' to '+names.at(-1)
      label=edition+' · Campaign costs · '+advertisers
      context=tables.size+(tables.size===1?' campaign table':' campaign tables')+' · '
    }else if(group.every(row=>row.record_kind==='advertiser'))label=edition+' · Leading advertisers'
    else if(group.every(row=>row.record_kind==='published total'))label=edition+' · Annual totals, '+span
    return {r,label,context}
  })
  // Keep the historical series used by the overview above the annual editions.
  reports.sort((a,b)=>Number(!!a.r.report_year)-Number(!!b.r.report_year)
    || (b.r.report_year??'').localeCompare(a.r.report_year??'') || a.label.localeCompare(b.label))
  return `<ul>${reports.map(({r,label,context})=>`<li><p><a href="${esc(r.source_url)}">${esc(label)}</a>
    <br><span class="gov-advertising-receipt">${esc(context)}Snapshot ${esc(sourceDate(r.snapshot))} · <a href="${esc(r.licence.url)}">${esc(r.licence.name)}</a></span></p></li>`).join('')}</ul>`
}

function advertisingComparison(check:VictorianCheck,total:Campaign){
  const scope=total.category==='Annual total ($m)'?'Annual total':total.table_heading==='Advertising expenditure by media channel'?'Media channels':total.table_heading
  return `<li><p><a href="${esc(total.source_url)}">${advertisingYear(total.financial_year)} · ${esc(scope)} · ${esc(total.source_value)} · ${esc(total.unit)}</a>
    <br>${esc(total.source_locator)} · ${esc(check.comparison||check.status)}
    <br>Difference ${esc(money(check.difference_cents!))} · printed-precision allowance ${esc(money(check.tolerance_cents!))}</p></li>`
}

function victorianAdvertisingPage(url:URL,hub:AdvertisingHub,campaigns:Campaign[],block:(title:string,text:string,links?:string,crumbs?:{label:string;href?:string}[])=>string,agencies:Agency[]){
  const title='Government advertising',description='See what the Victorian Government spent on advertising, from public notices to road safety campaigns.'
  const error=(status:number,text:string)=>({status,title:title+' · OPAX',description:text,noindex:true,prerender:block(title,text)})
  const config=govAdvertisingTableConfig(advertisingTableRows(campaigns,agencies))
  const allowed=new Set(['q','sort','page','pageSize','f.financial_year','f.entity','f.record_kind','f.media_type','f.jurisdiction','f.report_year'].map(k=>'advertising.'+k))
  if([...url.searchParams.keys()].some(k=>!allowed.has(k) || url.searchParams.getAll(k).length!==1))return error(400,'Choose one valid value for each register filter.')
  const guarded=guardTableURL(config,url)
  if(guarded.rejected)return error(400,'Choose one valid value for each register filter.')
  const selected=applyQuery(config.rows!,config,guarded.query)
  if((guarded.query.page||1)>Math.max(1,Math.ceil(selected.total/selected.pageSize)))return error(404,'Choose an available register page.')
  const latest=[...new Set(campaigns.map(r=>r.financial_year))].sort().at(-1)!
  const current=campaigns.filter(r=>r.financial_year===latest)
  const totals=current.filter(r=>r.record_kind==='published total')
  const advertisers=current.filter(r=>r.record_kind==='advertiser').sort(bySpend)
  const mediaTotal=totals.find(r=>r.table_heading==='Advertising expenditure by media channel')
  const channels=current.filter(r=>r.record_kind==='media' && r.table_id===mediaTotal?.table_id).sort(bySpend)
  const year=advertisingYear(latest)
  const totalsDetail=totals.map(r=>`<article class="gov-advertising-card"><h3>${esc(r.table_heading)} · ${esc(r.campaign)}</h3>${originalFigure(r)}</article>`).join('')
  const checks=hub.reconciliation as unknown as VictorianCheck[]
  const years=[...new Set(campaigns.filter(r=>r.record_kind==='campaign cost').map(r=>r.financial_year))].sort().map(advertisingYear)
  const costs=new URLSearchParams({'advertising.f.record_kind':JSON.stringify(['campaign cost'])})
  const totalsChecks=checks.flatMap(c=>{
    if(c.check!=='Published table total')return []
    const total=campaigns.find(row=>row.record_kind==='published total' && row.table_id===c.table_id && row.financial_year===c.financial_year)
    return total?[{...c,total}]:[]
  })
  const discrepancies=totalsChecks.filter(c=>c.status!=='pass')
  return {status:200,title:title+' · OPAX',description,noindex:Boolean(url.search),prerender:block(title,description,'',[{label:title}])+`<div class="wrap gov-advertising-content">
    ${advertisingOverview(campaigns,current,latest)}
    <div class="ad-tools">
      ${registerSearch('advertising')}
      <nav class="money-paths" aria-label="On this page">
        ${channels.length?'<a href="#advertising-channels">Media channels</a>':''}
        ${advertisers.length?'<a href="#advertising-departments">Advertisers</a>':''}
        <a href="#advertising-records">All records</a><a href="#advertising-sources">Sources</a>
      </nav>
    </div>
    <div class="money-guide ad-breakdown">
      ${channels.length?`<section aria-labelledby="advertising-channels"><h2 id="advertising-channels">Where did the ads appear?</h2>
        <p>Spending by media channel in ${year}. These figures show the same spending grouped a different way.</p>
        ${advertisingBars(channels,r=>r.media_type||r.campaign)}
        ${mediaTotal?`<p class="money-context">The channel table reports ${esc(mediaTotal.source_value)}. The annual table shows this amount in millions.</p>`:''}
      </section>`:''}
      ${advertisers.length?`<section aria-labelledby="advertising-departments"><h2 id="advertising-departments">Who spent the most on campaigns?</h2>
        <p>Victoria’s top ${advertisers.length} campaign advertisers in ${year}. Choose an advertiser to see examples. Each amount covers the advertiser’s campaigns as a group.</p>
        <div class="gov-advertising-cards">${advertisers.map(advertiserRow).join('')}</div>
      </section>`:''}
    </div>
    <section aria-labelledby="advertising-records"><h2 id="advertising-records">All advertising records</h2>
      <p>Search ${campaigns.length.toLocaleString('en-AU')} records across ${new Set(campaigns.map(r=>r.financial_year)).size} financial years. Filter by year or type to compare similar figures. The tables overlap, so adding their totals would count some spending twice.</p>
      ${years.length?`<p>Individual campaign costs are available here only for <a data-campaign-costs href="/register/gov-advertising?${esc(costs.toString())}#advertising-records">${esc(new Intl.ListFormat('en-AU').format(years))}</a>. Check the campaign dates and reporting notes before comparing costs.</p>`:''}
      ${registerTableHTML(config,guarded.query,url)}
    </section>
    <section id="advertising-sources"><h2>Sources and coverage</h2>
      <p>These reports cover media bookings through Victoria’s Master Agency Media Services (MAMS) arrangement. Production costs, contract commitments and spending in agency annual reports can cover different things.</p>
      <p>Campaign dates can differ from the reporting year. The table keeps the original units, GST treatment and any notes about missing or included costs.</p>
      ${totalsDetail?`<details class="ui-disclosure"><summary>Published totals and sources for ${year}</summary><div class="ui-disclosure-body">${totalsDetail}</div></details>`:''}
      <details class="ui-disclosure"><summary>How the figures were checked${discrepancies.length?' · '+discrepancies.length+' differences outside rounding limits':''}</summary><div class="ui-disclosure-body">
        <p>Of ${totalsChecks.length} comparisons with published totals, ${totalsChecks.filter(c=>c.difference_cents===0).length} matched exactly and ${totalsChecks.filter(c=>c.difference_cents!==0 && c.status==='pass').length} were within the precision of the printed figures. OPAX allows half a unit for each printed figure. The publisher does not specify this rule. No published amount is adjusted. Tables without a published total are not summed.</p>
        <p>The difference is the sum of the categories in one table minus its published total. The annual and media tables cover the same spending, even where their totals differ.</p>
        <ul>${totalsChecks.map(c=>advertisingComparison(c,c.total)).join('')}</ul></div>
      </details>
      <p>© Copyright State Government of Victoria. OPAX uses the published tables and accompanying text under <a href="https://www.vic.gov.au/copyright">CC BY 4.0</a>. OPAX has reformatted the tables. Images, logos, the Coat of Arms, third-party material and campaign creative are excluded.</p>
      <p><a href="https://www.vic.gov.au/advertising-plans-and-spend">Victorian Government advertising reports and plans</a></p>
      <details class="ui-disclosure" open><summary>All reports and licences</summary><div class="ui-disclosure-body">
        ${years.length?'<p>Campaign cost links name the first and last advertisers on each page.</p>':''}
        ${advertisingSources(campaigns)}</div></details>
    </section></div>`}
}

export async function govAdvertisingPage(url:URL,read:AdvertisingRead,block:(title:string,text:string,links?:string,crumbs?:{label:string;href?:string}[])=>string,agencies:Agency[]=[]){
  const title='Government advertising',description='Campaign expenditure reported by Australian Government departments and entities.'
  const error=(status:number,message:string)=>({status,title:title+' · OPAX',description:message,noindex:true,prerender:block(title,message)+heldReceipt()})
  let hub:AdvertisingHub|null
  try{hub=await read()}catch{return error(503,'The advertising register is temporarily unavailable.')}
  const campaigns=hub?clearedAdvertising(hub):[]
  if(hub && !campaigns.length)return error(503,'No campaign advertising figures yet.')
  if(hub?.schema===2)return victorianAdvertisingPage(url,hub,campaigns,block,agencies)
  const rows=advertisingTableRows(campaigns,agencies),config=govAdvertisingTableConfig(rows)
  const allowed=new Set(['q','sort','page','pageSize','f.financial_year','f.entity'].map(k=>'advertising.'+k))
  if([...url.searchParams.keys()].some(k=>!allowed.has(k)))return error(400,'Choose a valid register filter.')
  const guarded=guardTableURL(config,url)
  if(guarded.rejected)return error(400,'Choose one value for each register filter.')
  const page=applyQuery(rows,config,guarded.query)
  if((guarded.query.page||1)>Math.max(1,Math.ceil(page.total/page.pageSize)))return error(404,'Choose an available register page.')
  const documents=hub?.documents.filter(d=>campaigns.some(r=>r.sha256===d.sha256))||[]
  const receipts=documents.length?documents.map(receipt).join(''):heldReceipt()
  const totals=(key:'financial_year'|'entity')=>{
    const groups=new Map<string,number>()
    // Never mix different financial years, GST bases or expenditure scopes.
    for(const row of campaigns){const label=[row[key],...(key==='entity'?[row.financial_year]:[]),row.measure,row.basis].join(' · ');groups.set(label,(groups.get(label)||0)+row.total_cents!)}
    return groups.size?`<dl class="gov-advertising-totals">${[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${money(value)}</dd></div>`).join('')}</dl>`:'<p>No campaign figures yet. This does not mean expenditure was zero.</p>'
  }
  const hold=hub?'':`<aside class="gov-advertising-hold" aria-labelledby="advertising-hold"><h2 id="advertising-hold">No federal advertising figures yet</h2><p>The Department of Finance reports and their reuse terms have not been checked, so no campaign figures are shown. This does not mean expenditure was zero.</p><details><summary>Access receipt</summary><p>${esc(sourceStatus.reason)}<br><a href="${sourceStatus.receipt.url}">Finance robots policy</a> · ${esc(sourceStatus.receipt.error)} · ${esc(sourceStatus.receipt.snapshot)}<br>No HTTP status or response bytes received. SHA-256 ${sourceStatus.receipt.sha256} (empty response).</p></details>${heldReceipt()}</aside>`
  const reconciled=hub?`<section><h2>Report reconciliation</h2><ul>${hub.reconciliation.filter(r=>documents.some(d=>d.financial_year===r.financial_year)).map(r=>`<li>${esc(r.financial_year)} · ${r.rows} campaigns · row sum ${money(r.sum_cents)} · report total ${money(r.report_total_cents)} · difference ${money(r.difference_cents)} · ${esc(r.source_locator)}${r.rounding_note?' · '+esc(r.rounding_note):''}</li>`).join('')}</ul>${receipts}</section>`:''
  return {status:200,title:title+' · OPAX',description,noindex:!hub || Boolean(url.search),
    prerender:block(title,description,receipts,[{label:title}])+`<div class="wrap gov-advertising-content">${hold}<p>Campaign spending is a reported fact. Names and expenditure categories follow the original reports; annual campaign spending and procurement commitments are separate records.</p>${hub?`<section><h2>Totals by financial year</h2>${totals('financial_year')}${receipts}</section><section><h2>Totals by entity and year</h2>${totals('entity')}${receipts}</section><section><h2>Reported campaigns</h2><p>${campaigns.length} cleared campaign rows. Search campaigns and entities, or filter by financial year. Amounts are AUD; an empty category means it was not separately published.</p>${registerTableHTML(config,guarded.query,url)}${receipts}</section>`:''}${reconciled}<section><h2>Source and reuse</h2><p>Finance publishes annual campaign expenditure reports. Original documents, page or table references, snapshot hashes and report-specific reuse terms accompany cleared rows. Entity links require a unique exact name in the existing agency directory.</p><p>${hub?'Amounts have been transcribed into a searchable table; consult the original report for scope and rounding.':'The applicable report licence has not been verified. No reuse grant from another Finance product has been applied to these reports.'}</p>${documents.map(d=>`<p><a href="${esc(d.licence.policy_url)}">Report licence terms</a>: ${esc(d.licence.terms)}</p>`).join('')}${receipts}</section></div>`}
}
